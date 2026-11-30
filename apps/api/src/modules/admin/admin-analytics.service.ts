import { Inject, Injectable } from '@nestjs/common';
import { BILLING_OPTIONS, BillingOptions, Database, InjectDb, platformSettings } from '@platform/core';
import { eq, sql, SQL } from 'drizzle-orm';
import { aiCost, COSTS_KEY, CostSettings, DEFAULT_COSTS, paymentFee } from './costs';
import { isoRows } from './rows';

const TZ = 'Asia/Kolkata';
type Row = Record<string, unknown>;
const num = (v: unknown) => (v == null ? 0 : Number(v));

/** Rows of `alias` that do not belong to an internal test business. */
const real = (alias: string) => sql.raw(`${alias}.tenant_id not in (select id from tenants where is_test)`);
const istDay = (col: string) => sql.raw(`to_char(${col} at time zone '${TZ}', 'YYYY-MM-DD')`);

/** Platform-wide numbers for the admin console. Test businesses are always left out. */
@Injectable()
export class AdminAnalyticsService {
  constructor(
    @InjectDb() private readonly db: Database,
    @Inject(BILLING_OPTIONS) private readonly billing: BillingOptions,
  ) {}

  private async rows<T extends Row = Row>(q: SQL): Promise<T[]> {
    return isoRows((await this.db.execute<T>(q)).rows as T[]);
  }

  async costs(): Promise<CostSettings> {
    const [row] = await this.db.select().from(platformSettings).where(eq(platformSettings.key, COSTS_KEY)).limit(1);
    return { ...DEFAULT_COSTS, ...((row?.value as Partial<CostSettings>) ?? {}) };
  }

  async saveCosts(c: CostSettings) {
    await this.db
      .insert(platformSettings)
      .values({ key: COSTS_KEY, value: c as unknown as Record<string, unknown> })
      .onConflictDoUpdate({ target: platformSettings.key, set: { value: c as unknown as Record<string, unknown>, updatedAt: new Date() } });
    return c;
  }

  private window(days: number) {
    const to = new Date();
    const from = new Date(to.getTime() - days * 86_400_000);
    const prevFrom = new Date(from.getTime() - days * 86_400_000);
    return { to, from, prevFrom };
  }

  /** Every day in the range, oldest first, as YYYY-MM-DD in India time. */
  private days(days: number) {
    const out: string[] = [];
    for (let i = days - 1; i >= 0; i--) {
      out.push(new Date(Date.now() - i * 86_400_000).toLocaleDateString('en-CA', { timeZone: TZ }));
    }
    return out;
  }

  private async daily(q: SQL) {
    const r = await this.rows<{ day: string; value: number }>(q);
    return new Map(r.map((x) => [x.day, num(x.value)]));
  }

  /** Monthly recurring revenue (before GST) from paid Razorpay subscriptions, by plan. */
  private async mrr() {
    const subs = await this.rows<{ plan: string; interval: string; quantity: number }>(sql`
      select s.plan, s.interval, s.quantity from subscriptions s
      where s.status in ('active', 'past_due') and s.razorpay_subscription_id is not null and ${real('s')}`);
    const byPlan = new Map<string, { plan: string; name: string; subscribers: number; mrrPaise: number }>();
    let total = 0;
    for (const s of subs) {
      const p = this.billing.plans[s.plan];
      if (!p) continue;
      const per = (s.interval === 'yearly' ? p.yearlyPaise / 12 : p.monthlyPaise) * (p.perUnit ? num(s.quantity) : 1);
      total += per;
      const e = byPlan.get(s.plan) ?? { plan: s.plan, name: p.name, subscribers: 0, mrrPaise: 0 };
      e.subscribers++;
      e.mrrPaise += Math.round(per);
      byPlan.set(s.plan, e);
    }
    return { total: Math.round(total), byPlan: [...byPlan.values()] };
  }

