import { InjectQueue } from '@nestjs/bullmq';
import { BadRequestException, ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Queue } from 'bullmq';
import { and, desc, eq, lt, sql } from 'drizzle-orm';
import { CryptoService } from '../crypto/crypto.service';
import { Database, InjectDb, waConversations, waMessages, whatsappNumbers } from '../database';
import { PermanentSendError, WhatsAppClient, WhatsAppCredentials } from './providers';

export const INBOX_QUEUE = 'inbox';
/** Meta allows free-form replies for 24 hours after the customer's last message. */
export const SESSION_WINDOW_MS = 24 * 3600 * 1000;
const TEST_PREFIX = 'test:';
/** Phone number ids of placeholder numbers whose messages are simulated (smoke-test data). */
export const SIMULATED_NUMBER_PREFIX = 'smoke-';

export type Conversation = typeof waConversations.$inferSelect;
export type ChatMessage = typeof waMessages.$inferSelect;
export type WhatsAppNumber = typeof whatsappNumbers.$inferSelect;

export interface InboundMessage {
  type: string;
  text?: string | null;
  mediaId?: string | null;
  mediaMime?: string | null;
  providerMessageId?: string | null;
}

export interface InboundEvent {
  tenantId: string;
  conversation: Conversation;
  message: ChatMessage;
}

/** A message to the platform's own number (not a business number), e.g. an owner sending a bill photo. */
export interface PlatformInboundEvent {
  from: string;
  name: string | null;
  message: InboundMessage;
}

export type InboundHandler = (e: InboundEvent) => Promise<void>;
export type PlatformInboundHandler = (e: PlatformInboundEvent) => Promise<void>;

export interface InboxJob {
  kind: 'business' | 'platform';
  messageId?: string;
  platform?: PlatformInboundEvent;
}

/**
 * Two-way WhatsApp chat on a business's own number: stores conversations, sends replies, and hands
 * inbound messages to product handlers (sales agent, accounts…) on a queue so webhooks return fast.
 */
@Injectable()
export class InboxService {
  private readonly logger = new Logger(InboxService.name);
  private readonly handlers: InboundHandler[] = [];
  private readonly platformHandlers: PlatformInboundHandler[] = [];

  constructor(
    @InjectDb() private readonly db: Database,
    @InjectQueue(INBOX_QUEUE) private readonly queue: Queue<InboxJob>,
    private readonly whatsapp: WhatsAppClient,
    private readonly crypto: CryptoService,
    private readonly config: ConfigService,
  ) {}

  onInbound(handler: InboundHandler) {
    this.handlers.push(handler);
  }

  onPlatformInbound(handler: PlatformInboundHandler) {
    this.platformHandlers.push(handler);
  }

  /** Runs on the inbox worker. */
  async dispatch(job: InboxJob) {
    if (job.kind === 'platform' && job.platform) {
      for (const h of this.platformHandlers) await h(job.platform);
      return;
    }
    if (!job.messageId) return;
    const [message] = await this.db.select().from(waMessages).where(eq(waMessages.id, job.messageId)).limit(1);
    if (!message) return;
    const conversation = await this.conversationById(message.tenantId, message.conversationId);
    for (const h of this.handlers) await h({ tenantId: message.tenantId, conversation, message });
  }

  // ---- Numbers -------------------------------------------------------------------------------

  async number(tenantId: string) {
    const [n] = await this.db
      .select()
      .from(whatsappNumbers)
      .where(and(eq(whatsappNumbers.tenantId, tenantId), eq(whatsappNumbers.active, true)))
      .orderBy(desc(whatsappNumbers.createdAt))
      .limit(1);
    return n ?? null;
  }

