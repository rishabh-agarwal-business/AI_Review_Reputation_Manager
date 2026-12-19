import { BadRequestException, ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AiService, BillingService, Database, InjectDb, MessagingService, tenants } from '@platform/core';
import { and, desc, eq, gte, sql } from 'drizzle-orm';
import { z } from 'zod';
import { businesses, calls, CallTurn, voiceSettings } from '../../db';
import { ADDONS, VOICE_MINUTES_PER_MONTH } from '../../billing/plans';
import { startOfMonthIST } from '../../billing/plan-limits';
import { AgentConfigService } from '../sales-agent/agent-config.service';
import { matchLines, orderTotal } from '../sales-agent/agent-prompt';
import { OrdersService } from '../sales-agent/orders.service';
import type { BridgeHooks, CallStart, SessionPlan, ToolResult } from './call-bridge';
import { defaultGreeting, nowInIndia, voiceInstructions, voiceTools } from './voice-prompt';

export type VoiceSettings = typeof voiceSettings.$inferSelect;
export type Call = typeof calls.$inferSelect;

const summarySchema = z.object({ summary: z.string().trim().min(1).max(300), followUp: z.string().trim().max(300).nullable().catch(null) });

const oneLine = (s: string, max: number) => {
  const t = s.replace(/\s+/g, ' ').trim();
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
};

/** Settings, numbers, minutes, and what happens during and after each call. */
@Injectable()
export class VoiceService {
  private readonly logger = new Logger(VoiceService.name);

  constructor(
    @InjectDb() private readonly db: Database,
    private readonly billing: BillingService,
    private readonly agentConfig: AgentConfigService,
    private readonly ordersService: OrdersService,
    private readonly messaging: MessagingService,
    private readonly ai: AiService,
    private readonly config: ConfigService,
  ) {}

  // ---- Settings and numbers ------------------------------------------------------------------

  async settings(tenantId: string): Promise<VoiceSettings> {
    const [s] = await this.db.select().from(voiceSettings).where(eq(voiceSettings.tenantId, tenantId)).limit(1);
    if (s) return s;
    const [created] = await this.db.insert(voiceSettings).values({ tenantId }).onConflictDoNothing().returning();
    return created ?? (await this.settings(tenantId));
  }

  async saveSettings(tenantId: string, patch: Partial<Pick<VoiceSettings, 'enabled' | 'greeting' | 'voice' | 'followUp' | 'transfer'>>) {
    const current = await this.settings(tenantId);
    if (patch.enabled && !current.exophone) throw new BadRequestException('Your receptionist number isn’t ready yet. Request it first.');
    const [s] = await this.db.update(voiceSettings).set(patch).where(eq(voiceSettings.tenantId, tenantId)).returning();
    return s!;
  }

  async requestNumber(tenantId: string) {
    await this.settings(tenantId);
    const [s] = await this.db.update(voiceSettings).set({ numberRequestedAt: new Date() }).where(eq(voiceSettings.tenantId, tenantId)).returning();
    return s!;
  }

  /** Platform staff assign an ExoPhone bought in the Exotel account (or clear it with null). */
  async assignNumber(tenantId: string, exophone: string | null) {
    await this.settings(tenantId);
    if (exophone) {
      const [taken] = await this.db.select({ tenantId: voiceSettings.tenantId }).from(voiceSettings).where(eq(voiceSettings.exophone, exophone)).limit(1);
      if (taken && taken.tenantId !== tenantId) throw new ConflictException('That number is assigned to another business');
    }
    const [s] = await this.db
      .update(voiceSettings)
      .set({ exophone, ...(exophone ? {} : { enabled: false }) })
      .where(eq(voiceSettings.tenantId, tenantId))
      .returning();
    return s!;
  }

  async minutesUsed(tenantId: string) {
    const [r] = await this.db
      .select({ s: sql<number>`coalesce(sum(${calls.durationSec}), 0)::int` })
      .from(calls)
      .where(and(eq(calls.tenantId, tenantId), gte(calls.startedAt, startOfMonthIST())));
    return Math.ceil((r?.s ?? 0) / 60);
  }

  listCalls(tenantId: string, limit = 50) {
    return this.db.select().from(calls).where(eq(calls.tenantId, tenantId)).orderBy(desc(calls.startedAt)).limit(Math.min(limit, 100));
  }

  async callBySid(callSid: string) {
    const [c] = await this.db.select().from(calls).where(eq(calls.callSid, callSid)).limit(1);
    return c ?? null;
  }

