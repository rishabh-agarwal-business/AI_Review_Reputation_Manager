import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { and, desc, eq, sql } from 'drizzle-orm';
import { CryptoService } from '../crypto/crypto.service';
import { billingProfiles, Database, InjectDb, invoiceCounters, invoices, subscriptions, tenants } from '../database';
import { RazorpayClient, RazorpaySubscription } from './razorpay.client';
import { BILLING_OPTIONS, BillingOptions, financialYear, gstBreakup, PlanLimits, razorpayPlanEnv, withGst } from './plans';

type Tx = Parameters<Parameters<Database['transaction']>[0]>[0];
export type Subscription = typeof subscriptions.$inferSelect;

export interface Entitlements {
  plan: string;
  planName: string;
  status: Subscription['status'] | 'none';
  /** False when the trial ended or the subscription lapsed: paid features stop, public pages keep working. */
  active: boolean;
  trial: boolean;
  trialEndsAt: Date | null;
  currentPeriodEnd: Date | null;
  quantity: number;
  limits: PlanLimits;
}

const RAZORPAY_STATUS: Record<string, Subscription['status']> = {
  created: 'pending',
  authenticated: 'pending',
  active: 'active',
  pending: 'past_due',
  halted: 'halted',
  cancelled: 'cancelled',
  completed: 'expired',
  expired: 'expired',
  paused: 'halted',
};

/** Plans, trial, Razorpay subscriptions, entitlements and GST invoices. */
@Injectable()
export class BillingService {
  private readonly logger = new Logger(BillingService.name);

  constructor(
    @InjectDb() private readonly db: Database,
    @Inject(BILLING_OPTIONS) private readonly options: BillingOptions,
    private readonly razorpay: RazorpayClient,
    private readonly crypto: CryptoService,
    private readonly config: ConfigService,
  ) {}

  private get gstRate() {
    return this.config.get<number>('GST_RATE_PERCENT') ?? 18;
  }

  /** Called when a tenant is created. */
  async startTrial(tenantId: string, tx?: Tx) {
    await (tx ?? this.db)
      .insert(subscriptions)
      .values({
        tenantId,
        plan: this.options.trialPlan,
        status: 'trialing',
        trialEndsAt: new Date(Date.now() + this.options.trialDays * 86_400_000),
      })
      .onConflictDoNothing();
  }

  async subscription(tenantId: string) {
    const [s] = await this.db.select().from(subscriptions).where(eq(subscriptions.tenantId, tenantId)).limit(1);
    return s ?? null;
  }

  async entitlements(tenantId: string): Promise<Entitlements> {
    const s = await this.subscription(tenantId);
    const now = Date.now();
    if (!s) {
      return { plan: 'none', planName: 'No plan', status: 'none', active: false, trial: false, trialEndsAt: null, currentPeriodEnd: null, quantity: 0, limits: {} };
    }
    const inTrial = !!s.trialEndsAt && s.trialEndsAt.getTime() > now && ['trialing', 'pending'].includes(s.status);
    // A plan granted by platform staff has no Razorpay subscription and ends at current_period_end.
    const complimentaryExpired = !s.razorpaySubscriptionId && !!s.currentPeriodEnd && s.currentPeriodEnd.getTime() <= now;
    const paidUp =
      (s.status === 'active' && !complimentaryExpired) ||
      s.status === 'past_due' || // Razorpay is still retrying the card
      (s.status === 'cancelled' && !!s.currentPeriodEnd && s.currentPeriodEnd.getTime() > now);
    const usePlanLimits = paidUp || (s.status === 'pending' && !inTrial);
    const plan = this.options.plans[s.plan];
    return {
      plan: s.plan,
      planName: s.status === 'trialing' ? 'Free trial' : (plan?.name ?? s.plan),
      status: s.status,
      active: inTrial || paidUp,
      trial: inTrial && !paidUp,
      trialEndsAt: s.trialEndsAt,
      currentPeriodEnd: s.currentPeriodEnd,
      quantity: s.quantity,
      limits: usePlanLimits && plan ? plan.limits : this.options.trialLimits,
    };
  }

  /** Throws 402 when the tenant has no active trial or subscription. */
  async assertActive(tenantId: string) {
    const e = await this.entitlements(tenantId);
    if (!e.active) {
      throw new HttpException(
        { statusCode: 402, message: e.trial === false && e.status === 'trialing' ? 'Your free trial has ended. Choose a plan to continue.' : 'Your subscription is not active. Update billing to continue.', code: 'PAYMENT_REQUIRED' },
        HttpStatus.PAYMENT_REQUIRED,
      );
    }
    return e;
  }