  /**
   * Connects a business's own number after checking the credentials with Meta. Without WhatsApp
   * configured on the platform (development), the details are saved unchecked.
   */
  async connectNumber(tenantId: string, input: { phoneNumberId: string; wabaId?: string; accessToken: string }) {
    const [taken] = await this.db.select().from(whatsappNumbers).where(eq(whatsappNumbers.phoneNumberId, input.phoneNumberId)).limit(1);
    if (taken && taken.tenantId !== tenantId) throw new ConflictException('This WhatsApp number is already connected to another business');
    if (input.phoneNumberId === this.config.get('WHATSAPP_PHONE_NUMBER_ID')) {
      throw new BadRequestException('That is the Rating Badhao number. Connect the business’s own WhatsApp number.');
    }
    let displayPhone = input.phoneNumberId;
    if (this.whatsapp.configured) {
      try {
        displayPhone = (await this.whatsapp.verifyNumber({ phoneNumberId: input.phoneNumberId, accessToken: input.accessToken })).displayPhone;
      } catch (err) {
        throw new BadRequestException((err as Error).message);
      }
    }
    const values = {
      tenantId,
      phoneNumberId: input.phoneNumberId,
      wabaId: input.wabaId ?? null,
      displayPhone,
      accessTokenEnc: this.crypto.encrypt(input.accessToken),
      active: true,
    };
    await this.db.update(whatsappNumbers).set({ active: false }).where(eq(whatsappNumbers.tenantId, tenantId));
    const [row] = await this.db
      .insert(whatsappNumbers)
      .values(values)
      .onConflictDoUpdate({ target: whatsappNumbers.phoneNumberId, set: values })
      .returning();
    return this.presentNumber(row!);
  }

  async disconnectNumber(tenantId: string) {
    await this.db.update(whatsappNumbers).set({ active: false }).where(eq(whatsappNumbers.tenantId, tenantId));
  }

  presentNumber(n: WhatsAppNumber | null) {
    if (!n) return null;
    const { accessTokenEnc, ...rest } = n;
    return rest;
  }

  private credsFor(n: WhatsAppNumber | null): WhatsAppCredentials | null {
    if (!n || !n.active) return null;
    return { phoneNumberId: n.phoneNumberId, accessToken: this.crypto.decrypt(n.accessTokenEnc) };
  }

  async credentials(tenantId: string) {
    return this.credsFor(await this.number(tenantId));
  }

  // ---- Inbound -------------------------------------------------------------------------------

  /** Called by the webhook for each message Meta delivers. Returns false when the number isn't known. */
  async receiveFromWebhook(phoneNumberId: string, from: string, name: string | null, msg: InboundMessage) {
    if (phoneNumberId === this.config.get('WHATSAPP_PHONE_NUMBER_ID')) {
      await this.queue.add('platform', { kind: 'platform', platform: { from, name, message: msg } }, { jobId: msg.providerMessageId ? `p-${msg.providerMessageId}` : undefined });
      return true;
    }
    const [n] = await this.db
      .select()
      .from(whatsappNumbers)
      .where(and(eq(whatsappNumbers.phoneNumberId, phoneNumberId), eq(whatsappNumbers.active, true)))
      .limit(1);
    if (!n) {
      this.logger.warn(`Message for unknown WhatsApp number ${phoneNumberId}`);
      return false;
    }
    await this.receive(n.tenantId, n.id, from, name, msg);
    return true;
  }

  /** Stores an inbound message (idempotent per provider id) and queues it for the product handlers. */
  async receive(tenantId: string, numberId: string | null, from: string, name: string | null, msg: InboundMessage) {
    if (msg.providerMessageId) {
      const [dup] = await this.db.select({ id: waMessages.id }).from(waMessages).where(eq(waMessages.providerMessageId, msg.providerMessageId)).limit(1);
      if (dup) return null;
    }
    const now = new Date();
    const preview = previewOf(msg);
    const [conv] = await this.db
      .insert(waConversations)
      .values({ tenantId, numberId, customerPhone: from, customerName: name, lastInboundAt: now, lastMessageAt: now, lastMessagePreview: preview, unread: 1 })
      .onConflictDoUpdate({
        target: [waConversations.tenantId, waConversations.customerPhone],
        set: {
          numberId,
          customerName: sql`coalesce(${name}, ${waConversations.customerName})`,
          lastInboundAt: now,
          lastMessageAt: now,
          lastMessagePreview: preview,
          unread: sql`${waConversations.unread} + 1`,
        },
      })
      .returning();
    const [message] = await this.db
      .insert(waMessages)
      .values({
        tenantId,
        conversationId: conv!.id,
        direction: 'in',
        author: 'customer',
        type: msg.type,
        text: msg.text ?? null,
        mediaId: msg.mediaId ?? null,
        mediaMime: msg.mediaMime ?? null,
        status: 'received',
        providerMessageId: msg.providerMessageId ?? null,
      })
      .onConflictDoNothing()
      .returning();
    if (!message) return null;
    await this.queue.add('business', { kind: 'business', messageId: message.id }, { jobId: message.id });
    return { conversation: conv!, message };
  }

