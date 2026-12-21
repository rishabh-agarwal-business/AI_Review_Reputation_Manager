import { Injectable } from '@nestjs/common';
import { Database, InjectDb } from '@platform/core';
import { and, count, eq, gte, lt, sql } from 'drizzle-orm';
import { PlanLimits } from '../../billing/plan-limits';
import { feedback, funnelVisits, locations, reviewRequests, reviews, staff } from '../../db';

const WEEKS = 12;

@Injectable()
export class DashboardService {
  constructor(
    @InjectDb() private readonly db: Database,
    private readonly limits: PlanLimits,
  ) {}

  async overview(tenantId: string, days: number) {
    const now = new Date();
    const from = new Date(now.getTime() - days * 86_400_000);
    const prevFrom = new Date(from.getTime() - days * 86_400_000);

    const reviewStats = (start: Date, end: Date) =>
      this.db
        .select({
          n: count(),
          avg: sql<string | null>`avg(${reviews.rating})`,
          replied: sql<number>`count(*) filter (where ${reviews.replyComment} is not null)::int`,
        })
        .from(reviews)
        .where(and(eq(reviews.tenantId, tenantId), gte(reviews.reviewedAt, start), lt(reviews.reviewedAt, end)));

    const [[cur], [prev], [overall], [requests], [funnel], series, usage, branchesOk, distribution, topics, [waiting], [complaints]] = await Promise.all([
      reviewStats(from, now),
      reviewStats(prevFrom, from),
      this.db.select({ n: count(), avg: sql<string | null>`avg(${reviews.rating})` }).from(reviews).where(eq(reviews.tenantId, tenantId)),
      this.db
        .select({ n: count() })
        .from(reviewRequests)
        .where(and(eq(reviewRequests.tenantId, tenantId), gte(reviewRequests.createdAt, from))),
      this.db
        .select({
          visits: count(),
          rated: sql<number>`count(${funnelVisits.rating})::int`,
          google: sql<number>`count(*) filter (where ${funnelVisits.outcome} = 'google')::int`,
          feedback: sql<number>`count(*) filter (where ${funnelVisits.outcome} = 'feedback')::int`,
          qr: sql<number>`count(*) filter (where ${funnelVisits.source} in ('qr','nfc'))::int`,
        })
        .from(funnelVisits)
        .where(and(eq(funnelVisits.tenantId, tenantId), gte(funnelVisits.createdAt, from))),
      this.weekly(tenantId),
      this.limits.usage(tenantId),
      this.limits.hasFeature(tenantId, 'branchComparison'),
      this.distribution(tenantId, from),
      this.topics(tenantId, from),
      // What the owner should act on today, whatever the period picked.
      this.db
        .select({
          reviews: sql<number>`count(*) filter (where ${reviews.replyComment} is null)::int`,
          negative: sql<number>`count(*) filter (where ${reviews.replyComment} is null and ${reviews.rating} <= 3)::int`,
        })
        .from(reviews)
        .where(eq(reviews.tenantId, tenantId)),
      this.db
        .select({ n: count() })
        .from(feedback)
        .where(and(eq(feedback.tenantId, tenantId), eq(feedback.status, 'new'))),
    ]);

    const linked = await this.db
      .select({ rating: locations.googleRating, count: locations.googleReviewCount })
      .from(locations)
      .where(and(eq(locations.tenantId, tenantId), sql`${locations.googleRating} is not null`));
    const googleCount = linked.reduce((a, l) => a + (l.count ?? 0), 0);
    const googleRating = googleCount ? linked.reduce((a, l) => a + (l.rating ?? 0) * (l.count ?? 0), 0) / googleCount : null;

    return {
      days,
      rating: {
        // Google's own figure when available; otherwise computed from synced reviews.
        current: googleRating ?? (overall?.avg ? Number(overall.avg) : null),
        totalReviews: googleCount || overall?.n || 0,
        periodAverage: cur?.avg ? Number(cur.avg) : null,
      },
      reviews: { period: cur?.n ?? 0, previous: prev?.n ?? 0 },
      replyRate: cur?.n ? cur.replied / cur.n : null,
      requests: { period: requests?.n ?? 0 },
      funnel: funnel ?? { visits: 0, rated: 0, google: 0, feedback: 0, qr: 0 },
      weekly: series,
      distribution,
      topics,
      usage: { requests: usage.requests, locations: usage.locations },
      entitlements: usage.entitlements,
      branches: branchesOk ? await this.branches(tenantId, from) : null,
      staff: branchesOk ? await this.staffBoard(tenantId, from) : null,
      attention: { unreplied: waiting?.reviews ?? 0, unrepliedNegative: waiting?.negative ?? 0, newFeedback: complaints?.n ?? 0 },
    };
  }

