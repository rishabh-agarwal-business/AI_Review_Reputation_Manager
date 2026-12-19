import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Database, InjectDb } from '@platform/core';
import { and, asc, desc, eq, sql } from 'drizzle-orm';
import { ledgerEntries, parties, recoverySettings } from '../../db';

export type Party = typeof parties.$inferSelect;
export type LedgerEntry = typeof ledgerEntries.$inferSelect;
export type RecoverySettings = typeof recoverySettings.$inferSelect;

export interface NewEntry {
  kind: 'bill' | 'payment';
  amountPaise: number;
  date: string;
  billNumber?: string | null;
  note?: string | null;
  source: LedgerEntry['source'];
  createdBy?: string | null;
  aiGenerationId?: string | null;
}

export interface PartyBalance extends Party {
  billed: number;
  paid: number;
  balance: number;
  /** Date of the oldest bill not yet covered by payments (first in, first out). */
  oldestUnpaid: string | null;
  lastEntryAt: string | null;
}

/** Parties, bills and payments, and the balances that come from them. */
@Injectable()
export class LedgerService {
  constructor(@InjectDb() private readonly db: Database) {}

  // ---- Parties -------------------------------------------------------------------------------

  /** Finds a party by name (case-insensitive), creating it if needed; fills in a phone number it didn't have. */
  async findOrCreateParty(tenantId: string, name: string, phone?: string | null): Promise<Party> {
    const clean = name.replace(/\s+/g, ' ').trim().slice(0, 120);
    if (clean.length < 2) throw new BadRequestException('Party name is too short');
    const existing = await this.findPartyByName(tenantId, clean);
    if (existing) {
      if (!phone || existing.phone) return existing;
      const [updated] = await this.db.update(parties).set({ phone }).where(eq(parties.id, existing.id)).returning();
      return updated!;
    }
    // Two messages naming a new party at once: the unique index on lower(name) lets one insert win.
    const [row] = await this.db.insert(parties).values({ tenantId, name: clean, phone: phone ?? null }).onConflictDoNothing().returning();
    const party = row ?? (await this.findPartyByName(tenantId, clean));
    if (!party) throw new Error('Could not save the party');
    return party;
  }

  async findPartyByName(tenantId: string, name: string) {
    const [p] = await this.db
      .select()
      .from(parties)
      .where(and(eq(parties.tenantId, tenantId), sql`lower(${parties.name}) = lower(${name.replace(/\s+/g, ' ').trim()})`))
      .limit(1);
    return p ?? null;
  }

  async party(tenantId: string, id: string) {
    const [p] = await this.db.select().from(parties).where(and(eq(parties.tenantId, tenantId), eq(parties.id, id))).limit(1);
    if (!p) throw new NotFoundException('Party not found');
    return p;
  }

  async updateParty(tenantId: string, id: string, patch: { name?: string; phone?: string | null; remindersPaused?: boolean }) {
    const [p] = await this.db
      .update(parties)
      .set({ ...patch, ...(patch.remindersPaused !== undefined ? { pausedReason: patch.remindersPaused ? 'Paused by the business' : null } : {}) })
      .where(and(eq(parties.tenantId, tenantId), eq(parties.id, id)))
      .returning();
    if (!p) throw new NotFoundException('Party not found');
    return p;
  }

  async removeParty(tenantId: string, id: string) {
    const rows = await this.db.delete(parties).where(and(eq(parties.tenantId, tenantId), eq(parties.id, id))).returning({ id: parties.id });
    if (!rows.length) throw new NotFoundException('Party not found');
  }

  /** A party who replied STOP to a reminder: pause them in every business that has their number. */
  async pauseByPhone(phone: string) {
    return this.db
      .update(parties)
      .set({ remindersPaused: true, pausedReason: 'Replied STOP' })
      .where(eq(parties.phone, phone))
      .returning({ id: parties.id, tenantId: parties.tenantId });
  }

  // ---- Entries -------------------------------------------------------------------------------

  async addEntry(tenantId: string, partyId: string, e: NewEntry) {
    await this.party(tenantId, partyId);
    const [row] = await this.db
      .insert(ledgerEntries)
      .values({ tenantId, partyId, ...e })
      .returning();
    // A cleared balance starts the reminder count again.
    if (e.kind === 'payment' && (await this.balanceOf(tenantId, partyId)).balance <= 0) {
      await this.db.update(parties).set({ remindersSent: 0 }).where(eq(parties.id, partyId));
    }
    return row!;
  }

  async entries(tenantId: string, partyId: string) {
    await this.party(tenantId, partyId);
    return this.db
      .select()
      .from(ledgerEntries)
      .where(and(eq(ledgerEntries.tenantId, tenantId), eq(ledgerEntries.partyId, partyId)))
      .orderBy(desc(ledgerEntries.date), desc(ledgerEntries.createdAt));
  }