  catalog() {
    return Object.entries(this.options.plans).map(([key, p]) => ({
      key,
      name: p.name,
      summary: p.summary,
      features: p.features,
      perUnit: !!p.perUnit,
      monthly: p.monthlyPaise,
      yearly: p.yearlyPaise,
      gstRate: this.gstRate,
      available: {
        monthly: !!this.config.get(razorpayPlanEnv(key, 'monthly')),
        yearly: !!this.config.get(razorpayPlanEnv(key, 'yearly')),
      },
    }));
  }

  async profile(tenantId: string) {
    const [p] = await this.db.select().from(billingProfiles).where(eq(billingProfiles.tenantId, tenantId)).limit(1);
    return p ?? null;
  }

  async saveProfile(tenantId: string, input: Omit<typeof billingProfiles.$inferInsert, 'tenantId'>) {
    if (input.gstin && input.gstin.slice(0, 2) !== input.stateCode) {
      throw new BadRequestException('The state does not match the first two digits of the GSTIN');
    }
    await this.db
      .insert(billingProfiles)
      .values({ tenantId, ...input })
      .onConflictDoUpdate({ target: billingProfiles.tenantId, set: input });
    return this.profile(tenantId);
  }

  /** Creates a Razorpay subscription; the browser completes it in Razorpay Checkout. */
  async subscribe(tenantId: string, input: { plan: string; interval: 'monthly' | 'yearly'; quantity: number }) {
    const def = this.options.plans[input.plan];
    if (!def) throw new BadRequestException('Unknown plan');
    const planId = this.config.get<string>(razorpayPlanEnv(input.plan, input.interval));
    if (!planId) throw new BadRequestException('This plan is not available for online payment yet');
    if (!(await this.profile(tenantId))) throw new BadRequestException('Add your billing details first');

    const current = await this.subscription(tenantId);
    if (current?.razorpaySubscriptionId && ['active', 'past_due'].includes(current.status)) {
      throw new ConflictException('You already have an active subscription. Cancel it first to change plans.');
    }
    const quantity = def.perUnit ? Math.max(1, input.quantity) : 1;
    const trialEnd = current?.trialEndsAt && current.trialEndsAt.getTime() > Date.now() + 60_000 ? current.trialEndsAt : null;

    const rp = await this.razorpay.createSubscription({
      plan_id: planId,
      total_count: input.interval === 'monthly' ? 120 : 10,
      quantity,
      // Card is authorised now; the first charge happens when the trial ends.
      start_at: trialEnd ? Math.floor(trialEnd.getTime() / 1000) : undefined,
      customer_notify: 1,
      notes: { tenantId },
    });

    const values = {
      plan: input.plan,
      interval: input.interval,
      quantity,
      status: 'pending' as const,
      razorpaySubscriptionId: rp.id,
      cancelAtPeriodEnd: false,
    };
    await this.db
      .insert(subscriptions)
      .values({ tenantId, ...values })
      .onConflictDoUpdate({ target: subscriptions.tenantId, set: values });
    return { subscriptionId: rp.id, keyId: this.razorpay.keyId, shortUrl: rp.short_url ?? null };
  }

  /** Verifies the Checkout handler's signature. Final status still comes from webhooks. */
  async verifyCheckout(tenantId: string, p: { paymentId: string; subscriptionId: string; signature: string }) {
    const s = await this.subscription(tenantId);
    if (!s || s.razorpaySubscriptionId !== p.subscriptionId) throw new BadRequestException('Subscription not found');
    const ok = this.crypto.verifyHmacSha256(`${p.paymentId}|${p.subscriptionId}`, this.config.getOrThrow('RAZORPAY_KEY_SECRET'), p.signature);
    if (!ok) throw new BadRequestException('Payment could not be verified');
    await this.syncFromRazorpay(await this.razorpay.fetchSubscription(p.subscriptionId));
    return this.entitlements(tenantId);
  }

  async cancel(tenantId: string) {
    const s = await this.subscription(tenantId);
    if (!s?.razorpaySubscriptionId || !['active', 'past_due', 'pending'].includes(s.status)) {
      throw new BadRequestException('There is no active subscription to cancel');
    }
    const atCycleEnd = s.status !== 'pending';
    await this.razorpay.cancelSubscription(s.razorpaySubscriptionId, atCycleEnd);
    await this.db
      .update(subscriptions)
      .set(atCycleEnd ? { cancelAtPeriodEnd: true } : { status: s.trialEndsAt && s.trialEndsAt > new Date() ? 'trialing' : 'cancelled', razorpaySubscriptionId: null })
      .where(eq(subscriptions.id, s.id));
    return this.entitlements(tenantId);
  }

