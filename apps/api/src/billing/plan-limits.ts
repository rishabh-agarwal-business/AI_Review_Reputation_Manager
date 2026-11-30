import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { BillingService, Database, Entitlements, InjectDb } from '@platform/core';
import { and, count, eq, gte } from 'drizzle-orm';
import { locations, reviewRequests } from '../db';

export class PlanLimitError extends HttpException {
  constructor(message: string) {
    super({ statusCode: 402, message, code: 'PLAN_LIMIT' }, HttpStatus.PAYMENT_REQUIRED);
  }
}

/** Product-specific plan limits on top of core entitlements. */
@Injectable()
export class PlanLimits {
  constructor(
    @InjectDb() private readonly db: Database,
    private readonly billing: BillingService,
  ) {}

  private scaled(e: Entitlements, key: string): number {
    const v = Number(e.limits[key] ?? 0);
    return e.plan === 'multi' && !e.trial ? v * Math.max(1, e.quantity) : v;
  }

  async usage(tenantId: string) {
    const e = await this.billing.entitlements(tenantId);
    const monthStart = startOfMonthIST();
    const [[req], [loc]] = await Promise.all([
      this.db
        .select({ n: count() })
        .from(reviewRequests)
        .where(and(eq(reviewRequests.tenantId, tenantId), gte(reviewRequests.createdAt, monthStart))),
      this.db.select({ n: count() }).from(locations).where(eq(locations.tenantId, tenantId)),
    ]);
    return {
      entitlements: e,
      requests: { used: req?.n ?? 0, limit: this.scaled(e, 'requestsPerMonth') },
      locations: { used: loc?.n ?? 0, limit: this.scaled(e, 'locations') },
    };
  }

  async assertCanSendRequest(tenantId: string) {
    await this.billing.assertActive(tenantId);
    const u = await this.usage(tenantId);
    if (u.requests.used >= u.requests.limit) {
      throw new PlanLimitError(`You’ve used all ${u.requests.limit} review requests for this month. Upgrade to send more.`);
    }
  }

  async assertCanAddLocation(tenantId: string) {
    const u = await this.usage(tenantId);
    if (u.locations.used >= u.locations.limit) {
      throw new PlanLimitError(
        u.entitlements.trial
          ? `The free trial includes up to ${u.locations.limit} locations.`
          : u.entitlements.plan === 'multi'
          ? `Your plan covers ${u.locations.limit} location(s). Increase the number of locations in Billing.`
          : 'Your plan includes one location. Switch to Multi-branch to add more.',
      );
    }
  }

  async assertFeature(tenantId: string, feature: 'autoReplies' | 'monthlyReport' | 'branchComparison', label: string) {
    const e = await this.billing.assertActive(tenantId);
    if (!e.limits[feature]) throw new PlanLimitError(`${label} is available on the Growth plan and above.`);
  }

  async hasFeature(tenantId: string, feature: string) {
    const e = await this.billing.entitlements(tenantId);
    return e.active && !!e.limits[feature];
  }
}

/** Calendar month in India time, since that's how customers think about "this month". */
export function startOfMonthIST(now = new Date()) {
  const ist = new Date(now.getTime() + 330 * 60_000);
  return new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), 1) - 330 * 60_000);
}
