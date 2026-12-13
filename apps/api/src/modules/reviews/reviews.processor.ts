import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger, OnApplicationBootstrap } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Database, InjectDb } from '@platform/core';
import type { Job, Queue } from 'bullmq';
import { eq } from 'drizzle-orm';
import { businesses, reviews } from '../../db';
import { PlanLimits } from '../../billing/plan-limits';
import { scheduleOrWarn } from '../../common/schedule';
import { AlertsService } from '../alerts/alerts.service';
import { ReviewLabeler } from './reply-writer';
import { REVIEWS_QUEUE, ReviewJob, ReviewSyncService } from './review-sync.service';
import { ReviewsService } from './reviews.service';

@Processor(REVIEWS_QUEUE, { concurrency: 5 })
export class ReviewsProcessor extends WorkerHost implements OnApplicationBootstrap {
  private readonly logger = new Logger(ReviewsProcessor.name);

  constructor(
    @InjectDb() private readonly db: Database,
    @InjectQueue(REVIEWS_QUEUE) private readonly queue: Queue,
    private readonly sync: ReviewSyncService,
    private readonly reviewsService: ReviewsService,
    private readonly labeler: ReviewLabeler,
    private readonly alerts: AlertsService,
    private readonly config: ConfigService,
    private readonly limits: PlanLimits,
  ) {
    super();
  }

  /** Periodic sync of all Google-linked branches. Idempotent across restarts and multiple workers. */
  async onApplicationBootstrap() {
    const minutes = this.config.get<number>('REVIEW_SYNC_MINUTES') ?? 10;
    // Don't hold up startup if Redis is down: the API should still answer, and say what's wrong.
    await scheduleOrWarn(this.logger, 'review sync', () =>
      this.queue.upsertJobScheduler('sync-all', { every: minutes * 60_000 }, { name: 'sync-all', data: { name: 'sync-all' } }),
    );
  }

  async process(job: Job<ReviewJob>) {
    const data = job.data;
    switch (data.name) {
      case 'sync-all': {
        const n = await this.sync.enqueueAll();
        return { queued: n };
      }
      case 'sync-location':
        return this.sync.syncLocation(data.locationId);
      case 'label':
        return this.label(data.reviewId);
      case 'alert':
        return this.alerts.badReview(data.reviewId);
      case 'auto-reply':
        return this.autoReply(data.reviewId);
    }
  }

  private async label(reviewId: string) {
    const [r] = await this.db.select().from(reviews).where(eq(reviews.id, reviewId)).limit(1);
    if (!r || r.sentiment) return;
    const l = await this.labeler.label(r.tenantId, r.id, r.rating, r.comment);
    await this.db
      .update(reviews)
      .set({ sentiment: l.sentiment, topics: [...l.topics], staffMentioned: [...l.staffNames] })
      .where(eq(reviews.id, reviewId));
  }

  private async autoReply(reviewId: string) {
    const [r] = await this.db
      .select({ tenantId: reviews.tenantId, rating: reviews.rating, replied: reviews.replyComment, enabled: businesses.autoReplyPositive })
      .from(reviews)
      .innerJoin(businesses, eq(businesses.tenantId, reviews.tenantId))
      .where(eq(reviews.id, reviewId))
      .limit(1);
    // Re-check at run time: the owner may have replied or switched auto-replies off meanwhile.
    if (!r || r.replied || !r.enabled || r.rating < 4) return;
    if (!(await this.limits.hasFeature(r.tenantId, 'autoReplies'))) return;
    const draft = await this.reviewsService.draft(r.tenantId, reviewId, {});
    if (draft.simulated) {
      this.logger.log(`Auto-reply for ${reviewId} left as a draft (AI is simulated)`);
      return;
    }
    await this.reviewsService.post(r.tenantId, reviewId, draft.text, { source: 'auto' });
  }
}
