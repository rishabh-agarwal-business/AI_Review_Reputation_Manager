import { BadGatewayException, BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { AiError, AiRejectedError, Database, InjectDb, tenants } from '@platform/core';
import type { ReplyLanguage } from '@platform/shared';
import { and, avg, count, desc, eq, gte, ilike, isNotNull, isNull, lte, or, sql } from 'drizzle-orm';
import { BillingService } from '@platform/core';
import { businesses, locations, reviewReplies, reviews } from '../../db';
import { GbpApiError, GbpClient } from '../google/gbp.client';
import { SMOKE_REVIEW_PREFIX } from '../admin/smoke';
import { GoogleAuthError } from '../google/google-oauth.service';
import { ReplyWriter } from './reply-writer';

export interface ReviewQuery {
  page: number;
  pageSize: number;
  locationId?: string;
  rating?: number;
  maxRating?: number;
  replied?: boolean;
  id?: string;
  q?: string;
  sentiment?: 'positive' | 'neutral' | 'negative';
}

const GOOGLE_REPLY_LIMIT = 4096;

@Injectable()
export class ReviewsService {
  constructor(
    @InjectDb() private readonly db: Database,
    private readonly writer: ReplyWriter,
    private readonly gbp: GbpClient,
    private readonly billing: BillingService,
  ) {}

  async list(tenantId: string, q: ReviewQuery) {
    const where = and(
      eq(reviews.tenantId, tenantId),
      q.id ? eq(reviews.id, q.id) : undefined,
      q.locationId ? eq(reviews.locationId, q.locationId) : undefined,
      q.rating ? eq(reviews.rating, q.rating) : undefined,
      q.maxRating ? lte(reviews.rating, q.maxRating) : undefined,
      q.replied === true ? isNotNull(reviews.replyComment) : q.replied === false ? isNull(reviews.replyComment) : undefined,
      q.sentiment ? eq(reviews.sentiment, q.sentiment) : undefined,
      q.q ? or(ilike(reviews.comment, `%${escapeLike(q.q)}%`), ilike(reviews.reviewerName, `%${escapeLike(q.q)}%`)) : undefined,
    );
    const [items, [totals]] = await Promise.all([
      this.db
        .select({
          id: reviews.id,
          reviewerName: reviews.reviewerName,
          reviewerPhotoUrl: reviews.reviewerPhotoUrl,
          rating: reviews.rating,
          comment: reviews.comment,
          reviewedAt: reviews.reviewedAt,
          replyComment: reviews.replyComment,
          repliedAt: reviews.repliedAt,
          replySource: reviews.replySource,
          sentiment: reviews.sentiment,
          topics: reviews.topics,
          staffMentioned: reviews.staffMentioned,
          locationId: reviews.locationId,
          locationName: locations.name,
          canPost: sql<boolean>`${locations.googleLocationName} is not null`,
          draft: sql<string | null>`(select text from ${reviewReplies} rr where rr.review_id = ${reviews.id} and rr.status = 'draft' order by rr.created_at desc limit 1)`,
        })
        .from(reviews)
        .innerJoin(locations, eq(locations.id, reviews.locationId))
        .where(where)
        .orderBy(desc(reviews.reviewedAt))
        .limit(q.pageSize)
        .offset((q.page - 1) * q.pageSize),
      this.db.select({ total: count() }).from(reviews).where(where),
    ]);
    return { items, total: totals?.total ?? 0, page: q.page, pageSize: q.pageSize };
  }

  async summary(tenantId: string) {
    const since = new Date(Date.now() - 30 * 86_400_000);
    const [all] = await this.db
      .select({
        total: count(),
        average: avg(reviews.rating),
        unreplied: sql<number>`count(*) filter (where ${reviews.replyComment} is null)::int`,
        unrepliedNegative: sql<number>`count(*) filter (where ${reviews.replyComment} is null and ${reviews.rating} <= 3)::int`,
        last30: sql<number>`count(*) filter (where ${reviews.reviewedAt} >= ${since})::int`,
        replied: sql<number>`count(*) filter (where ${reviews.replyComment} is not null)::int`,
        r1: sql<number>`count(*) filter (where ${reviews.rating} = 1)::int`,
        r2: sql<number>`count(*) filter (where ${reviews.rating} = 2)::int`,
        r3: sql<number>`count(*) filter (where ${reviews.rating} = 3)::int`,
        r4: sql<number>`count(*) filter (where ${reviews.rating} = 4)::int`,
        r5: sql<number>`count(*) filter (where ${reviews.rating} = 5)::int`,
      })
      .from(reviews)
      .where(eq(reviews.tenantId, tenantId));
    const locs = await this.db
      .select({
        id: locations.id,
        name: locations.name,
        googleRating: locations.googleRating,
        googleReviewCount: locations.googleReviewCount,
        linked: sql<boolean>`${locations.googleLocationName} is not null`,
        syncedAt: locations.reviewsSyncedAt,
        syncError: locations.syncError,
      })
      .from(locations)
      .where(eq(locations.tenantId, tenantId));
    return {
      total: all?.total ?? 0,
      average: all?.average ? Number(Number(all.average).toFixed(2)) : null,
      unreplied: all?.unreplied ?? 0,
      unrepliedNegative: all?.unrepliedNegative ?? 0,
      last30: all?.last30 ?? 0,
      replied: all?.replied ?? 0,
      /** Count of reviews per star rating, index 0 = 1 star. */
      distribution: [all?.r1 ?? 0, all?.r2 ?? 0, all?.r3 ?? 0, all?.r4 ?? 0, all?.r5 ?? 0],
      locations: locs,
    };
  }

  async draft(tenantId: string, reviewId: string, opts: { language?: ReplyLanguage; instructions?: string }) {
    await this.billing.assertActive(tenantId);
    const review = await this.get(tenantId, reviewId);
    const [biz] = await this.db
      .select({
        name: tenants.name,
        category: businesses.category,
        city: businesses.city,
        tone: businesses.replyTone,
        signature: businesses.replySignature,
        language: businesses.replyLanguage,
      })
      .from(businesses)
      .innerJoin(tenants, eq(tenants.id, businesses.tenantId))
      .where(eq(businesses.tenantId, tenantId))
      .limit(1);
    if (!biz) throw new NotFoundException('Business not found');

    const past = await this.db
      .select({ text: reviews.replyComment })
      .from(reviews)
      .where(and(eq(reviews.tenantId, tenantId), isNotNull(reviews.replyComment), gte(reviews.rating, review.rating >= 4 ? 4 : 1), lte(reviews.rating, review.rating >= 4 ? 5 : 3)))
      .orderBy(desc(reviews.repliedAt))
      .limit(3);

    const language = opts.language ?? (biz.language as ReplyLanguage);
    try {
      const out = await this.writer.draft({
        tenantId,
        reviewId,
        business: biz,
        review,
        language,
        pastReplies: past.map((p) => p.text!).filter(Boolean),
        instructions: opts.instructions,
      });
      const [row] = await this.db
        .insert(reviewReplies)
        .values({ tenantId, reviewId, text: out.text, language, aiGenerationId: out.generationId })
        .returning();
      return { id: row!.id, text: out.text, language, simulated: out.simulated };
    } catch (err) {
      if (err instanceof AiRejectedError) throw new BadRequestException('Couldn’t write a safe reply for this review. Write it yourself or try again.');
      if (err instanceof AiError) throw new BadGatewayException(err.message);
      throw err;
    }
  }

  /** Posts a reply to Google. `text` may be the AI draft as-is or edited by the owner. */
  async post(tenantId: string, reviewId: string, text: string, opts: { userId?: string; source: 'app' | 'auto' }) {
    await this.billing.assertActive(tenantId);
    const review = await this.get(tenantId, reviewId);
    const comment = text.trim();
    if (!comment) throw new BadRequestException('Write a reply first');
    if (comment.length > GOOGLE_REPLY_LIMIT) throw new BadRequestException('Google allows replies up to 4,096 characters');
    if (!review.canPost) throw new BadRequestException('Link this branch to Google to post replies. You can copy the text and post it on Google meanwhile.');

    const [draft] = await this.db
      .select()
      .from(reviewReplies)
      .where(and(eq(reviewReplies.reviewId, reviewId), eq(reviewReplies.status, 'draft')))
      .orderBy(desc(reviewReplies.createdAt))
      .limit(1);

    try {
      // Smoke-test reviews are not on Google: the reply is saved here only, so the flow can be tested in production.
      if (!review.googleName.startsWith(SMOKE_REVIEW_PREFIX)) await this.gbp.replyToReview(tenantId, review.googleName, comment);
    } catch (err) {
      const message = err instanceof GbpApiError || err instanceof GoogleAuthError ? err.message : 'Google did not accept the reply';
      if (draft) await this.db.update(reviewReplies).set({ status: 'failed', error: message }).where(eq(reviewReplies.id, draft.id));
      throw new BadGatewayException(`Google: ${message}`);
    }

    const now = new Date();
    await this.db.transaction(async (tx) => {
      await tx.update(reviews).set({ replyComment: comment, repliedAt: now, replySource: opts.source }).where(eq(reviews.id, reviewId));
      if (draft) {
        await tx
          .update(reviewReplies)
          .set({ status: 'posted', text: comment, edited: draft.text.trim() !== comment, postedAt: now, postedByUserId: opts.userId })
          .where(eq(reviewReplies.id, draft.id));
      } else {
        await tx.insert(reviewReplies).values({
          tenantId,
          reviewId,
          text: comment,
          language: 'manual',
          status: 'posted',
          postedAt: now,
          postedByUserId: opts.userId,
        });
      }
    });
    return { replyComment: comment, repliedAt: now };
  }

  async get(tenantId: string, id: string) {
    const [row] = await this.db
      .select({
        id: reviews.id,
        rating: reviews.rating,
        comment: reviews.comment,
        reviewerName: reviews.reviewerName,
        googleName: reviews.googleName,
        replyComment: reviews.replyComment,
        canPost: sql<boolean>`${locations.googleLocationName} is not null`,
      })
      .from(reviews)
      .innerJoin(locations, eq(locations.id, reviews.locationId))
      .where(and(eq(reviews.tenantId, tenantId), eq(reviews.id, id)))
      .limit(1);
    if (!row) throw new NotFoundException('Review not found');
    return row;
  }
}

/** Escapes % and _ so user text is matched literally in ILIKE. */
function escapeLike(s: string) {
  return s.replace(/[\\%_]/g, (c) => `\\${c}`);
}