  /** Applies a Razorpay subscription entity to our record. */
  async syncFromRazorpay(rp: RazorpaySubscription) {
    const status = RAZORPAY_STATUS[rp.status];
    if (!status) return;
    await this.db
      .update(subscriptions)
      .set({
        status,
        quantity: rp.quantity,
        currentPeriodStart: rp.current_start ? new Date(rp.current_start * 1000) : undefined,
        currentPeriodEnd: rp.current_end ? new Date(rp.current_end * 1000) : undefined,
      })
      .where(eq(subscriptions.razorpaySubscriptionId, rp.id));
  }

  /** Issues a GST invoice for a successful charge. Idempotent per payment id. */
  async recordCharge(rp: RazorpaySubscription, payment: { id: string; amount: number; created_at: number }) {
    const [sub] = await this.db.select().from(subscriptions).where(eq(subscriptions.razorpaySubscriptionId, rp.id)).limit(1);
    if (!sub) {
      this.logger.warn(`Charge for unknown subscription ${rp.id}`);
      return null;
    }
    const [existing] = await this.db.select().from(invoices).where(eq(invoices.razorpayPaymentId, payment.id)).limit(1);
    if (existing) return existing;

    const [tenant] = await this.db.select({ name: tenants.name }).from(tenants).where(eq(tenants.id, sub.tenantId)).limit(1);
    const buyer = await this.profile(sub.tenantId);
    const sellerState = this.config.get<string>('BILLING_STATE_CODE') ?? '05';
    const buyerState = buyer?.stateCode ?? sellerState;
    const tax = gstBreakup(payment.amount, this.gstRate, sellerState, buyerState);
    const plan = this.options.plans[sub.plan];
    const issuedAt = new Date(payment.created_at * 1000);
    const fy = financialYear(issuedAt);

    return this.db.transaction(async (tx) => {
      const [counter] = await tx
        .insert(invoiceCounters)
        .values({ financialYear: fy, last: 1 })
        .onConflictDoUpdate({ target: invoiceCounters.financialYear, set: { last: sql`${invoiceCounters.last} + 1` } })
        .returning();
      const number = `${this.config.get('INVOICE_PREFIX') ?? 'INV'}/${fy}/${String(counter!.last).padStart(4, '0')}`;
      const [inv] = await tx
        .insert(invoices)
        .values({
          tenantId: sub.tenantId,
          number,
          razorpayPaymentId: payment.id,
          description: `${plan?.name ?? sub.plan} plan (${sub.interval})${sub.quantity > 1 ? ` × ${sub.quantity}` : ''}`,
          periodStart: rp.current_start ? new Date(rp.current_start * 1000) : null,
          periodEnd: rp.current_end ? new Date(rp.current_end * 1000) : null,
          total: payment.amount,
          ...tax,
          gstRate: this.gstRate,
          placeOfSupply: buyerState,
          seller: {
            name: this.config.get('BILLING_LEGAL_NAME') ?? '',
            gstin: this.config.get('BILLING_GSTIN') ?? '',
            address: this.config.get('BILLING_ADDRESS') ?? '',
            stateCode: sellerState,
            email: this.config.get('BILLING_SUPPORT_EMAIL') ?? '',
          },
          buyer: {
            name: buyer?.legalName ?? tenant?.name ?? '',
            gstin: buyer?.gstin ?? null,
            address: buyer?.address ?? null,
            stateCode: buyerState,
            email: buyer?.email ?? null,
          },
          issuedAt,
        })
        .returning();
      return inv!;
    });
  }

  async listInvoices(tenantId: string, q: { page: number; pageSize: number } = { page: 1, pageSize: 10 }) {
    const where = eq(invoices.tenantId, tenantId);
    const [items, [count]] = await Promise.all([
      this.db
        .select({ id: invoices.id, number: invoices.number, total: invoices.total, description: invoices.description, issuedAt: invoices.issuedAt })
        .from(invoices)
        .where(where)
        .orderBy(desc(invoices.issuedAt), desc(invoices.id))
        .limit(q.pageSize)
        .offset((q.page - 1) * q.pageSize),
      this.db.select({ total: sql<number>`count(*)::int` }).from(invoices).where(where),
    ]);
    return { items, total: count?.total ?? 0, page: q.page, pageSize: q.pageSize };
  }

  async invoice(tenantId: string, id: string) {
    const [inv] = await this.db.select().from(invoices).where(and(eq(invoices.tenantId, tenantId), eq(invoices.id, id))).limit(1);
    if (!inv) throw new NotFoundException('Invoice not found');
    return inv;
  }

  /** Price incl. GST in paise, for display. */
  priceWithGst(paise: number) {
    return withGst(paise, this.gstRate);
  }
}
