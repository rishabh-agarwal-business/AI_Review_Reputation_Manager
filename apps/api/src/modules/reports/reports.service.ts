import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AiService, Database, InjectDb, MessagingService, tenants } from '@platform/core';
import { and, count, desc, eq, gte, isNotNull, lt, ne, sql } from 'drizzle-orm';
import { z } from 'zod';
import { businesses, feedback, locations, monthlyReports, ReportStats, ReportSummary, reviewRequests, reviews } from '../../db';
import { MONTH_RE, monthLabel, monthOf, monthRange } from './month';

const summarySchema = z.object({
  headline: z.string().min(5).max(200),
  wins: z.array(z.string().min(3).max(220)).max(3),
  fixes: z.array(z.string().min(3).max(220)).max(3),
  staffShoutout: z.string().max(220).nullable(),
});

const round1 = (n: number | null) => (n == null ? null : Math.round(n * 10) / 10);
const TOPIC_LABEL: Record<string, string> = { wait_time: 'waiting time' };
const topicLabel = (t: string) => TOPIC_LABEL[t] ?? t.replace(/_/g, ' ');

/** Builds the monthly report: numbers from the database, a short plain-language summary from the AI. */
@Injectable()
export class ReportsService {
  private readonly logger = new Logger(ReportsService.name);

  constructor(
    @InjectDb() private readonly db: Database,
    private readonly ai: AiService,
    private readonly messaging: MessagingService,
    private readonly config: ConfigService,
  ) {}

  async list(tenantId: string, q: { page: number; pageSize: number }) {
    const where = eq(monthlyReports.tenantId, tenantId);
    const [items, [total]] = await Promise.all([
      this.db
        .select({
          month: monthlyReports.month,
          headline: sql<string>`${monthlyReports.summary}->>'headline'`,
          reviews: sql<number>`(${monthlyReports.stats}->>'reviews')::int`,
          average: sql<number | null>`(${monthlyReports.stats}->>'average')::float`,
          sentAt: monthlyReports.sentAt,
          createdAt: monthlyReports.createdAt,
        })
        .from(monthlyReports)
        .where(where)
        .orderBy(desc(monthlyReports.month))
        .limit(q.pageSize)
        .offset((q.page - 1) * q.pageSize),
      this.db.select({ n: count() }).from(monthlyReports).where(where),
    ]);
    return { items, total: total?.n ?? 0, page: q.page, pageSize: q.pageSize };
  }

  async get(tenantId: string, month: string) {
    const [r] = await this.db
      .select()
      .from(monthlyReports)
      .where(and(eq(monthlyReports.tenantId, tenantId), eq(monthlyReports.month, month)))
      .limit(1);
    if (!r) throw new NotFoundException('No report for this month yet');
    return { ...r, label: monthLabel(r.month) };
  }

  /** Creates or refreshes the report for a month. Safe to run twice. */
  async generate(tenantId: string, month: string) {
    if (!MONTH_RE.test(month)) throw new BadRequestException('Month must look like 2026-11');
    if (month > monthOf()) throw new BadRequestException('That month hasn’t started yet');

    const stats = await this.stats(tenantId, month);
    const { summary, generationId } = await this.summarise(tenantId, month, stats);
    const values = { tenantId, month, stats, summary, aiGenerationId: generationId };
    const [row] = await this.db
      .insert(monthlyReports)
      .values(values)
      .onConflictDoUpdate({
        target: [monthlyReports.tenantId, monthlyReports.month],
        set: { stats, summary, aiGenerationId: generationId, updatedAt: new Date() },
      })
      .returning();
    return { ...row!, label: monthLabel(month) };
  }

  /** Sends the WhatsApp summary to the owner once per report. */
  async send(tenantId: string, month: string) {
    const [claimed] = await this.db
      .update(monthlyReports)
      .set({ sentAt: new Date() })
      .where(and(eq(monthlyReports.tenantId, tenantId), eq(monthlyReports.month, month), sql`${monthlyReports.sentAt} is null`))
      .returning();
    if (!claimed) return false;
    const [biz] = await this.db
      .select({ owner: businesses.ownerWhatsapp, name: tenants.name })
      .from(businesses)
      .innerJoin(tenants, eq(tenants.id, businesses.tenantId))
      .where(eq(businesses.tenantId, tenantId))
      .limit(1);
    if (!biz) return false;
    const s = claimed.stats;
    await this.messaging.send({
      tenantId,
      to: biz.owner.replace(/^\+/, ''),
      route: 'whatsapp',
      template: 'monthly_report',
      vars: {
        business: biz.name,
        month: monthLabel(month),
        reviews: String(s.reviews),
        rating: s.average == null ? '–' : s.average.toFixed(1),
        headline: claimed.summary.headline.replace(/\s+/g, ' ').slice(0, 200),
        link: `${this.config.get('WEB_URL')}/dashboard/reports?month=${month}`,
      },
      refType: 'monthly_report',
      refId: claimed.id,
    });
    return true;
  }