  /** Requests sent vs reviews received per week (IST weeks starting Monday), zero-filled. */
  private async weekly(tenantId: string) {
    const week = (col: unknown) => sql<string>`to_char(date_trunc('week', ${col} at time zone 'Asia/Kolkata'), 'YYYY-MM-DD')`;
    const since = new Date(Date.now() - WEEKS * 7 * 86_400_000);
    const [req, rev] = await Promise.all([
      this.db
        .select({ week: week(reviewRequests.createdAt), n: count() })
        .from(reviewRequests)
        .where(and(eq(reviewRequests.tenantId, tenantId), gte(reviewRequests.createdAt, since)))
        .groupBy(sql`1`),
      this.db
        .select({ week: week(reviews.reviewedAt), n: count(), avg: sql<string>`avg(${reviews.rating})` })
        .from(reviews)
        .where(and(eq(reviews.tenantId, tenantId), gte(reviews.reviewedAt, since)))
        .groupBy(sql`1`),
    ]);
    const reqMap = new Map(req.map((r) => [r.week, r.n]));
    const revMap = new Map(rev.map((r) => [r.week, r.n]));
    const avgMap = new Map(rev.map((r) => [r.week, Number(Number(r.avg).toFixed(2))]));
    const out: { week: string; requests: number; reviews: number; avgRating: number | null }[] = [];
    const monday = mondayIST(new Date());
    for (let i = WEEKS - 1; i >= 0; i--) {
      const key = new Date(monday.getTime() - i * 7 * 86_400_000).toISOString().slice(0, 10);
      out.push({ week: key, requests: reqMap.get(key) ?? 0, reviews: revMap.get(key) ?? 0, avgRating: avgMap.get(key) ?? null });
    }
    return out;
  }

  /** How many new reviews got each star rating, 5★ first. */
  private async distribution(tenantId: string, from: Date) {
    const rows = await this.db
      .select({ rating: reviews.rating, n: count() })
      .from(reviews)
      .where(and(eq(reviews.tenantId, tenantId), gte(reviews.reviewedAt, from)))
      .groupBy(reviews.rating);
    const by = new Map(rows.map((r) => [r.rating, r.n]));
    return [5, 4, 3, 2, 1].map((stars) => ({ stars, count: by.get(stars) ?? 0 }));
  }

  /** Topics the AI found in reviews, with how many mentions were negative. */
  private async topics(tenantId: string, from: Date) {
    const rows = await this.db.execute<{ topic: string; total: number; negative: number }>(sql`
      select t.topic, count(*)::int as total,
             count(*) filter (where ${reviews.sentiment} = 'negative')::int as negative
      from ${reviews}, jsonb_array_elements_text(coalesce(${reviews.topics}, '[]'::jsonb)) as t(topic)
      where ${reviews.tenantId} = ${tenantId} and ${reviews.reviewedAt} >= ${from}
      group by t.topic
      order by total desc
      limit 6`);
    return rows.rows;
  }

  private branches(tenantId: string, from: Date) {
    return this.db
      .select({
        id: locations.id,
        name: locations.name,
        googleRating: locations.googleRating,
        // Qualified by hand: inside a subquery Drizzle prints ${locations.id} as a bare "id", which would match r.id.
        reviews: sql<number>`(select count(*) from ${reviews} r where r.location_id = "locations"."id" and r.reviewed_at >= ${from})::int`,
        requests: sql<number>`(select count(*) from ${reviewRequests} q where q.location_id = "locations"."id" and q.created_at >= ${from})::int`,
      })
      .from(locations)
      .where(eq(locations.tenantId, tenantId));
  }

  private staffBoard(tenantId: string, from: Date) {
    return this.db
      .select({
        id: staff.id,
        name: staff.name,
        requests: sql<number>`count(${reviewRequests.id})::int`,
        // Ranked by requests sent, never by reviews or ratings: Google bans review targets for staff.
        opened: sql<number>`count(*) filter (where ${reviewRequests.status} in ('opened', 'rated', 'reviewed', 'feedback'))::int`,
      })
      .from(staff)
      .leftJoin(reviewRequests, and(eq(reviewRequests.staffId, staff.id), gte(reviewRequests.createdAt, from)))
      .where(eq(staff.tenantId, tenantId))
      .groupBy(staff.id)
      .orderBy(sql`3 desc`);
  }
}

function mondayIST(d: Date) {
  const ist = new Date(d.getTime() + 330 * 60_000);
  const day = (ist.getUTCDay() + 6) % 7;
  return new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate() - day));
}
