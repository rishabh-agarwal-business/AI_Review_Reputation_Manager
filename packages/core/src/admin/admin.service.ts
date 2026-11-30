import { Injectable, NotFoundException } from '@nestjs/common';
import { and, count, desc, eq, ilike, or, sql } from 'drizzle-orm';
import { auditLogs, Database, InjectDb, memberships, subscriptions, tenants, users } from '../database';
import { BillingService } from '../billing/billing.service';

/** Platform-staff operations across all tenants. Every write is audit-logged. */
@Injectable()
export class AdminService {
  constructor(
    @InjectDb() private readonly db: Database,
    private readonly billing: BillingService,
  ) {}

  async listTenants(q: { search?: string; page: number; pageSize: number }) {
    const owner = sql<string | null>`(select u.email from ${memberships} m join ${users} u on u.id = m.user_id where m.tenant_id = ${tenants.id} and m.role = 'owner' order by m.created_at limit 1)`;
    const where = q.search
      ? or(ilike(tenants.name, `%${q.search}%`), ilike(tenants.slug, `%${q.search}%`), sql`${owner} ilike ${`%${q.search}%`}`)
      : undefined;
    const [items, [total]] = await Promise.all([
      this.db
        .select({
          id: tenants.id,
          name: tenants.name,
          status: tenants.status,
          createdAt: tenants.createdAt,
          ownerEmail: owner,
          plan: subscriptions.plan,
          subscriptionStatus: subscriptions.status,
          trialEndsAt: subscriptions.trialEndsAt,
          currentPeriodEnd: subscriptions.currentPeriodEnd,
          quantity: subscriptions.quantity,
        })
        .from(tenants)
        .leftJoin(subscriptions, eq(subscriptions.tenantId, tenants.id))
        .where(where)
        .orderBy(desc(tenants.createdAt))
        .limit(q.pageSize)
        .offset((q.page - 1) * q.pageSize),
      this.db.select({ n: count() }).from(tenants).where(where),
    ]);
    return { items, total: total?.n ?? 0, page: q.page, pageSize: q.pageSize };
  }

  async metrics(plans: Record<string, { monthlyPaise: number; yearlyPaise: number; perUnit?: boolean }>) {
    const rows = await this.db
      .select({ plan: subscriptions.plan, interval: subscriptions.interval, status: subscriptions.status, quantity: subscriptions.quantity, trialEndsAt: subscriptions.trialEndsAt })
      .from(subscriptions);
    const now = Date.now();
    let mrr = 0;
    let paying = 0;
    let trials = 0;
    for (const r of rows) {
      if (r.status === 'active' || r.status === 'past_due') {
        const p = plans[r.plan];
        if (!p) continue;
        paying++;
        const per = r.interval === 'yearly' ? p.yearlyPaise / 12 : p.monthlyPaise;
        mrr += per * (p.perUnit ? r.quantity : 1);
      } else if (['trialing', 'pending'].includes(r.status) && r.trialEndsAt && r.trialEndsAt.getTime() > now) {
        trials++;
      }
    }
    const [t] = await this.db.select({ n: count() }).from(tenants);
    return { tenants: t?.n ?? 0, paying, trials, mrrPaise: Math.round(mrr), pastDue: rows.filter((r) => r.status === 'past_due').length };
  }

  async setStatus(actorUserId: string, tenantId: string, status: 'active' | 'suspended', reason?: string) {
    const rows = await this.db.update(tenants).set({ status }).where(eq(tenants.id, tenantId)).returning({ id: tenants.id });
    if (!rows.length) throw new NotFoundException('Tenant not found');
    await this.audit(actorUserId, tenantId, status === 'suspended' ? 'tenant.suspend' : 'tenant.activate', { reason });
  }

  async extendTrial(actorUserId: string, tenantId: string, days: number) {
    const s = await this.billing.subscription(tenantId);
    if (!s) {
      await this.billing.startTrial(tenantId);
    }
    const base = Math.max(Date.now(), s?.trialEndsAt?.getTime() ?? 0);
    const trialEndsAt = new Date(base + days * 86_400_000);
    await this.db
      .update(subscriptions)
      .set({ trialEndsAt, ...(s && ['cancelled', 'expired', 'halted'].includes(s.status) && !s.razorpaySubscriptionId ? { status: 'trialing' } : {}) })
      .where(eq(subscriptions.tenantId, tenantId));
    await this.audit(actorUserId, tenantId, 'trial.extend', { days, trialEndsAt });
    return { trialEndsAt };
  }

  async auditLog(tenantId: string, q: { page: number; pageSize: number } = { page: 1, pageSize: 25 }) {
    const where = eq(auditLogs.tenantId, tenantId);
    const [items, [count]] = await Promise.all([
      this.db
        .select({ action: auditLogs.action, meta: auditLogs.meta, createdAt: auditLogs.createdAt, actor: users.email })
        .from(auditLogs)
        .leftJoin(users, eq(users.id, auditLogs.actorUserId))
        .where(where)
        .orderBy(desc(auditLogs.createdAt))
        .limit(q.pageSize)
        .offset((q.page - 1) * q.pageSize),
      this.db.select({ n: sql<number>`count(*)::int` }).from(auditLogs).where(where),
    ]);
    return { items, total: count?.n ?? 0, page: q.page, pageSize: q.pageSize };
  }

  async audit(actorUserId: string | null, tenantId: string | null, action: string, meta?: Record<string, unknown>) {
    await this.db.insert(auditLogs).values({ actorUserId, tenantId, action, meta });
  }
}