  async stats(tenantId: string, month: string): Promise<ReportStats> {
    const { start, end } = monthRange(month);
    const prevStart = new Date(start.getTime() - (end.getTime() - start.getTime()));
    const inMonth = and(eq(reviews.tenantId, tenantId), gte(reviews.reviewedAt, start), lt(reviews.reviewedAt, end));

    const [[cur], [prev], topicRows, staffRows, branchRows, [reqs], [fb], [reply]] = await Promise.all([
      this.db
        .select({
          n: count(),
          avg: sql<string | null>`avg(${reviews.rating})`,
          replied: sql<number>`count(*) filter (where ${reviews.replyComment} is not null)::int`,
          d1: sql<number>`count(*) filter (where ${reviews.rating} = 1)::int`,
          d2: sql<number>`count(*) filter (where ${reviews.rating} = 2)::int`,
          d3: sql<number>`count(*) filter (where ${reviews.rating} = 3)::int`,
          d4: sql<number>`count(*) filter (where ${reviews.rating} = 4)::int`,
          d5: sql<number>`count(*) filter (where ${reviews.rating} = 5)::int`,
        })
        .from(reviews)
        .where(inMonth),
      this.db
        .select({ n: count(), avg: sql<string | null>`avg(${reviews.rating})` })
        .from(reviews)
        .where(and(eq(reviews.tenantId, tenantId), gte(reviews.reviewedAt, prevStart), lt(reviews.reviewedAt, start))),
      this.db.execute<{ topic: string; positive: number; negative: number }>(sql`
        select t.topic,
               count(*) filter (where r.sentiment = 'positive')::int as positive,
               count(*) filter (where r.sentiment = 'negative')::int as negative
        from ${reviews} r, jsonb_array_elements_text(coalesce(r.topics, '[]'::jsonb)) as t(topic)
        where r.tenant_id = ${tenantId} and r.reviewed_at >= ${start} and r.reviewed_at < ${end}
        group by t.topic order by count(*) desc limit 8`),
      this.db.execute<{ name: string; mentions: number }>(sql`
        select initcap(s.name) as name, count(*)::int as mentions
        from ${reviews} r, jsonb_array_elements_text(coalesce(r.staff_mentioned, '[]'::jsonb)) as s(name)
        where r.tenant_id = ${tenantId} and r.reviewed_at >= ${start} and r.reviewed_at < ${end}
        group by initcap(s.name) order by mentions desc limit 5`),
      this.db
        .select({ name: locations.name, reviews: count(reviews.id), average: sql<string | null>`avg(${reviews.rating})` })
        .from(locations)
        .leftJoin(reviews, and(eq(reviews.locationId, locations.id), gte(reviews.reviewedAt, start), lt(reviews.reviewedAt, end)))
        .where(eq(locations.tenantId, tenantId))
        .groupBy(locations.id, locations.name),
      this.db
        .select({
          sent: sql<number>`count(*) filter (where ${reviewRequests.status} not in ('scheduled', 'failed'))::int`,
          google: sql<number>`count(*) filter (where ${reviewRequests.status} = 'reviewed')::int`,
        })
        .from(reviewRequests)
        .where(and(eq(reviewRequests.tenantId, tenantId), gte(reviewRequests.createdAt, start), lt(reviewRequests.createdAt, end))),
      this.db
        .select({ n: count() })
        .from(feedback)
        .where(and(eq(feedback.tenantId, tenantId), gte(feedback.createdAt, start), lt(feedback.createdAt, end))),
      this.db
        .select({
          median: sql<number | null>`percentile_cont(0.5) within group (order by extract(epoch from (${reviews.repliedAt} - ${reviews.reviewedAt})) / 3600)`,
        })
        .from(reviews)
        .where(and(inMonth, isNotNull(reviews.repliedAt), ne(reviews.replySource, 'google'))),
    ]);

    const rows = <T,>(r: unknown): T[] => ((r as { rows?: T[] }).rows ?? (r as T[]));
    return {
      reviews: cur?.n ?? 0,
      average: round1(cur?.avg == null ? null : Number(cur.avg)),
      distribution: [cur?.d1 ?? 0, cur?.d2 ?? 0, cur?.d3 ?? 0, cur?.d4 ?? 0, cur?.d5 ?? 0],
      replied: cur?.replied ?? 0,
      medianReplyHours: reply?.median == null ? null : round1(Number(reply.median)),
      previous: { reviews: prev?.n ?? 0, average: round1(prev?.avg == null ? null : Number(prev.avg)) },
      requestsSent: reqs?.sent ?? 0,
      wentToGoogle: reqs?.google ?? 0,
      privateFeedback: fb?.n ?? 0,
      topics: rows<{ topic: string; positive: number; negative: number }>(topicRows).map((t) => ({ ...t, topic: topicLabel(t.topic) })),
      staff: rows<{ name: string; mentions: number }>(staffRows),
      branches: branchRows.map((b) => ({ name: b.name, reviews: b.reviews, average: round1(b.average == null ? null : Number(b.average)) })),
    };
  }