  async removeEntry(tenantId: string, id: string) {
    const rows = await this.db
      .delete(ledgerEntries)
      .where(and(eq(ledgerEntries.tenantId, tenantId), eq(ledgerEntries.id, id)))
      .returning();
    if (!rows.length) throw new NotFoundException('Entry not found');
    return rows[0]!;
  }

  /** The newest entry added from WhatsApp in the last 30 minutes, for "undo". */
  async lastWhatsappEntry(tenantId: string) {
    const [e] = await this.db
      .select({ entry: ledgerEntries, partyName: parties.name })
      .from(ledgerEntries)
      .innerJoin(parties, eq(parties.id, ledgerEntries.partyId))
      .where(
        and(
          eq(ledgerEntries.tenantId, tenantId),
          sql`${ledgerEntries.source} in ('whatsapp_photo', 'whatsapp_text')`,
          sql`${ledgerEntries.createdAt} > now() - interval '30 minutes'`,
        ),
      )
      .orderBy(desc(ledgerEntries.createdAt))
      .limit(1);
    return e ?? null;
  }

  /** Records a payment for the whole balance. */
  async markPaid(tenantId: string, partyId: string, userId: string, date: string) {
    const b = await this.balanceOf(tenantId, partyId);
    if (b.balance <= 0) throw new BadRequestException('Nothing is due from this party');
    return this.addEntry(tenantId, partyId, { kind: 'payment', amountPaise: b.balance, date, note: 'Marked as fully paid', source: 'dashboard', createdBy: userId });
  }

  // ---- Balances ------------------------------------------------------------------------------

  async balances(tenantId: string): Promise<PartyBalance[]> {
    const [ps, entries] = await Promise.all([
      this.db.select().from(parties).where(eq(parties.tenantId, tenantId)).orderBy(asc(parties.name)),
      this.db
        .select({ partyId: ledgerEntries.partyId, kind: ledgerEntries.kind, amountPaise: ledgerEntries.amountPaise, date: ledgerEntries.date, createdAt: ledgerEntries.createdAt })
        .from(ledgerEntries)
        .where(eq(ledgerEntries.tenantId, tenantId))
        .orderBy(asc(ledgerEntries.date), asc(ledgerEntries.createdAt)),
    ]);
    const byParty = new Map<string, typeof entries>();
    for (const e of entries) byParty.set(e.partyId, [...(byParty.get(e.partyId) ?? []), e]);
    return ps.map((p) => ({ ...p, ...summarize(byParty.get(p.id) ?? []) })).sort((a, b) => b.balance - a.balance);
  }

  async balanceOf(tenantId: string, partyId: string) {
    const entries = await this.db
      .select({ kind: ledgerEntries.kind, amountPaise: ledgerEntries.amountPaise, date: ledgerEntries.date, createdAt: ledgerEntries.createdAt })
      .from(ledgerEntries)
      .where(and(eq(ledgerEntries.tenantId, tenantId), eq(ledgerEntries.partyId, partyId)))
      .orderBy(asc(ledgerEntries.date), asc(ledgerEntries.createdAt));
    return summarize(entries);
  }

  // ---- Settings ------------------------------------------------------------------------------

  async settings(tenantId: string): Promise<RecoverySettings> {
    const [s] = await this.db.select().from(recoverySettings).where(eq(recoverySettings.tenantId, tenantId)).limit(1);
    if (s) return s;
    const [created] = await this.db.insert(recoverySettings).values({ tenantId }).onConflictDoNothing().returning();
    return created ?? (await this.settings(tenantId));
  }

  async saveSettings(tenantId: string, patch: Partial<Pick<RecoverySettings, 'remindersEnabled' | 'firstAfterDays' | 'everyDays' | 'maxReminders' | 'paymentInfo'>>) {
    await this.settings(tenantId);
    const [s] = await this.db.update(recoverySettings).set(patch).where(eq(recoverySettings.tenantId, tenantId)).returning();
    return s!;
  }
}

/** Balance, and the oldest bill still unpaid when payments settle the oldest bills first. */
export function summarize(entries: { kind: 'bill' | 'payment'; amountPaise: number; date: string; createdAt: Date }[]) {
  let billed = 0;
  let paid = 0;
  for (const e of entries) {
    if (e.kind === 'bill') billed += e.amountPaise;
    else paid += e.amountPaise;
  }
  let covered = paid;
  let oldestUnpaid: string | null = null;
  for (const e of entries) {
    if (e.kind !== 'bill') continue;
    if (covered >= e.amountPaise) {
      covered -= e.amountPaise;
      continue;
    }
    oldestUnpaid = e.date;
    break;
  }
  const last = entries.at(-1);
  return { billed, paid, balance: billed - paid, oldestUnpaid, lastEntryAt: last ? last.createdAt.toISOString() : null };
}