  /** The in-app test chat: lets the owner talk to their assistant before connecting a number. */
  async receiveTest(tenantId: string, userId: string, text: string) {
    return this.receive(tenantId, null, `${TEST_PREFIX}${userId}`, 'Test chat', { type: 'text', text });
  }

  testConversationKey(userId: string) {
    return `${TEST_PREFIX}${userId}`;
  }

  // ---- Outbound ------------------------------------------------------------------------------

  /** Sends a free-form reply inside the 24-hour window. Test chats never leave the app. */
  async reply(
    tenantId: string,
    conversationId: string,
    text: string,
    opts: { author: 'ai' | 'staff' | 'system'; userId?: string; buttons?: { id: string; title: string }[] },
  ) {
    const conv = await this.conversationById(tenantId, conversationId);
    const isTest = conv.customerPhone.startsWith(TEST_PREFIX);
    if (!isTest && !this.canReply(conv)) {
      throw new BadRequestException('More than 24 hours since the customer’s last message. WhatsApp only allows a template message now.');
    }
    const number = !isTest && conv.numberId ? await this.numberById(conv.numberId) : null;
    // Test chats and the smoke-test business's placeholder number ("smoke-…") never reach Meta.
    const simulated = isTest || !!number?.phoneNumberId.startsWith(SIMULATED_NUMBER_PREFIX);
    const creds = simulated ? null : this.credsFor(number);
    if (!simulated && !creds) throw new BadRequestException('This WhatsApp number is no longer connected');

    const [message] = await this.db
      .insert(waMessages)
      .values({
        tenantId,
        conversationId,
        direction: 'out',
        author: opts.author,
        type: opts.buttons?.length ? 'interactive' : 'text',
        text,
        status: 'queued',
        userId: opts.userId ?? null,
      })
      .returning();
    let patch: Partial<ChatMessage>;
    try {
      const res = opts.buttons?.length
        ? await this.whatsapp.sendButtons(creds, conv.customerPhone, text, opts.buttons)
        : await this.whatsapp.sendText(creds, conv.customerPhone, text);
      patch = { status: 'sent', providerMessageId: res.simulated ? null : res.providerMessageId };
    } catch (err) {
      patch = { status: 'failed', error: (err as Error).message.slice(0, 500) };
      if (!(err instanceof PermanentSendError)) this.logger.error(`Reply failed: ${(err as Error).message}`);
    }
    const [saved] = await this.db.update(waMessages).set(patch).where(eq(waMessages.id, message!.id)).returning();
    await this.db
      .update(waConversations)
      .set({ lastMessageAt: new Date(), lastMessagePreview: text.slice(0, 120), ...(opts.author === 'staff' ? { unread: 0 } : {}) })
      .where(eq(waConversations.id, conversationId));
    return saved!;
  }

  canReply(conv: Conversation, now = Date.now()) {
    return !!conv.lastInboundAt && now - conv.lastInboundAt.getTime() < SESSION_WINDOW_MS;
  }

  /** Delivery receipts for replies. Never moves backwards. */
  async applyStatus(providerMessageId: string, status: 'sent' | 'delivered' | 'read' | 'failed', error?: string) {
    const rank = { queued: 0, received: 0, sent: 1, delivered: 2, read: 3, failed: 1 } as const;
    const [m] = await this.db.select().from(waMessages).where(eq(waMessages.providerMessageId, providerMessageId)).limit(1);
    if (!m) return false;
    if (status === 'failed' ? rank[m.status] >= 2 : rank[status] <= rank[m.status]) return true;
    await this.db.update(waMessages).set({ status, error: error ?? null }).where(eq(waMessages.id, m.id));
    return true;
  }

