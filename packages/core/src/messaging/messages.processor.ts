import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Inject, Logger } from '@nestjs/common';
import type { Job } from 'bullmq';
import { MessageJob, MessagingService, OutboundMessage } from './messaging.service';
import { PermanentSendError, SmsClient, WhatsAppClient } from './providers';
import { MESSAGE_TEMPLATES, MESSAGES_QUEUE, TemplateRegistry } from './templates';

@Processor(MESSAGES_QUEUE, { concurrency: 10 })
export class MessagesProcessor extends WorkerHost {
  private readonly logger = new Logger(MessagesProcessor.name);

  constructor(
    private readonly messaging: MessagingService,
    private readonly whatsapp: WhatsAppClient,
    private readonly sms: SmsClient,
    @Inject(MESSAGE_TEMPLATES) private readonly templates: TemplateRegistry,
  ) {
    super();
  }

  async process(job: Job<MessageJob>) {
    const msg = await this.messaging.get(job.data.messageId);
    if (!msg) return;
    // Idempotent: a retried or duplicated job must not send twice.
    if (!job.data.fallback && msg.status !== 'queued') return;
    if (job.data.fallback && msg.channel === 'sms') return;

    const channel = job.data.fallback || msg.route === 'sms' ? 'sms' : 'whatsapp';
    try {
      await this.deliver(msg, channel);
    } catch (err) {
      const error = (err as Error).message;
      const canFallback = channel === 'whatsapp' && msg.route === 'whatsapp_then_sms' && !!this.templates[msg.template]?.sms;
      if (canFallback) {
        this.logger.warn(`WhatsApp failed for ${msg.id}, falling back to SMS: ${error}`);
        try {
          await this.deliver(msg, 'sms');
          return;
        } catch (smsErr) {
          return this.fail(job, msg, `WhatsApp: ${error}; SMS: ${(smsErr as Error).message}`, smsErr);
        }
      }
      return this.fail(job, msg, error, err);
    }
  }

  private async deliver(msg: OutboundMessage, channel: 'whatsapp' | 'sms') {
    const tpl = this.templates[msg.template];
    if (!tpl) throw new PermanentSendError(`Unknown template ${msg.template}`);
    const vars = msg.variables;
    const preview = tpl.preview(vars);
    const result =
      channel === 'whatsapp'
        ? await this.whatsapp.sendTemplate(
            msg.to,
            {
              name: tpl.whatsapp!.name,
              language: tpl.whatsapp!.language,
              body: tpl.whatsapp!.body(vars),
              urlButtonSuffix: tpl.whatsapp!.urlButtonSuffix?.(vars),
            },
            preview,
          )
        : await this.sms.sendFlow(msg.to, tpl.sms!.flowId, tpl.sms!.vars(vars), preview);

    await this.messaging.update(msg.id, {
      status: 'sent',
      channel,
      providerMessageId: result.providerMessageId,
      simulated: result.simulated,
      attempts: msg.attempts + 1,
      error: null,
    });
  }

  private async fail(job: Job<MessageJob>, msg: OutboundMessage, error: string, cause: unknown) {
    const lastAttempt = job.attemptsMade + 1 >= (job.opts.attempts ?? 1);
    if (cause instanceof PermanentSendError || lastAttempt) {
      await this.messaging.update(msg.id, { status: 'failed', error: error.slice(0, 1000), attempts: msg.attempts + 1 });
      return;
    }
    await this.messaging.update(msg.id, { error: error.slice(0, 1000), attempts: msg.attempts + 1 });
    throw cause; // BullMQ retries with backoff
  }
}
