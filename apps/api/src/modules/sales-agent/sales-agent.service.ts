import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AiService, BillingService, Database, InboundEvent, InboxService, InjectDb, MessagingService, tenants, waMessages } from '@platform/core';
import { and, desc, eq, ne, sql } from 'drizzle-orm';
import { businesses } from '../../db';
import { ADDONS } from '../../billing/plans';
import { AgentConfigService } from './agent-config.service';
import { AgentContext, AgentReply, agentReplySchema, buildAgentPrompt, checkReply, fallbackLine, matchLines, orderNoticeLine, orderTotal, rupeesText } from './agent-prompt';
import { Order, OrdersService } from './orders.service';

const oneLine = (s: string, max: number) => {
  const t = s.replace(/\s+/g, ' ').trim();
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
};

/** Answers customers on the business's WhatsApp number, takes orders and bookings, and hands over to staff. */
@Injectable()
export class SalesAgentService implements OnModuleInit {
  private readonly logger = new Logger(SalesAgentService.name);

  constructor(
    @InjectDb() private readonly db: Database,
    private readonly inbox: InboxService,
    private readonly ai: AiService,
    private readonly billing: BillingService,
    private readonly messaging: MessagingService,
    private readonly agentConfig: AgentConfigService,
    private readonly ordersService: OrdersService,
    private readonly config: ConfigService,
  ) {}

  onModuleInit() {
    this.inbox.onInbound((e) => this.handle(e));
  }

  async handle({ tenantId, conversation, message }: InboundEvent) {
    const isTest = conversation.customerPhone.startsWith('test:');
    if (conversation.mode !== 'ai') return;
    if (!(await this.billing.hasAddon(tenantId, ADDONS.salesAgent))) return;
    const settings = await this.agentConfig.settings(tenantId);
    if (!settings.enabled && !isTest) return;

    // Several quick messages in a row: answer once, after the last one. Compared in SQL, because
    // Postgres keeps microseconds and a JS Date doesn't.
    const [newer] = await this.db
      .select({ id: waMessages.id })
      .from(waMessages)
      .where(
        and(
          eq(waMessages.conversationId, conversation.id),
          eq(waMessages.direction, 'in'),
          ne(waMessages.id, message.id),
          sql`${waMessages.createdAt} > (select m.created_at from wa_messages m where m.id = ${message.id})`,
        ),
      )
      .limit(1);
    if (newer) return;

    if (message.type === 'audio') {
      await this.inbox.reply(tenantId, conversation.id, fallbackLine('voice', settings.language), { author: 'ai' });
      return;
    }
    if (message.type === 'image' || message.type === 'document') {
      await this.inbox.reply(tenantId, conversation.id, fallbackLine('media', settings.language), { author: 'ai' });
      await this.handover(tenantId, conversation.id, conversation.customerName ?? conversation.customerPhone, message.type === 'image' ? 'Sent a photo' : 'Sent a document', isTest);
      return;
    }

    const ctx = await this.context(tenantId, conversation.id, conversation.customerName, settings);
    let reply: AgentReply;
    try {
      const res = await this.ai.completeJson<AgentReply>(
        {
          tenantId,
          feature: 'sales_agent',
          tier: 'write',
          ...buildAgentPrompt(ctx),
          maxTokens: 700,
          temperature: 0.3,
          refType: 'wa_conversation',
          refId: conversation.id,
          simulate: () => JSON.stringify(simulateReply(ctx)),
        },
        agentReplySchema.superRefine((r, issue) => {
          const problem = checkReply(r, ctx);
          if (problem) issue.addIssue({ code: 'custom', message: problem });
        }),
      );
      reply = res.value;
    } catch (err) {
      this.logger.warn(`Sales agent couldn't answer ${conversation.id}: ${(err as Error).message}`);
      await this.inbox.reply(tenantId, conversation.id, fallbackLine('error', settings.language), { author: 'ai' });
      await this.handover(tenantId, conversation.id, conversation.customerName ?? conversation.customerPhone, 'The assistant couldn’t answer', isTest);
      return;
    }

    let text = reply.reply;
    let order: Order | null = null;
    if ((reply.action === 'order' || reply.action === 'booking') && reply.order) {
      const lines = matchLines(reply.order.items, ctx.catalog);
      order = await this.ordersService.create(tenantId, {
        kind: reply.action,
        conversationId: conversation.id,
        customerPhone: conversation.customerPhone,
        customerName: reply.order.customerName ?? conversation.customerName,
        lines,
        totalPaise: orderTotal(lines),
        address: reply.order.address ?? null,
        preferredTime: reply.order.preferredTime ?? null,
        notes: reply.order.notes ?? null,
        source: 'ai',
        test: isTest,
      });
      text = `${text}\n\n${orderNoticeLine(order.kind, order.number, settings.language, message.text ?? '')}`;
    }

    await this.inbox.reply(tenantId, conversation.id, text, { author: 'ai' });
    if (order && !isTest) await this.notifyOrder(tenantId, order);
    if (reply.action === 'handover') {
      await this.handover(tenantId, conversation.id, conversation.customerName ?? conversation.customerPhone, reply.handoverReason ?? 'Asked for a person', isTest);
    }
  }