  /** For the Exotel Passthru after the bot: connect to the owner when asked, or when the bot didn't answer. */
  async shouldConnectToOwner(callSid: string, recordingUrl?: string) {
    const c = await this.callBySid(callSid);
    if (c && recordingUrl) await this.db.update(calls).set({ recordingUrl }).where(eq(calls.id, c.id));
    if (!c) return true; // the bot never took the call (unknown number, switched off, minutes used up)
    return c.transferRequested || c.outcome === 'limit' || c.outcome === 'failed';
  }

  // ---- During a call -------------------------------------------------------------------------

  /** Hooks for one call's bridge. */
  hooksFor(): BridgeHooks {
    let call: Call | null = null;
    let tenantName = '';
    let catalog: Awaited<ReturnType<AgentConfigService['catalog']>> = [];
    const transcript: CallTurn[] = [];

    return {
      start: async (start: CallStart): Promise<SessionPlan | null> => {
        if (!start.to || !start.callSid) return null;
        const [row] = await this.db
          .select({ settings: voiceSettings, name: tenants.name, category: businesses.category, city: businesses.city })
          .from(voiceSettings)
          .innerJoin(tenants, eq(tenants.id, voiceSettings.tenantId))
          .innerJoin(businesses, eq(businesses.tenantId, voiceSettings.tenantId))
          .where(eq(voiceSettings.exophone, start.to))
          .limit(1);
        if (!row || !row.settings.enabled) return null;
        const tenantId = row.settings.tenantId;
        const over = !(await this.billing.hasAddon(tenantId, ADDONS.voice)) || (await this.minutesUsed(tenantId)) >= VOICE_MINUTES_PER_MONTH;
        [call] = await this.db
          .insert(calls)
          .values({ tenantId, callSid: start.callSid, fromPhone: start.from, outcome: over ? 'limit' : 'answered', ...(over ? { endedAt: new Date(), durationSec: 0 } : {}) })
          .onConflictDoNothing()
          .returning();
        if (!call || over) return null;
        tenantName = row.name;
        const agent = await this.agentConfig.settings(tenantId);
        catalog = await this.agentConfig.catalog(tenantId);
        const ctx = {
          businessName: row.name,
          category: row.category,
          city: row.city,
          about: agent.about,
          greeting: row.settings.greeting,
          catalog,
          takes: agent.takes,
          transfer: row.settings.transfer,
          nowText: nowInIndia(),
        };
        return {
          instructions: voiceInstructions(ctx),
          tools: voiceTools(ctx),
          voice: row.settings.voice,
          greeting: row.settings.greeting?.trim() || defaultGreeting(row.name),
        };
      },

      tool: async (name, args): Promise<ToolResult> => {
        if (!call) return { output: { ok: false } };
        const str = (k: string) => (typeof args[k] === 'string' ? (args[k] as string).trim().slice(0, 300) : null);
        if (name === 'book_appointment') {
          const items = Array.isArray(args.items) ? (args.items as unknown[]).filter((i): i is string => typeof i === 'string').slice(0, 10) : [];
          const lines = matchLines(items.map((n) => ({ name: n, qty: 1 })), catalog);
          const order = await this.ordersService.create(call.tenantId, {
            kind: 'booking',
            channel: 'call',
            conversationId: null,
            customerPhone: call.fromPhone ?? 'unknown',
            customerName: str('caller_name'),
            lines: lines.length ? lines : [{ name: 'Call booking', qty: 1, pricePaise: null, catalogItemId: null }],
            totalPaise: orderTotal(lines),
            preferredTime: str('preferred_time'),
            notes: str('notes'),
            source: 'ai',
            test: false,
          });
          await this.db.update(calls).set({ outcome: 'booking', orderId: order.id, callerName: str('caller_name') }).where(eq(calls.id, call.id));
          call = { ...call, outcome: 'booking', orderId: order.id };
          return { output: { ok: true, booking_number: order.number, note: 'Tell the caller the team will confirm on WhatsApp.' } };
        }
        if (name === 'take_message') {
          const message = str('message') ?? '';
          await this.db
            .update(calls)
            .set({ outcome: call.outcome === 'booking' ? 'booking' : 'message', message, callerName: str('caller_name') })
            .where(eq(calls.id, call.id));
          call = { ...call, message, callerName: str('caller_name'), outcome: call.outcome === 'booking' ? 'booking' : 'message' };
          return { output: { ok: true, note: 'Tell the caller the owner will call back.' } };
        }
        if (name === 'transfer_to_person') {
          await this.db.update(calls).set({ transferRequested: true, outcome: 'transferred' }).where(eq(calls.id, call.id));
          call = { ...call, transferRequested: true, outcome: 'transferred' };
          return { output: { ok: true }, then: 'hangup' };
        }
        if (name === 'end_call') return { output: { ok: true }, then: 'hangup' };
        return { output: { ok: false, error: 'Unknown tool' } };
      },

      turn: (role, text) => {
        transcript.push({ role, text });
      },

      end: async (reason) => {
        if (!call) return;
        const endedAt = new Date();
        const durationSec = Math.max(1, Math.round((endedAt.getTime() - call.startedAt.getTime()) / 1000));
        await this.db.update(calls).set({ endedAt, durationSec, transcript }).where(eq(calls.id, call.id));
        this.logger.log(`Call ${call.callSid} ended after ${durationSec}s (${reason})`);
        await this.afterCall(call.id, tenantName).catch((err: Error) => this.logger.error(`After-call work for ${call!.callSid} failed: ${err.message}`));
      },
    };
  }