  /** Revenue, costs and margin for one period. */
  private async money(from: Date, to: Date, days: number, c: CostSettings) {
    const [inv] = await this.rows(sql`
      select coalesce(sum(total), 0)::bigint as gross, coalesce(sum(taxable), 0)::bigint as net, count(*)::int as charges
      from invoices i where issued_at >= ${from} and issued_at < ${to} and ${real('i')}`);
    const msgs = await this.rows<{ channel: string; n: number }>(sql`
      select coalesce(channel, 'whatsapp') as channel, count(*)::int as n from outbound_messages m
      where created_at >= ${from} and created_at < ${to} and not simulated and status <> 'failed' and ${real('m')}
      group by 1`);
    const [ai] = await this.rows(sql`
      select count(*)::int as calls, coalesce(sum(input_tokens), 0)::bigint as input, coalesce(sum(output_tokens), 0)::bigint as output
      from ai_generations a where created_at >= ${from} and created_at < ${to} and not simulated
        and (a.tenant_id is null or ${real('a')})`);
    const gross = num(inv?.gross);
    const net = num(inv?.net);
    const wa = num(msgs.find((m) => m.channel === 'whatsapp')?.n);
    const sms = num(msgs.find((m) => m.channel === 'sms')?.n);
    const costs = {
      whatsappPaise: wa * c.whatsappPaise,
      smsPaise: sms * c.smsPaise,
      aiPaise: aiCost(num(ai?.input), num(ai?.output), c),
      paymentFeesPaise: paymentFee(gross, c),
      infraPaise: Math.round((c.infraMonthlyPaise * days) / 30),
    };
    const totalCost = Object.values(costs).reduce((a, b) => a + b, 0);
    return {
      grossPaise: gross,
      netPaise: net,
      gstPaise: gross - net,
      charges: num(inv?.charges),
      costs,
      costPaise: totalCost,
      marginPaise: net - totalCost,
      marginPct: net > 0 ? Math.round(((net - totalCost) / net) * 1000) / 10 : null,
      messages: { whatsapp: wa, sms },
      ai: { calls: num(ai?.calls), inputTokens: num(ai?.input), outputTokens: num(ai?.output) },
    };
  }

  private async activity(from: Date, to: Date) {
    const [r] = await this.rows(sql`
      select
        (select count(*) from tenants where not is_test and created_at >= ${from} and created_at < ${to})::int as new_businesses,
        (select count(*) from users where created_at >= ${from} and created_at < ${to})::int as new_users,
        (select count(*) from review_requests q where created_at >= ${from} and created_at < ${to} and ${real('q')})::int as requests,
        (select count(*) from reviews r where reviewed_at >= ${from} and reviewed_at < ${to} and ${real('r')})::int as reviews,
        (select count(*) from reviews r where replied_at >= ${from} and replied_at < ${to} and ${real('r')})::int as replies,
        (select count(*) from feedback f where created_at >= ${from} and created_at < ${to} and ${real('f')})::int as feedback,
        (select count(distinct visitor_id) from analytics_events where created_at >= ${from} and created_at < ${to})::int as visitors,
        (select count(*) from analytics_events where name = 'page_view' and created_at >= ${from} and created_at < ${to})::int as page_views`);
    return {
      newBusinesses: num(r?.new_businesses),
      newUsers: num(r?.new_users),
      requests: num(r?.requests),
      reviews: num(r?.reviews),
      replies: num(r?.replies),
      feedback: num(r?.feedback),
      visitors: num(r?.visitors),
      pageViews: num(r?.page_views),
    };
  }