  private async summarise(tenantId: string, month: string, s: ReportStats): Promise<{ summary: ReportSummary; generationId: string | null }> {
    if (s.reviews === 0 && s.requestsSent === 0) {
      return {
        summary: {
          headline: `No new reviews in ${monthLabel(month)}.`,
          wins: [],
          fixes: ['Send review requests after every visit. Most businesses see their first new reviews within a week.'],
          staffShoutout: null,
        },
        generationId: null,
      };
    }
    const { start, end } = monthRange(month);
    const samples = await this.db
      .select({ rating: reviews.rating, comment: reviews.comment })
      .from(reviews)
      .where(and(eq(reviews.tenantId, tenantId), gte(reviews.reviewedAt, start), lt(reviews.reviewedAt, end), isNotNull(reviews.comment)))
      .orderBy(reviews.rating, desc(reviews.reviewedAt))
      .limit(30);

    const res = await this.ai.completeJson(
      {
        tenantId,
        feature: 'monthly_report',
        tier: 'write',
        maxTokens: 500,
        temperature: 0.3,
        system:
          'You write a short monthly review report for the owner of an Indian local business. Plain, warm, specific English. ' +
          'Use ONLY the numbers and reviews given; never invent figures, names, offers or medical claims. ' +
          'Return JSON: {"headline": one sentence with the most important change, ' +
          '"wins": up to 3 short sentences on what customers praised or what improved, ' +
          '"fixes": up to 3 short, practical suggestions based on complaints, ' +
          '"staffShoutout": one sentence naming staff praised in reviews, or null}.',
        prompt: `Month: ${monthLabel(month)}\nNumbers: ${JSON.stringify(s)}\nReviews (rating: text):\n${samples
          .map((r) => `${r.rating}: ${r.comment!.replace(/\s+/g, ' ').slice(0, 300)}`)
          .join('\n')}`,
        refType: 'monthly_report',
        simulate: () => JSON.stringify(simulatedSummary(month, s)),
      },
      summarySchema,
    );
    return { summary: res.value, generationId: res.generationId };
  }

  /** Tenants with a business profile, for the monthly run. */
  async allTenantIds(): Promise<string[]> {
    const rows = await this.db.select({ id: businesses.tenantId }).from(businesses).innerJoin(tenants, eq(tenants.id, businesses.tenantId)).where(eq(tenants.status, 'active'));
    return rows.map((r) => r.id);
  }
}

/** Deterministic summary for development without an AI key. */
function simulatedSummary(month: string, s: ReportStats): ReportSummary {
  const diff = s.reviews - s.previous.reviews;
  const praised = s.topics.filter((t) => t.positive > t.negative).slice(0, 2);
  const complaints = s.topics.filter((t) => t.negative > 0).slice(0, 2);
  return {
    headline:
      s.previous.reviews > 0
        ? `${s.reviews} new reviews in ${monthLabel(month)}, ${diff >= 0 ? `${diff} more` : `${-diff} fewer`} than the month before.`
        : `${s.reviews} new reviews in ${monthLabel(month)}${s.average != null ? `, averaging ${s.average.toFixed(1)} stars` : ''}.`,
    wins: praised.map((t) => `Customers often praised ${t.topic} (${t.positive} reviews).`),
    fixes: complaints.map((t) => `${t.negative} reviews mentioned problems with ${t.topic}. Worth a look with the team.`),
    staffShoutout: s.staff[0] ? `${s.staff[0].name} was named in ${s.staff[0].mentions} review${s.staff[0].mentions === 1 ? '' : 's'}.` : null,
  };
}
