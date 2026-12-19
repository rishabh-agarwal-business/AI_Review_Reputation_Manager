import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { AiService, BillingService, Database, InboxService, InjectDb, PlatformInboundEvent, tenants } from '@platform/core';
import { eq, inArray } from 'drizzle-orm';
import { businesses } from '../../db';
import { ADDONS } from '../../billing/plans';
import {
  BillPhoto,
  billPhotoPrompt,
  billPhotoSchema,
  cleanPhone,
  command,
  HELP_TEXT,
  isStop,
  LedgerText,
  ledgerTextPrompt,
  ledgerTextSchema,
  prettyDate,
  rupees,
  todayIST,
} from './bill-reader';
import { LedgerService } from './ledger.service';

const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

/**
 * The owner keeps accounts by WhatsApp: a bill photo or a short note sent to the Rating Badhao number
 * becomes a ledger entry. Parties who reply STOP to a payment reminder are paused.
 */
@Injectable()
export class AccountsWhatsappService implements OnModuleInit {
  private readonly logger = new Logger(AccountsWhatsappService.name);

  constructor(
    @InjectDb() private readonly db: Database,
    private readonly inbox: InboxService,
    private readonly ai: AiService,
    private readonly billing: BillingService,
    private readonly ledger: LedgerService,
  ) {}

  onModuleInit() {
    this.inbox.onPlatformInbound((e) => this.handle(e));
  }

  async handle(e: PlatformInboundEvent) {
    if (e.message.type === 'text' && isStop(e.message.text)) {
      const paused = await this.ledger.pauseByPhone(e.from);
      if (paused.length) await this.say(e.from, 'Okay, you won’t get payment reminders from us any more. 🙏');
      return;
    }
    const tenant = await this.ownerTenant(e.from);
    if (!tenant) return; // A customer replying to a review request, or someone we don't know.
    try {
      const reply = await this.process(tenant, e);
      if (reply) await this.say(e.from, reply);
    } catch (err) {
      this.logger.error(`Accounts message from owner of ${tenant.id} failed: ${(err as Error).message}`);
      await this.say(e.from, 'Sorry, I couldn’t read that just now. Please try again in a minute, or add it in the Rating Badhao app.');
    }
  }

  /** Returns the reply to send the owner. Exposed for the dashboard's photo upload and for tests. */
  async process(tenant: { id: string; name: string }, e: Pick<PlatformInboundEvent, 'message'> & { image?: { data: Buffer; mime: string } }): Promise<string | null> {
    const msg = e.message;
    if (msg.type === 'image' || e.image) {
      const image = e.image ?? (msg.mediaId ? await this.inbox.downloadPlatformMedia(msg.mediaId) : null);
      if (!image) return null;
      return this.fromPhoto(tenant, image, msg.text ?? null);
    }
    if (msg.type === 'document') return 'Please send the bill as a photo (not a PDF) and I’ll note it.';
    if (msg.type !== 'text' || !msg.text?.trim()) return null;

    const cmd = command(msg.text);
    if (cmd === 'help') return HELP_TEXT;
    if (cmd === 'balance') return this.duesText(tenant.id);
    if (cmd === 'undo') {
      const last = await this.ledger.lastWhatsappEntry(tenant.id);
      if (!last) return 'There’s nothing recent to undo.';
      await this.ledger.removeEntry(tenant.id, last.entry.id);
      return `Removed: ${last.entry.kind === 'bill' ? 'bill' : 'payment'} of ${rupees(last.entry.amountPaise)} for ${last.partyName}.`;
    }
    return this.fromText(tenant, msg.text);
  }