  async overview(days: number) {
    const { to, from, prevFrom } = this.window(days);
    const c = await this.costs();
    const [money, prevMoney, act, prevAct, mrr] = await Promise.all([
      this.money(from, to, days, c),
      this.money(prevFrom, from, days, c),
      this.activity(from, to),
      this.activity(prevFrom, from),
      this.mrr(),
    ]);

    const [counts] = await this.rows(sql`
      select
        (select count(*) from tenants where not is_test)::int as businesses,
        (select count(*) from tenants where not is_test and status = 'suspended')::int as suspended,
        (select count(*) from subscriptions s where ${real('s')} and s.status in ('active','past_due') and s.razorpay_subscription_id is not null)::int as paying,
        (select count(*) from subscriptions s where ${real('s')} and s.status = 'past_due')::int as past_due,
        (select count(*) from subscriptions s where ${real('s')} and s.status in ('trialing','pending') and s.trial_ends_at > now())::int as trialing,
        (select count(*) from subscriptions s where ${real('s')} and s.status = 'active' and s.razorpay_subscription_id is null
            and (s.current_period_end is null or s.current_period_end > now()))::int as complimentary,
        (select count(*) from subscriptions s where ${real('s')} and (s.status in ('cancelled','expired','halted')
            or (s.status in ('trialing','pending') and s.trial_ends_at <= now())))::int as lapsed,
        (select count(*) from users)::int as users,
        (select count(*) from users where blocked_at is not null)::int as blocked,
        (select count(*) from users where last_login_at >= ${from})::int as active_users,
        (select count(*) from tenants t where not is_test and created_at >= ${from}
            and exists (select 1 from invoices i where i.tenant_id = t.id))::int as converted,
        (select count(*) from tenants t join businesses b on b.tenant_id = t.id
            where not t.is_test and t.created_at >= ${from} and b.onboarding_completed_at is not null)::int as onboarded,
        (select count(distinct visitor_id) from analytics_events where name = 'click' and label like '%trial%' and created_at >= ${from})::int as trial_clicks`);

    const [signups, businesses, revenue, requests, reviews, visitors] = await Promise.all([
      this.daily(sql`select ${istDay('created_at')} as day, count(*)::int as value from users where created_at >= ${from} group by 1`),
      this.daily(sql`select ${istDay('created_at')} as day, count(*)::int as value from tenants where not is_test and created_at >= ${from} group by 1`),
      this.daily(sql`select ${istDay('issued_at')} as day, sum(total)::bigint as value from invoices i where issued_at >= ${from} and ${real('i')} group by 1`),
      this.daily(sql`select ${istDay('created_at')} as day, count(*)::int as value from review_requests q where created_at >= ${from} and ${real('q')} group by 1`),
      this.daily(sql`select ${istDay('reviewed_at')} as day, count(*)::int as value from reviews r where reviewed_at >= ${from} and ${real('r')} group by 1`),
      this.daily(sql`select ${istDay('created_at')} as day, count(distinct visitor_id)::int as value from analytics_events where created_at >= ${from} group by 1`),
    ]);
    const series = this.days(days).map((day) => ({
      day,
      signups: signups.get(day) ?? 0,
      businesses: businesses.get(day) ?? 0,
      revenuePaise: revenue.get(day) ?? 0,
      requests: requests.get(day) ?? 0,
      reviews: reviews.get(day) ?? 0,
      visitors: visitors.get(day) ?? 0,
    }));

    const plans = await this.rows<{ bucket: string; n: number }>(sql`
      select case
          when s.tenant_id is null then 'No plan'
          when s.status in ('trialing','pending') and s.trial_ends_at > now() then 'Free trial'
          when s.status in ('active','past_due') and s.razorpay_subscription_id is null then 'Free plan (admin)'
          when s.status in ('active','past_due') then initcap(s.plan)
          else 'Lapsed' end as bucket,
        count(*)::int as n
      from tenants t left join subscriptions s on s.tenant_id = t.id
      where not t.is_test group by 1 order by 2 desc`);

    const top = await this.rows(sql`
      select t.id, t.name, count(q.id)::int as requests,
        (select count(*) from reviews r where r.tenant_id = t.id and r.reviewed_at >= ${from})::int as reviews
      from tenants t join review_requests q on q.tenant_id = t.id and q.created_at >= ${from}
      where not t.is_test group by t.id order by requests desc limit 8`);

    return {
      range: { days, from: from.toISOString(), to: to.toISOString() },
      kpis: {
        mrrPaise: mrr.total,
        arrPaise: mrr.total * 12,
        revenuePaise: money.grossPaise,
        netRevenuePaise: money.netPaise,
        gstPaise: money.gstPaise,
        costPaise: money.costPaise,
        marginPaise: money.marginPaise,
        marginPct: money.marginPct,
        businesses: num(counts?.businesses),
        suspended: num(counts?.suspended),
        paying: num(counts?.paying),
        pastDue: num(counts?.past_due),
        trialing: num(counts?.trialing),
        complimentary: num(counts?.complimentary),
        lapsed: num(counts?.lapsed),
        users: num(counts?.users),
        blocked: num(counts?.blocked),
        activeUsers: num(counts?.active_users),
        conversionPct: act.newBusinesses ? Math.round((num(counts?.converted) / act.newBusinesses) * 1000) / 10 : 0,
        ...act,
        messages: money.messages.whatsapp + money.messages.sms,
        aiCalls: money.ai.calls,
        previous: { revenuePaise: prevMoney.grossPaise, marginPaise: prevMoney.marginPaise, ...prevAct },
      },
      costs: money.costs,
      series,
      funnel: [
        { label: 'Visitors', value: act.visitors },
        { label: 'Clicked free trial', value: num(counts?.trial_clicks) },
        { label: 'Signed up', value: act.newUsers },
        { label: 'Finished setup', value: num(counts?.onboarded) },
        { label: 'Paid', value: num(counts?.converted) },
      ],
      plans: plans.map((p) => ({ label: p.bucket, value: num(p.n) })),
      topBusinesses: top.map((t) => ({ id: String(t.id), name: String(t.name), requests: num(t.requests), reviews: num(t.reviews) })),
    };
  }

