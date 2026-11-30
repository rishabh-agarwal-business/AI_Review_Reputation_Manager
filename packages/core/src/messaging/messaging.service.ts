import { InjectQueue } from '@nestjs/bullmq';
import { BadRequestException, Inject, Injectable, Logger } from '@nestjs/common';
import type { Queue } from 'bullmq';
import { eq } from 'drizzle-orm';
import { Database, InjectDb, outboundMessages } from '../database';
import { MESSAGE_TEMPLATES, MESSAGES_QUEUE, TemplateRegistry } from './templates';

export type OutboundMessage = typeof outboundMessages.$inferSelect;
export type MessageStatus = OutboundMessage['status'];
export type StatusListener = (msg: OutboundMessage) => void | Promise<void>;

export interface SendMessageInput {
  tenantId: string;
  /** E.164 digits without "+". */
  to: string;
  route: OutboundMessage['route'];
  template: string;
  vars: Record<string, string>;
  refType?: string;
  refId?: string;
  delayMs?: number;
}

export interface MessageJob {
  messageId: string;
  /** Set when WhatsApp failed and the message should go out as SMS. */
  fallback?: boolean;
}

const RANK: Record<MessageStatus, number> = { queued: 0, sent: 1, delivered: 2, read: 3, failed: 1 };

/** Queues WhatsApp/SMS messages, records them, and tells product code about delivery updates. */
@Injectable()
export class MessagingService {
  private readonly logger = new Logger(MessagingService.name);
  private readonly listeners: StatusListener[] = [];

  constructor(
    @InjectDb() private readonly db: Database,
    @InjectQueue(MESSAGES_QUEUE) private readonly queue: Queue<MessageJob>,
    @Inject(MESSAGE_TEMPLATES) private readonly templates: TemplateRegistry,
  ) {}

  async send(input: SendMessageInput): Promise<OutboundMessage> {
    const tpl = this.templates[input.template];
    if (!tpl) throw new BadRequestException(`Unknown message template "${input.template}"`);
    if (input.route === 'sms' && !tpl.sms) throw new BadRequestException(`Template "${input.template}" has no SMS version`);
    if (input.route !== 'sms' && !tpl.whatsapp) throw new BadRequestException(`Template "${input.template}" has no WhatsApp version`);

    const delay = Math.max(0, input.delayMs ?? 0);
    const [msg] = await this.db
      .insert(outboundMessages)
      .values({
        tenantId: input.tenantId,
        to: input.to,
        route: input.route,
        template: input.template,
        variables: input.vars,
        refType: input.refType,
        refId: input.refId,
        sendAt: new Date(Date.now() + delay),
      })
      .returning();
    await this.queue.add('send', { messageId: msg!.id }, { delay, jobId: msg!.id });
    return msg!;
  }

  /** Cancels a message that hasn't been sent yet (e.g. a scheduled review request). */
  async cancel(messageId: string): Promise<boolean> {
    const job = await this.queue.getJob(messageId);
    if (job && (await job.isDelayed())) {
      await job.remove();
      await this.update(messageId, { status: 'failed', error: 'Cancelled' });
      return true;
    }
    return false;
  }

  onStatusChange(listener: StatusListener) {
    this.listeners.push(listener);
  }

  async enqueueFallback(messageId: string) {
    await this.queue.add('send', { messageId, fallback: true }, { jobId: `${messageId}-sms` });
  }

  /** Applies a status update without moving backwards (e.g. "delivered" arriving after "read"). */
  async applyProviderStatus(providerMessageId: string, status: MessageStatus, error?: string) {
    const [msg] = await this.db
      .select()
      .from(outboundMessages)
      .where(eq(outboundMessages.providerMessageId, providerMessageId))
      .limit(1);
    if (!msg) return null;
    if (status === 'failed' ? RANK[msg.status] >= 2 : RANK[status] <= RANK[msg.status]) return msg;
    return this.update(msg.id, { status, error: error ?? null });
  }

  async update(id: string, patch: Partial<OutboundMessage>) {
    const [msg] = await this.db.update(outboundMessages).set(patch).where(eq(outboundMessages.id, id)).returning();
    if (msg && patch.status) await this.notify(msg);
    return msg ?? null;
  }

  async get(id: string) {
    const [msg] = await this.db.select().from(outboundMessages).where(eq(outboundMessages.id, id)).limit(1);
    return msg ?? null;
  }

  private async notify(msg: OutboundMessage) {
    for (const l of this.listeners) {
      try {
        await l(msg);
      } catch (err) {
        this.logger.error(`Status listener failed: ${(err as Error).message}`);
      }
    }
  }
}