  private async fromPhoto(tenant: { id: string; name: string }, image: { data: Buffer; mime: string }, caption: string | null) {
    const mime = image.mime.split(';')[0]!.trim();
    if (!IMAGE_TYPES.includes(mime)) return 'Please send the bill as a JPG or PNG photo.';
    if (image.data.length > MAX_IMAGE_BYTES) return 'That photo is too large. Please send a smaller photo (under 5 MB).';
    const today = todayIST();
    const res = await this.ai.completeJson<BillPhoto>(
      {
        tenantId: tenant.id,
        feature: 'bill_photo',
        tier: 'write',
        ...billPhotoPrompt(tenant.name, today),
        images: [{ data: image.data.toString('base64'), mime }],
        maxTokens: 400,
        temperature: 0,
        simulate: () => JSON.stringify({ isBill: true, direction: 'theirs_to_pay', party: caption?.trim() || 'Test Customer', partyPhone: null, amount: 1000, date: today, billNumber: null, paid: false, summary: '(AI in test mode)' }),
      },
      billPhotoSchema,
    );
    const b = res.value;
    if (!b.isBill) return 'That doesn’t look like a bill. Send a clear photo of the bill, or type it like: *Ramesh 2500 udhaar*';
    if (b.direction === 'ours_to_pay') return `This looks like a bill from your supplier${b.party ? ` (${b.party})` : ''}. For now I only keep track of money customers owe you.`;
    // A caption names the customer when the bill doesn't ("Sharma ji").
    const partyName = b.party ?? caption?.trim() ?? null;
    if (!partyName || !b.amount) {
      return `I couldn’t read the ${!partyName ? 'customer’s name' : 'total'} on this bill. Send the photo again with the customer’s name as the caption, or type it like: *Ramesh 2500 udhaar*`;
    }
    const party = await this.ledger.findOrCreateParty(tenant.id, partyName, cleanPhone(b.partyPhone));
    const date = b.date && b.date <= today ? b.date : today;
    const amountPaise = Math.round(b.amount * 100);
    await this.ledger.addEntry(tenant.id, party.id, {
      kind: 'bill',
      amountPaise,
      date,
      billNumber: b.billNumber,
      note: b.summary,
      source: 'whatsapp_photo',
      aiGenerationId: res.generationId,
    });
    if (b.paid) {
      await this.ledger.addEntry(tenant.id, party.id, { kind: 'payment', amountPaise, date, note: 'Paid on the bill', source: 'whatsapp_photo', aiGenerationId: res.generationId });
    }
    return this.confirmation(tenant.id, party.id, party.name, party.phone, b.paid ? 'paid bill' : 'bill', amountPaise, date, b.billNumber);
  }

  private async fromText(tenant: { id: string; name: string }, text: string) {
    const res = await this.ai.completeJson<LedgerText>(
      {
        tenantId: tenant.id,
        feature: 'ledger_text',
        tier: 'fast',
        ...ledgerTextPrompt(tenant.name, todayIST(), text),
        maxTokens: 200,
        temperature: 0,
        simulate: () => JSON.stringify(simulateText(text)),
      },
      ledgerTextSchema,
    );
    const t = res.value;
    if (t.intent === 'balance') return this.duesText(tenant.id, t.party);
    const phone = cleanPhone(t.partyPhone);
    if ((t.intent === 'other' || !t.amount) && t.party && phone) {
      const existing = await this.ledger.findPartyByName(tenant.id, t.party);
      const party = existing ? await this.ledger.updateParty(tenant.id, existing.id, { phone }) : await this.ledger.findOrCreateParty(tenant.id, t.party, phone);
      return `Saved ${party.name}’s number. Payment reminders will go to +${phone}.`;
    }
    if ((t.intent !== 'bill' && t.intent !== 'payment') || !t.party || !t.amount) return `I didn’t understand that.\n\n${HELP_TEXT}`;

    if (t.intent === 'payment' && !(await this.ledger.findPartyByName(tenant.id, t.party))) {
      return `I don’t have anyone called “${t.party}” yet. Check the spelling, or type *hisaab* to see names.`;
    }
    const party = await this.ledger.findOrCreateParty(tenant.id, t.party, phone);
    const today = todayIST();
    const date = t.date && t.date <= today ? t.date : today;
    const amountPaise = Math.round(t.amount * 100);
    await this.ledger.addEntry(tenant.id, party.id, { kind: t.intent, amountPaise, date, note: t.note, source: 'whatsapp_text', aiGenerationId: res.generationId });
    return this.confirmation(tenant.id, party.id, party.name, party.phone, t.intent, amountPaise, date, null);
  }

