import { InjectQueue } from '@nestjs/bullmq';
import { Injectable, Logger } from '@nestjs/common';
import { Database, InjectDb } from '@platform/core';
import type { Queue } from 'bullmq';
import { and, eq, isNotNull, sql } from 'drizzle-orm';
import { businesses, googleConnections, locations, reviews } from '../../db';
import { GbpClient, GbpReview, STAR_VALUES } from '../google/gbp.client';
import { GoogleAuthError } from '../google/google-oauth.service';

export const REVIEWS_QUEUE = 'reviews';
export type ReviewJob =
  | { name: 'sync-all' }
  | { name: 'sync-location'; locationId: string }
  | { name: 'label'; reviewId: string }
  | { name: 'alert'; reviewId: string }
  | { name: 'auto-reply'; reviewId: string };

/** The first sync imports a branch's whole review history: 50 per page, up to 10,000 reviews. */
const MAX_PAGES_FIRST_SYNC = 200;
/** Alerts and auto-replies only for reviews this recent, so connecting an old profile doesn't flood the owner. */
const FRESH_MS = 3 * 86_400_000;

@Injectable()
export class ReviewSyncService {
  private readonly logger = new Logger(ReviewSyncService.name);

  constructor(
    @InjectDb() private readonly db: Database,
    private readonly gbp: GbpClient,
    @InjectQueue(REVIEWS_QUEUE) private readonly queue: Queue,
  ) {}

  /** Queues a sync for every Google-linked branch of active tenants with a working connection. */
  async enqueueAll() {
    const rows = await this.db
      .select({ id: locations.id })
      .from(locations)
      .innerJoin(googleConnections, eq(googleConnections.tenantId, locations.tenantId))
      .where(and(isNotNull(locations.googleLocationName), eq(googleConnections.status, 'active')));
    await this.queue.addBulk(
      rows.map((r) => ({
        name: 'sync-location',
        data: { name: 'sync-location', locationId: r.id },
        // De-duplicates: a location already waiting for a sync isn't queued twice.
        opts: { jobId: `sync-${r.id}-${Math.floor(Date.now() / 60_000)}` },
      })),
    );
    return rows.length;
  }

  enqueueLocation(locationId: string) {
    return this.queue.add('sync-location', { name: 'sync-location', locationId }, { jobId: `sync-${locationId}-now-${Date.now()}` });
  }

  async syncLocation(locationId: string) {
    const [loc] = await this.db
      .select({
        id: locations.id,
        tenantId: locations.tenantId,
        account: locations.googleAccountName,
        location: locations.googleLocationName,
        syncedAt: locations.reviewsSyncedAt,
        autoReply: businesses.autoReplyPositive,
      })
      .from(locations)
      .innerJoin(businesses, eq(businesses.tenantId, locations.tenantId))
      .where(eq(locations.id, locationId))
      .limit(1);
    if (!loc?.account || !loc.location) return { synced: 0 };

    const firstSync = !loc.syncedAt;
    let pageToken: string | undefined;
    let pages = 0;
    let newest = loc.syncedAt?.getTime() ?? 0;
    let total = 0;
    let summary: { rating?: number; count?: number } = {};

    try {
      outer: do {
        const page = await this.gbp.listReviews(loc.tenantId, loc.account, loc.location, pageToken);
        if (pages === 0) summary = { rating: page.averageRating, count: page.totalReviewCount };
        pages++;
        for (const r of page.reviews ?? []) {
          const updated = new Date(r.updateTime).getTime();
          if (loc.syncedAt && updated <= loc.syncedAt.getTime()) break outer; // older pages already synced
          newest = Math.max(newest, updated);
          await this.upsert(loc.tenantId, loc.id, r, { firstSync, autoReply: loc.autoReply });
          total++;
        }
        pageToken = page.nextPageToken;
      } while (pageToken && (!firstSync || pages < MAX_PAGES_FIRST_SYNC));

      await this.db
        .update(locations)
        .set({
          googleRating: summary.rating ?? undefined,
          googleReviewCount: summary.count ?? undefined,
          reviewsSyncedAt: new Date(newest || Date.now()),
          syncError: null,
        })
        .where(eq(locations.id, loc.id));
      if (total) this.logger.log(`Synced ${total} reviews for location ${loc.id}`);
      return { synced: total };
    } catch (err) {
      await this.db.update(locations).set({ syncError: (err as Error).message.slice(0, 500) }).where(eq(locations.id, loc.id));
      if (err instanceof GoogleAuthError) return { synced: total }; // needs reconnect; retrying won't help
      throw err;
    }
  }

  private async upsert(tenantId: string, locationId: string, r: GbpReview, opts: { firstSync: boolean; autoReply: boolean }) {
    const rating = STAR_VALUES[r.starRating] ?? 0;
    if (!rating) return;
    const values = {
      tenantId,
      locationId,
      googleName: r.name,
      reviewerName: r.reviewer?.isAnonymous ? null : (r.reviewer?.displayName ?? null),
      reviewerPhotoUrl: r.reviewer?.profilePhotoUrl ?? null,
      rating,
      comment: r.comment ?? null,
      reviewedAt: new Date(r.createTime),
      googleUpdatedAt: new Date(r.updateTime),
      replyComment: r.reviewReply?.comment ?? null,
      repliedAt: r.reviewReply ? new Date(r.reviewReply.updateTime) : null,
    };
    const [row] = await this.db
      .insert(reviews)
      .values({ ...values, replySource: r.reviewReply ? 'google' : null })
      .onConflictDoUpdate({
        target: reviews.googleName,
        set: {
          ...values,
          // Keep our own source label if we posted the reply; otherwise it was replied on Google.
          replySource: sql`case when excluded.reply_comment is null then null else coalesce(${reviews.replySource}, 'google') end`,
        },
      })
      .returning({ id: reviews.id, inserted: sql<boolean>`(xmax = 0)` });
    if (!row) return;

    const fresh = Date.now() - values.reviewedAt.getTime() < FRESH_MS;
    if (row.inserted) {
      await this.queue.add('label', { name: 'label', reviewId: row.id });
      if (fresh || !opts.firstSync) {
        if (rating <= 2) await this.queue.add('alert', { name: 'alert', reviewId: row.id }, { jobId: `alert-${row.id}` });
        if (rating >= 4 && !r.reviewReply && opts.autoReply) {
          await this.queue.add('auto-reply', { name: 'auto-reply', reviewId: row.id }, { jobId: `auto-${row.id}`, delay: 5 * 60_000 });
        }
      }
    } else if (rating <= 2 && fresh) {
      // A review edited down to 1–2 stars also deserves an alert (deduplicated by alertedAt).
      await this.queue.add('alert', { name: 'alert', reviewId: row.id }, { jobId: `alert-${row.id}` });
    }
  }
}
