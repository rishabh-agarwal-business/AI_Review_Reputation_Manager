import { Injectable, Logger } from '@nestjs/common';
import type { feedback } from '../../db';

export type FeedbackRow = typeof feedback.$inferSelect;
type Listener = (f: FeedbackRow) => Promise<void> | void;

/** Lets other modules (alerts) react to new private feedback without a hard dependency. */
@Injectable()
export class FeedbackEvents {
  private readonly logger = new Logger(FeedbackEvents.name);
  private readonly listeners: Listener[] = [];

  onCreated(l: Listener) {
    this.listeners.push(l);
  }

  async created(f: FeedbackRow) {
    for (const l of this.listeners) {
      try {
        await l(f);
      } catch (err) {
        this.logger.error(`Feedback listener failed: ${(err as Error).message}`);
      }
    }
  }
}