  // ---- After a call --------------------------------------------------------------------------

  /** Summary, owner alerts for messages and bookings, and the caller's WhatsApp follow-up. */
  async afterCall(callId: string, businessName: string) {
    const [c] = await this.db.select().from(calls).where(eq(calls.id, callId)).limit(1);
    if (!c) return;
    const settings = await this.settings(c.tenantId);
    const text = c.transcript.map((t) => `${t.role === 'caller' ? 'Caller' : 'Receptionist'}: ${t.text}`).join('\n');
    let summary: string | null = null;
    let followUp: string | null = null;
    if (text) {
      const res = await this.ai.completeJson(
        {
          tenantId: c.tenantId,
          feature: 'call_summary',
          tier: 'fast',
          system: 'You summarise phone calls to a small Indian business for its owner, in plain English.',
          prompt: `Call transcript:\n${text.slice(0, 8000)}\n\nReturn JSON: "summary" (one or two sentences for the owner: who called, what they wanted, what was agreed), "followUp" (one short sentence to WhatsApp the caller confirming what happens next, e.g. "Your trial session request for Saturday 6 pm is noted; we'll confirm shortly." or null if nothing was agreed).`,
          maxTokens: 250,
          temperature: 0.2,
          simulate: () => JSON.stringify({ summary: `Call from +${c.fromPhone ?? 'unknown'} (AI in test mode).`, followUp: null }),
        },
        summarySchema,
      );
      summary = res.value.summary;
      followUp = res.value.followUp;
      await this.db.update(calls).set({ summary }).where(eq(calls.id, c.id));
    }

    const [biz] = await this.db.select({ owner: businesses.ownerWhatsapp }).from(businesses).where(eq(businesses.tenantId, c.tenantId)).limit(1);
    const caller = c.callerName ?? (c.fromPhone ? `+${c.fromPhone}` : 'A caller');
    if (biz?.owner && c.outcome === 'message') {
      await this.messaging.send({
        tenantId: c.tenantId,
        to: biz.owner,
        route: 'whatsapp',
        template: 'call_message',
        vars: { caller: oneLine(caller, 60), business: oneLine(businessName, 60), message: oneLine(c.message ?? summary ?? '', 300), phone: c.fromPhone ? `+${c.fromPhone}` : 'number hidden' },
        refType: 'call',
        refId: c.id,
      });
    }
    if (biz?.owner && c.outcome === 'booking' && c.orderId) {
      const order = await this.ordersService.byId(c.tenantId, c.orderId);
      if (order) {
        await this.messaging.send({
          tenantId: c.tenantId,
          to: biz.owner,
          route: 'whatsapp',
          template: 'order_alert',
          vars: {
            kind: 'booking',
            number: String(order.number),
            customer: oneLine(caller, 60),
            summary: oneLine(`${order.lines.map((l) => l.name).join(', ')}${order.preferredTime ? `, ${order.preferredTime}` : ''} (by phone)`, 200),
            link: `${this.config.get('WEB_URL')}/dashboard/orders`,
          },
          refType: 'order',
          refId: order.id,
        });
      }
    }
    if (settings.followUp && followUp && c.fromPhone && /^91[6-9]\d{9}$/.test(c.fromPhone)) {
      await this.messaging.send({
        tenantId: c.tenantId,
        to: c.fromPhone,
        route: 'whatsapp',
        template: 'call_followup',
        vars: { name: oneLine(c.callerName ?? 'ji', 40), business: oneLine(businessName, 60), summary: oneLine(followUp, 250) },
        refType: 'call',
        refId: c.id,
      });
      await this.db.update(calls).set({ followUpSentAt: new Date() }).where(eq(calls.id, c.id));
    }
  }

  async call(tenantId: string, id: string) {
    const [c] = await this.db.select().from(calls).where(and(eq(calls.tenantId, tenantId), eq(calls.id, id))).limit(1);
    if (!c) throw new NotFoundException('Call not found');
    return c;
  }
}
