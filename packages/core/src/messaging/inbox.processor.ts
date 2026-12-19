import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import type { Job } from 'bullmq';
import { INBOX_QUEUE, InboxJob, InboxService } from './inbox.service';

/** Hands inbound WhatsApp messages to product handlers. Few retries: a late AI answer is worse than none. */
@Processor(INBOX_QUEUE, { concurrency: 5 })
export class InboxProcessor extends WorkerHost {
  private readonly logger = new Logger(InboxProcessor.name);

  constructor(private readonly inbox: InboxService) {
    super();
  }

  async process(job: Job<InboxJob>) {
    try {
      await this.inbox.dispatch(job.data);
    } catch (err) {
      this.logger.error(`Inbound ${job.id} failed: ${(err as Error).message}`);
      throw err;
    }
  }
}