  async traffic(days: number) {
    const { from } = this.window(days);
    const [pages, referrers, campaigns, devices, countries, clicks, hours, views, visitors] = await Promise.all([
      this.rows(sql`select path, count(*)::int as views, count(distinct visitor_id)::int as visitors from analytics_events
        where name = 'page_view' and created_at >= ${from} group by path order by views desc limit 15`),
      this.rows(sql`select coalesce(utm_source, nullif(referrer, ''), 'Direct') as source, count(distinct visitor_id)::int as visitors from analytics_events
        where created_at >= ${from} group by 1 order by 2 desc limit 12`),
      this.rows(sql`select utm_campaign as campaign, coalesce(utm_source, '') as source, count(distinct visitor_id)::int as visitors,
          count(*) filter (where name = 'signup')::int as signups
        from analytics_events where utm_campaign is not null and created_at >= ${from} group by 1, 2 order by 3 desc limit 12`),
      this.rows(sql`select device, count(distinct visitor_id)::int as visitors from analytics_events where created_at >= ${from} group by 1 order by 2 desc`),
      this.rows(sql`select coalesce(country, 'Unknown') as country, count(distinct visitor_id)::int as visitors from analytics_events
        where created_at >= ${from} group by 1 order by 2 desc limit 10`),
      this.rows(sql`select label, min(path) as path, count(*)::int as clicks, count(distinct visitor_id)::int as visitors from analytics_events
        where name = 'click' and created_at >= ${from} group by 1 order by 3 desc limit 20`),
      this.rows(sql`select extract(hour from created_at at time zone ${TZ})::int as hour, count(*)::int as views from analytics_events
        where name = 'page_view' and created_at >= ${from} group by 1`),
      this.daily(sql`select ${istDay('created_at')} as day, count(*)::int as value from analytics_events where name = 'page_view' and created_at >= ${from} group by 1`),
      this.daily(sql`select ${istDay('created_at')} as day, count(distinct visitor_id)::int as value from analytics_events where created_at >= ${from} group by 1`),
    ]);
    const byHour = new Map(hours.map((h) => [num(h.hour), num(h.views)]));
    return {
      series: this.days(days).map((day) => ({ day, pageViews: views.get(day) ?? 0, visitors: visitors.get(day) ?? 0 })),
      topPages: pages.map((r) => ({ path: String(r.path), views: num(r.views), visitors: num(r.visitors) })),
      referrers: referrers.map((r) => ({ source: String(r.source), visitors: num(r.visitors) })),
      campaigns: campaigns.map((r) => ({ campaign: String(r.campaign), source: String(r.source), visitors: num(r.visitors), signups: num(r.signups) })),
      devices: devices.map((r) => ({ device: String(r.device), visitors: num(r.visitors) })),
      countries: countries.map((r) => ({ country: String(r.country), visitors: num(r.visitors) })),
      clicks: clicks.map((r) => ({ label: String(r.label ?? ''), path: String(r.path), clicks: num(r.clicks), visitors: num(r.visitors) })),
      hours: Array.from({ length: 24 }, (_, hour) => ({ hour, views: byHour.get(hour) ?? 0 })),
    };
  }