  async downloadMedia(tenantId: string, message: ChatMessage) {
    if (!message.mediaId) throw new BadRequestException('This message has no attachment');
    const creds = await this.credentials(tenantId);
    if (!creds) throw new BadRequestException('WhatsApp number not connected');
    return this.whatsapp.downloadMedia(creds, message.mediaId);
  }

  /** Media sent to the platform number (e.g. an owner's bill photo). */
  async downloadPlatformMedia(mediaId: string) {
    const phoneNumberId = this.config.get<string>('WHATSAPP_PHONE_NUMBER_ID');
    const accessToken = this.config.get<string>('WHATSAPP_ACCESS_TOKEN');
    if (!phoneNumberId || !accessToken) throw new BadRequestException('WhatsApp is not configured');
    return this.whatsapp.downloadMedia({ phoneNumberId, accessToken }, mediaId);
  }

  /** Free-form text from the platform number to someone who messaged it in the last 24 hours. */
  async replyFromPlatform(to: string, text: string) {
    const phoneNumberId = this.config.get<string>('WHATSAPP_PHONE_NUMBER_ID');
    const accessToken = this.config.get<string>('WHATSAPP_ACCESS_TOKEN');
    return this.whatsapp.sendText(phoneNumberId && accessToken ? { phoneNumberId, accessToken } : null, to, text);
  }

  // ---- Reading -------------------------------------------------------------------------------

  async conversations(tenantId: string, q: { mode?: 'ai' | 'human'; before?: Date; limit?: number } = {}) {
    const conds = [eq(waConversations.tenantId, tenantId)];
    if (q.mode) conds.push(eq(waConversations.mode, q.mode));
    if (q.before) conds.push(lt(waConversations.lastMessageAt, q.before));
    return this.db
      .select()
      .from(waConversations)
      .where(and(...conds))
      .orderBy(desc(waConversations.lastMessageAt))
      .limit(Math.min(q.limit ?? 30, 100));
  }

  async conversationById(tenantId: string, id: string) {
    const [c] = await this.db
      .select()
      .from(waConversations)
      .where(and(eq(waConversations.tenantId, tenantId), eq(waConversations.id, id)))
      .limit(1);
    if (!c) throw new NotFoundException('Conversation not found');
    return c;
  }

  async conversationByCustomer(tenantId: string, customerPhone: string) {
    const [c] = await this.db
      .select()
      .from(waConversations)
      .where(and(eq(waConversations.tenantId, tenantId), eq(waConversations.customerPhone, customerPhone)))
      .limit(1);
    return c ?? null;
  }

  /** Newest last; `limit` most recent messages. */
  async messages(tenantId: string, conversationId: string, limit = 50) {
    await this.conversationById(tenantId, conversationId);
    const rows = await this.db
      .select()
      .from(waMessages)
      .where(and(eq(waMessages.tenantId, tenantId), eq(waMessages.conversationId, conversationId)))
      .orderBy(desc(waMessages.createdAt))
      .limit(Math.min(limit, 200));
    return rows.reverse();
  }

  async setMode(tenantId: string, conversationId: string, mode: 'ai' | 'human', reason?: string) {
    const [c] = await this.db
      .update(waConversations)
      .set({ mode, handoverReason: mode === 'human' ? (reason ?? null) : null })
      .where(and(eq(waConversations.tenantId, tenantId), eq(waConversations.id, conversationId)))
      .returning();
    if (!c) throw new NotFoundException('Conversation not found');
    return c;
  }

  async markRead(tenantId: string, conversationId: string) {
    await this.db
      .update(waConversations)
      .set({ unread: 0 })
      .where(and(eq(waConversations.tenantId, tenantId), eq(waConversations.id, conversationId)));
  }

  private async numberById(id: string) {
    const [n] = await this.db.select().from(whatsappNumbers).where(eq(whatsappNumbers.id, id)).limit(1);
    return n ?? null;
  }
}

function previewOf(msg: InboundMessage) {
  if (msg.text) return msg.text.slice(0, 120);
  return { image: '📷 Photo', document: '📄 Document', audio: '🎤 Voice note', location: '📍 Location' }[msg.type] ?? 'Message';
}