  private async context(tenantId: string, conversationId: string, customerName: string | null, settings: Awaited<ReturnType<AgentConfigService['settings']>>): Promise<AgentContext> {
    const [[biz], catalog, recent] = await Promise.all([
      this.db
        .select({ name: tenants.name, category: businesses.category, city: businesses.city })
        .from(businesses)
        .innerJoin(tenants, eq(tenants.id, businesses.tenantId))
        .where(eq(businesses.tenantId, tenantId))
        .limit(1),
      this.agentConfig.catalog(tenantId),
      this.db
        .select({ author: waMessages.author, text: waMessages.text, type: waMessages.type })
        .from(waMessages)
        .where(eq(waMessages.conversationId, conversationId))
        .orderBy(desc(waMessages.createdAt))
        .limit(20),
    ]);
    return {
      businessName: biz?.name ?? 'the business',
      category: biz?.category ?? 'business',
      city: biz?.city ?? '',
      about: settings.about,
      language: settings.language,
      takes: settings.takes,
      paymentInfo: settings.paymentInfo,
      catalog,
      customerName,
      history: recent
        .reverse()
        .map((m) => ({ author: m.author, text: m.text ?? (m.type === 'image' ? '[photo]' : `[${m.type}]`) })),
    };
  }

  /** Staff take over: the assistant goes quiet in this chat and the owner gets a WhatsApp alert. */
  private async handover(tenantId: string, conversationId: string, customer: string, reason: string, isTest: boolean) {
    const conv = await this.inbox.conversationById(tenantId, conversationId);
    if (conv.mode === 'human') return;
    await this.inbox.setMode(tenantId, conversationId, 'human', reason);
    if (isTest) return;
    const owner = await this.ownerWhatsapp(tenantId);
    if (!owner) return;
    await this.messaging.send({
      tenantId,
      to: owner,
      route: 'whatsapp',
      template: 'chat_handover',
      vars: { customer: oneLine(customer, 60), reason: oneLine(reason, 120), link: `${this.config.get('WEB_URL')}/dashboard/chats?id=${conversationId}` },
      refType: 'wa_conversation',
      refId: conversationId,
    });
  }

  private async notifyOrder(tenantId: string, order: Order) {
    const owner = await this.ownerWhatsapp(tenantId);
    if (!owner) return;
    const summary = order.lines.map((l) => `${l.qty} × ${l.name}`).join(', ') + (order.totalPaise != null ? ` (${rupeesText(order.totalPaise)})` : '');
    await this.messaging.send({
      tenantId,
      to: owner,
      route: 'whatsapp',
      template: 'order_alert',
      vars: {
        kind: order.kind,
        number: String(order.number),
        customer: oneLine(order.customerName ?? `+${order.customerPhone}`, 60),
        summary: oneLine(summary, 200),
        link: `${this.config.get('WEB_URL')}/dashboard/orders`,
      },
      refType: 'order',
      refId: order.id,
    });
  }

  private async ownerWhatsapp(tenantId: string) {
    const [b] = await this.db.select({ owner: businesses.ownerWhatsapp }).from(businesses).where(eq(businesses.tenantId, tenantId)).limit(1);
    return b?.owner ?? null;
  }
}

/** Development stand-in when no AI key is set: echoes the catalogue so the test chat still works. */
function simulateReply(ctx: AgentContext): AgentReply {
  const last = ctx.history.filter((m) => m.author === 'customer').pop()?.text.toLowerCase() ?? '';
  if (/human|person|insaan|owner|manager/.test(last)) return { reply: 'Ji, hamari team aapko jaldi reply karegi 🙏', action: 'handover', handoverReason: 'Asked for a person' };
  const items = ctx.catalog.filter((c) => c.available).slice(0, 3);
  const list = items.map((i) => `${i.name}${i.pricePaise != null ? `: ${rupeesText(i.pricePaise)}` : ''}`).join('\n');
  return { reply: `Namaste ji! (AI is in test mode)\n${list || 'Catalogue abhi khaali hai.'}`, action: 'none' };
}