  /** What the platform spent sending messages and calling the AI, overall and per business. */
  async usage(days: number) {
    const { from, to } = this.window(days);
    const c = await this.costs();
    const money = await this.money(from, to, days, c);
    const [byTemplate, byFeature, perBusiness, sources, failures, syncErrors] = await Promise.all([
      this.rows(sql`select template, coalesce(channel, 'whatsapp') as channel,
          count(*)::int as total,
          count(*) filter (where status in ('delivered','read'))::int as delivered,
          count(*) filter (where status = 'read')::int as read,
          count(*) filter (where status = 'failed')::int as failed,
          count(*) filter (where simulated)::int as simulated
        from outbound_messages m where created_at >= ${from} and ${real('m')} group by 1, 2 order by 3 desc`),
      this.rows(sql`select feature, count(*)::int as calls, count(*) filter (where status <> 'ok')::int as errors,
          coalesce(sum(input_tokens) filter (where not simulated), 0)::bigint as input,
          coalesce(sum(output_tokens) filter (where not simulated), 0)::bigint as output,
          coalesce(avg(latency_ms), 0)::int as latency, count(*) filter (where simulated)::int as simulated
        from ai_generations a where created_at >= ${from} and (a.tenant_id is null or ${real('a')}) group by 1 order by 2 desc`),
      this.rows(sql`select t.id, t.name,
          (select count(*) from outbound_messages m where m.tenant_id = t.id and m.created_at >= ${from} and not m.simulated and m.status <> 'failed' and coalesce(m.channel,'whatsapp') = 'whatsapp')::int as whatsapp,
          (select count(*) from outbound_messages m where m.tenant_id = t.id and m.created_at >= ${from} and not m.simulated and m.status <> 'failed' and m.channel = 'sms')::int as sms,
          (select coalesce(sum(input_tokens),0) from ai_generations a where a.tenant_id = t.id and a.created_at >= ${from} and not a.simulated)::bigint as input,
          (select coalesce(sum(output_tokens),0) from ai_generations a where a.tenant_id = t.id and a.created_at >= ${from} and not a.simulated)::bigint as output,
          (select coalesce(sum(taxable),0) from invoices i where i.tenant_id = t.id and i.issued_at >= ${from})::bigint as revenue
        from tenants t where not t.is_test`),
      this.rows(sql`select source, count(*)::int as visits, count(*) filter (where outcome = 'google')::int as to_google,
          count(*) filter (where outcome = 'feedback')::int as to_feedback
        from funnel_visits v where created_at >= ${from} and ${real('v')} group by 1 order by 2 desc`),
      this.rows(sql`select m.id, t.name as business, m.template, m.channel, m.error, m.created_at from outbound_messages m
        join tenants t on t.id = m.tenant_id where m.status = 'failed' and m.created_at >= ${from} and not t.is_test
        order by m.created_at desc limit 15`),
      this.rows(sql`select l.id, l.name, t.name as business, l.sync_error, l.reviews_synced_at from locations l
        join tenants t on t.id = l.tenant_id where l.sync_error is not null and not t.is_test order by l.updated_at desc limit 15`),
    ]);
    const businesses = perBusiness
      .map((b) => {
        const cost = num(b.whatsapp) * c.whatsappPaise + num(b.sms) * c.smsPaise + aiCost(num(b.input), num(b.output), c);
        return {
          id: String(b.id),
          name: String(b.name),
          whatsapp: num(b.whatsapp),
          sms: num(b.sms),
          aiTokens: num(b.input) + num(b.output),
          costPaise: cost,
          revenuePaise: num(b.revenue),
          marginPaise: num(b.revenue) - cost,
        };
      })
      .filter((b) => b.costPaise > 0 || b.revenuePaise > 0)
      .sort((a, b) => b.costPaise - a.costPaise)
      .slice(0, 25);
    return {
      costSettings: c,
      totals: money,
      messages: byTemplate.map((r) => ({
        template: String(r.template),
        channel: String(r.channel),
        total: num(r.total),
        delivered: num(r.delivered),
        read: num(r.read),
        failed: num(r.failed),
        simulated: num(r.simulated),
      })),
      ai: byFeature.map((r) => ({
        feature: String(r.feature),
        calls: num(r.calls),
        errors: num(r.errors),
        inputTokens: num(r.input),
        outputTokens: num(r.output),
        avgLatencyMs: num(r.latency),
        simulated: num(r.simulated),
        costPaise: aiCost(num(r.input), num(r.output), c),
      })),
      businesses,
      reviewPage: sources.map((r) => ({ source: String(r.source), visits: num(r.visits), toGoogle: num(r.to_google), toFeedback: num(r.to_feedback) })),
      failures: failures.map((r) => ({ id: String(r.id), business: String(r.business), template: String(r.template), channel: r.channel as string | null, error: r.error as string | null, createdAt: r.created_at })),
      syncErrors: syncErrors.map((r) => ({ id: String(r.id), name: String(r.name), business: String(r.business), error: String(r.sync_error), syncedAt: r.reviews_synced_at })),
    };
  }

