import { BullModule } from '@nestjs/bullmq';
import { DynamicModule, Global, Module, Provider } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DEFAULT_JOB_OPTIONS } from '../jobs/jobs.module';
import { InboxProcessor } from './inbox.processor';
import { INBOX_QUEUE, InboxService } from './inbox.service';
import { MessagesProcessor } from './messages.processor';
import { MessagingService } from './messaging.service';
import { SmsClient, WhatsAppClient } from './providers';
import { MESSAGE_TEMPLATES, MESSAGES_QUEUE, TemplateRegistry } from './templates';
import { WhatsAppWebhookController } from './whatsapp-webhook.controller';

export interface MessagingModuleOptions {
  /** Template registry, or a factory reading template ids from validated config. */
  templates: TemplateRegistry | ((config: ConfigService) => TemplateRegistry);
  /** Run the send worker in this process (default true). */
  workers?: boolean;
}

/** WhatsApp (Meta Cloud API) + SMS (MSG91) with queueing, retries, SMS fallback, delivery receipts and a two-way inbox. */
@Global()
@Module({})
export class MessagingModule {
  static forRoot(options: MessagingModuleOptions): DynamicModule {
    const providers: Provider[] = [
      MessagingService,
      InboxService,
      WhatsAppClient,
      SmsClient,
      {
        provide: MESSAGE_TEMPLATES,
        inject: [ConfigService],
        useFactory: (config: ConfigService) =>
          typeof options.templates === 'function' ? options.templates(config) : options.templates,
      },
    ];
    if (options.workers !== false) providers.push(MessagesProcessor, InboxProcessor);
    return {
      module: MessagingModule,
      imports: [BullModule.registerQueue({ name: MESSAGES_QUEUE }), BullModule.registerQueue({ name: INBOX_QUEUE, defaultJobOptions: { ...DEFAULT_JOB_OPTIONS, attempts: 2, backoff: { type: 'fixed', delay: 5_000 } } })],
      controllers: [WhatsAppWebhookController],
      providers,
      exports: [MessagingService, InboxService, WhatsAppClient, SmsClient],
    };
  }
}