  private async confirmation(tenantId: string, partyId: string, name: string, phone: string | null, what: 'bill' | 'paid bill' | 'payment', amountPaise: number, date: string, billNumber: string | null) {
    const b = await this.ledger.balanceOf(tenantId, partyId);
    const head =
      what === 'payment'
        ? `✅ Payment noted: ${name} paid ${rupees(amountPaise)} (${prettyDate(date)}).`
        : what === 'paid bill'
          ? `✅ Paid bill noted: ${name}, ${rupees(amountPaise)}${billNumber ? `, bill ${billNumber}` : ''} (${prettyDate(date)}).`
          : `✅ Bill noted: ${name} owes ${rupees(amountPaise)}${billNumber ? ` (bill ${billNumber})` : ''}, ${prettyDate(date)}.`;
    const due = b.balance > 0 ? `Total due from ${name}: *${rupees(b.balance)}*` : b.balance < 0 ? `${name} has paid ${rupees(-b.balance)} extra.` : `${name} owes nothing now. 🎉`;
    const tip = b.balance > 0 && !phone ? `\nTo send ${name} reminders, reply: *${name} 98XXXXXXXX*` : '';
    return `${head}\n${due}${tip}\nWrong? Reply *undo*.`;
  }

  private async duesText(tenantId: string, partyName?: string | null) {
    const all = await this.ledger.balances(tenantId);
    if (partyName) {
      const p = all.find((x) => x.name.toLowerCase() === partyName.trim().toLowerCase());
      if (!p) return `I don’t have anyone called “${partyName}”.`;
      return p.balance > 0 ? `${p.name} owes *${rupees(p.balance)}*${p.oldestUnpaid ? ` (oldest unpaid bill ${prettyDate(p.oldestUnpaid)})` : ''}.` : `${p.name} owes nothing.`;
    }
    const due = all.filter((p) => p.balance > 0);
    if (!due.length) return 'Nobody owes you anything right now. 🎉';
    const total = due.reduce((s, p) => s + p.balance, 0);
    const lines = due.slice(0, 15).map((p) => `• ${p.name}: ${rupees(p.balance)}`);
    return `📒 *${rupees(total)}* due from ${due.length} ${due.length === 1 ? 'customer' : 'customers'}:\n${lines.join('\n')}${due.length > 15 ? `\n…and ${due.length - 15} more in the app.` : ''}`;
  }

  /**
   * The business whose owner WhatsApp number this is, if it has the accounts add-on. When one owner has
   * several such businesses, the first is used.
   */
  private async ownerTenant(from: string) {
    const rows = await this.db
      .select({ id: tenants.id, name: tenants.name })
      .from(businesses)
      .innerJoin(tenants, eq(tenants.id, businesses.tenantId))
      // Owner numbers are stored as "+91…"; WhatsApp sends "91…".
      .where(inArray(businesses.ownerWhatsapp, [from, `+${from}`]));
    for (const r of rows) if (await this.billing.hasAddon(r.id, ADDONS.accounts)) return r;
    return null;
  }

  private async say(to: string, text: string) {
    try {
      await this.inbox.replyFromPlatform(to, text);
    } catch (err) {
      this.logger.warn(`Couldn't reply to ${to}: ${(err as Error).message}`);
    }
  }
}

/** Development stand-in without an AI key: "Name 2500 udhaar" / "Name ne 1000 diye" / "Name 98765 43210". */
function simulateText(text: string): LedgerText {
  const phone = text.match(/\b[6-9]\d{4}\s?\d{5}\b/)?.[0] ?? null;
  const rest = phone ? text.replace(phone, '') : text;
  const amount = Number(rest.match(/(\d[\d,]*)/)?.[1]?.replace(/,/g, '') ?? NaN);
  const name = rest.replace(/\d[\d,]*/g, '').replace(/\b(udhaar|udhar|baaki|diye|ne|rs|rupaye|bill|jama|mile|paid|received)\b/gi, '').replace(/\s+/g, ' ').trim() || null;
  const payment = /\b(diye|jama|mile|paid|received)\b/i.test(text);
  if (phone && !Number.isFinite(amount)) return { intent: 'other', party: name, partyPhone: phone, amount: null, date: null, note: null };
  return { intent: Number.isFinite(amount) ? (payment ? 'payment' : 'bill') : 'other', party: name, partyPhone: phone, amount: Number.isFinite(amount) ? amount : null, date: null, note: null };
}