  async revenue(days: number, q: { page: number; pageSize: number }) {
    const { from } = this.window(days);
    const mrr = await this.mrr();
    const [items, [total], [sum]] = await Promise.all([
      this.rows(sql`select i.id, i.number, i.description, i.total, i.taxable, (i.cgst + i.sgst + i.igst) as gst, i.issued_at,
          i.razorpay_payment_id, t.id as tenant_id, t.name as business
        from invoices i join tenants t on t.id = i.tenant_id where not t.is_test
        order by i.issued_at desc limit ${q.pageSize} offset ${(q.page - 1) * q.pageSize}`),
      this.rows(sql`select count(*)::int as n from invoices i where ${real('i')}`),
      this.rows(sql`select coalesce(sum(total),0)::bigint as gross, coalesce(sum(taxable),0)::bigint as net, count(*)::int as n,
          count(distinct tenant_id)::int as customers
        from invoices i where issued_at >= ${from} and ${real('i')}`),
    ]);
    return {
      mrrPaise: mrr.total,
      byPlan: mrr.byPlan,
      period: { grossPaise: num(sum?.gross), netPaise: num(sum?.net), charges: num(sum?.n), customers: num(sum?.customers) },
      invoices: {
        items: items.map((r) => ({
          id: String(r.id),
          number: String(r.number),
          description: String(r.description),
          totalPaise: num(r.total),
          taxablePaise: num(r.taxable),
          gstPaise: num(r.gst),
          issuedAt: r.issued_at,
          paymentId: String(r.razorpay_payment_id),
          tenantId: String(r.tenant_id),
          business: String(r.business),
        })),
        total: num(total?.n),
        page: q.page,
        pageSize: q.pageSize,
      },
    };
  }
}
