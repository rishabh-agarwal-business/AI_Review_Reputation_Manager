import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Database, InjectDb, MessagingService, tenants } from '@platform/core';
import { and, eq, isNull } from 'drizzle-orm';
import { businesses, locations, reviews } from '../../db';
import { FeedbackEvents, FeedbackRow } from '../feedback/feedback.events';

/** WhatsApp text params may not contain newlines or long runs of spaces. */
const oneLine = (s: string, max: number) => {
  const t = s.replace(/\s+/g, ' ').trim();
  return t.length > max ? `${t.slice(0, max - 1)}…` : t || '(no text)';
};

/** Tells the owner on WhatsApp about bad reviews and private feedback, once per item. */
@Injectable()
export class AlertsService implements OnModuleInit {
  private readonly logger = new Logger(AlertsService.name);

  constructor(
    @InjectDb() private readonly db: Database,
    private readonly messaging: MessagingService,
    private readonly feedbackEvents: FeedbackEvents,
    private readonly config: ConfigService,
  ) {}

  onModuleInit() {
    this.feedbackEvents.onCreated((f) => this.feedbackReceived(f));
  }

  async badReview(reviewId: string) {
    // Claim the alert atomically so parallel syncs can't double-send.
    const [review] = await this.db
      .update(reviews)
      .set({ alertedAt: new Date() })
      .where(and(eq(reviews.id, reviewId), isNull(reviews.alertedAt)))
      .returning();
    if (!review) return;
    const ctx = await this.context(review.tenantId, review.locationId);
    if (!ctx) return;
    await this.messaging.send({
      tenantId: review.tenantId,
      to: ctx.ownerWhatsapp,
      route: 'whatsapp',
      template: 'bad_review_alert',
      vars: {
        rating: String(review.rating),
        place: ctx.place,
        reviewer: oneLine(review.reviewerName ?? 'A customer', 60),
        snippet: oneLine(review.comment ?? '', 200),
        link: `${this.config.get('WEB_URL')}/dashboard/reviews?id=${review.id}`,
      },
      refType: 'review',
      refId: review.id,
    });
    this.logger.log(`Bad-review alert queued for review ${review.id}`);
  }

  private async feedbackReceived(f: FeedbackRow) {
    const ctx = await this.context(f.tenantId, f.locationId);
    if (!ctx) return;
    await this.messaging.send({
      tenantId: f.tenantId,
      to: ctx.ownerWhatsapp,
      route: 'whatsapp',
      template: 'feedback_alert',
      vars: {
        rating: String(f.rating),
        place: ctx.place,
        reviewer: oneLine(f.customerName ?? 'A customer', 60),
        snippet: oneLine(f.message, 200),
        link: `${this.config.get('WEB_URL')}/dashboard/feedback`,
      },
      refType: 'feedback',
      refId: f.id,
    });
  }

  private async context(tenantId: string, locationId: string) {
    const [row] = await this.db
      .select({ ownerWhatsapp: businesses.ownerWhatsapp, tenantName: tenants.name, locationName: locations.name })
      .from(businesses)
      .innerJoin(tenants, eq(tenants.id, businesses.tenantId))
      .innerJoin(locations, eq(locations.id, locationId))
      .where(eq(businesses.tenantId, tenantId))
      .limit(1);
    if (!row) return null;
    return {
      ownerWhatsapp: row.ownerWhatsapp.replace(/^\+/, ''),
      place: row.locationName === row.tenantName ? row.tenantName : `${row.tenantName} (${row.locationName})`,
    };
  }
}
