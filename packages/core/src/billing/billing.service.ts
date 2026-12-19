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
import { randomBytes } from 'node:crypto';
import { CashfreeClient, CashfreeSubscription } from './cashfree.client';
import { BILLING_OPTIONS, BillingOptions, financialYear, gstBreakup, PlanLimits, withGst } from './plans';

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
  /** Add-ons the business can use right now. */
  addons: string[];
}

/** Cashfree subscription states mapped to ours. LINK_EXPIRED is handled separately (checkout abandoned). */
const CASHFREE_STATUS: Record<string, Subscription['status']> = {
  INITIALIZED: 'pending',
  BANK_APPROVAL_PENDING: 'pending',
  ACTIVE: 'active',
  ON_HOLD: 'past_due', // a charge failed; Cashfree retries
  CARD_EXPIRED: 'past_due',
  PAUSED: 'halted',
  CUSTOMER_PAUSED: 'halted',
  CANCELLED: 'cancelled',
  CUSTOMER_CANCELLED: 'cancelled',
  COMPLETED: 'expired',
  EXPIRED: 'expired',
};

/** A Cashfree charge, as its webhooks describe it. Amounts are in rupees. */
export interface CashfreeCharge {
  subscriptionId: string;
  paymentId: string;
  amountRupees: number;
  paidAt: Date;
}

/** Plans, trial, Cashfree subscriptions, entitlements and GST invoices. */
@Injectable()
export class BillingService {
  private readonly logger = new Logger(BillingService.name);

  constructor(
    @InjectDb() private readonly db: Database,
    @Inject(BILLING_OPTIONS) private readonly options: BillingOptions,
    private readonly cashfree: CashfreeClient,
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
      return { plan: 'none', planName: 'No plan', status: 'none', active: false, trial: false, trialEndsAt: null, currentPeriodEnd: null, quantity: 0, limits: {}, addons: [] };
    }
    const inTrial = !!s.trialEndsAt && s.trialEndsAt.getTime() > now && ['trialing', 'pending'].includes(s.status);
    // A plan granted by platform staff has no gateway subscription and ends at current_period_end.
    const complimentaryExpired = !s.gatewaySubscriptionId && !!s.currentPeriodEnd && s.currentPeriodEnd.getTime() <= now;
    const paidUp =
      (s.status === 'active' && !complimentaryExpired) ||
      s.status === 'past_due' || // Cashfree is still retrying the charge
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
      addons: this.activeAddons(s, inTrial && !paidUp, inTrial || paidUp),
    };
  }

  private activeAddons(s: Subscription, trial: boolean, active: boolean): string[] {
    const known = Object.keys(this.options.addons ?? {});
    if (!active) return [];
    if (trial && this.options.trialIncludesAddons) return known;
    return (s.addons ?? []).filter((a) => known.includes(a));
  }

  /** Throws 402 unless the add-on is part of the subscription (or the trial). */
  async assertAddon(tenantId: string, addon: string) {
    const e = await this.entitlements(tenantId);
    if (!e.addons.includes(addon)) {
      const name = this.options.addons?.[addon]?.name ?? addon;
      throw new HttpException(
        { statusCode: 402, message: `${name} is a paid add-on. Add it in Billing to use it.`, code: 'ADDON_REQUIRED', addon },
        HttpStatus.PAYMENT_REQUIRED,
      );
    }
    return e;
  }

  async hasAddon(tenantId: string, addon: string) {
    return (await this.entitlements(tenantId)).addons.includes(addon);
  }

  addonCatalog() {
    return Object.entries(this.options.addons ?? {}).map(([key, a]) => ({
      key,
      name: a.name,
      summary: a.summary,
      features: a.features,
      monthly: a.monthlyPaise,
      yearly: a.yearlyPaise,
      gstRate: this.gstRate,
    }));
  }

  /** "Growth plan (monthly) + WhatsApp sales agent" — for the gateway and invoices. */
  private describe(planName: string, interval: string, quantity: number, addons: string[]) {
    const extras = addons.map((a) => this.options.addons?.[a]?.name ?? a);
    return `${planName} plan (${interval})${quantity > 1 ? ` × ${quantity}` : ''}${extras.length ? ` + ${extras.join(', ')}` : ''}`;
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
      // Plans are sent to Cashfree inline, so every plan can be bought once Cashfree is set up.
      available: { monthly: this.cashfree.configured, yearly: this.cashfree.configured },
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

  /**
   * Creates a Cashfree subscription; the browser opens Cashfree's checkout with the session id to
   * approve the UPI AutoPay, card or bank mandate. During the trial the first charge waits until it ends.
   */
  async subscribe(tenantId: string, input: { plan: string; interval: 'monthly' | 'yearly'; quantity: number; phone: string; addons?: string[] }) {
    const def = this.options.plans[input.plan];
    if (!def) throw new BadRequestException('Unknown plan');
    if (!this.cashfree.configured) throw new BadRequestException('Online payment isn’t switched on yet');
    const profile = await this.profile(tenantId);
    if (!profile) throw new BadRequestException('Add your billing details first');

    const current = await this.subscription(tenantId);
    if (current?.gatewaySubscriptionId && ['active', 'past_due'].includes(current.status)) {
      throw new ConflictException('You already have an active subscription. Cancel it first to change plans.');
    }
    const quantity = def.perUnit ? Math.max(1, input.quantity) : 1;
    const addons = [...new Set(input.addons ?? [])];
    for (const a of addons) if (!this.options.addons?.[a]) throw new BadRequestException(`Unknown add-on "${a}"`);
    const addonPaise = addons.reduce((sum, a) => {
      const def2 = this.options.addons![a]!;
      return sum + (input.interval === 'yearly' ? def2.yearlyPaise : def2.monthlyPaise);
    }, 0);
    const basePaise = (input.interval === 'yearly' ? def.yearlyPaise : def.monthlyPaise) * quantity + addonPaise;
    const totalPaise = withGst(basePaise, this.gstRate);
    const trialEnd = current?.trialEndsAt && current.trialEndsAt.getTime() > Date.now() + 86_400_000 ? current.trialEndsAt : undefined;
    const subscriptionId = `rb_${tenantId.slice(0, 8)}_${Date.now().toString(36)}_${randomBytes(3).toString('hex')}`;

    const cf = await this.cashfree.createSubscription({
      subscriptionId,
      customer: { name: profile.legalName, email: profile.email, phone: input.phone },
      plan: {
        name: `${def.name} ${input.interval}${quantity > 1 ? ` x${quantity}` : ''}${addons.length ? ` +${addons.length} add-on${addons.length > 1 ? 's' : ''}` : ''}`,
        amountRupees: totalPaise / 100,
        interval: input.interval,
        maxCycles: input.interval === 'monthly' ? 120 : 10,
      },
      firstChargeAt: trialEnd,
      returnUrl: `${this.config.get('WEB_URL')}/dashboard/billing?checkout=done`,
      tags: { tenantId, plan: input.plan, interval: input.interval, quantity: String(quantity), addons: addons.join(',') },
    });
    if (!cf.subscription_session_id) throw new BadRequestException('Cashfree didn’t start the checkout. Try again.');

    const values = {
      plan: input.plan,
      interval: input.interval,
      quantity,
      addons,
      status: 'pending' as const,
      gatewaySubscriptionId: cf.subscription_id,
      cancelAtPeriodEnd: false,
    };
    await this.db
      .insert(subscriptions)
      .values({ tenantId, ...values })
      .onConflictDoUpdate({ target: subscriptions.tenantId, set: values });
    return { subscriptionId: cf.subscription_id, sessionId: cf.subscription_session_id, mode: this.cashfree.mode };
  }

  /** After checkout: asks Cashfree for the subscription's state. Webhooks keep it up to date after that. */
  async refresh(tenantId: string) {
    const s = await this.subscription(tenantId);
    if (s?.gatewaySubscriptionId && this.cashfree.configured) {
      try {
        await this.syncFromCashfree(await this.cashfree.fetchSubscription(s.gatewaySubscriptionId));
      } catch (err) {
        this.logger.warn(`Couldn't refresh ${s.gatewaySubscriptionId}: ${(err as Error).message}`);
      }
    }
    return this.entitlements(tenantId);
  }

  /**
   * Cancels: future charges stop at Cashfree straight away, and the business keeps its plan until the
   * end of the period it paid for. A subscription not yet approved is simply dropped.
   */
  async cancel(tenantId: string) {
    const s = await this.subscription(tenantId);
    if (!s?.gatewaySubscriptionId || !['active', 'past_due', 'pending'].includes(s.status)) {
      throw new BadRequestException('There is no active subscription to cancel');
    }
    await this.cashfree.cancelSubscription(s.gatewaySubscriptionId).catch((err: Error) => {
      // Already cancelled or never approved at Cashfree: nothing more to stop there.
      this.logger.warn(`Cashfree cancel for ${s.gatewaySubscriptionId}: ${err.message}`);
    });
    // Paid for a period that hasn't ended: keep the plan until then. Otherwise back to the trial, if any.
    const paidUntilLater = !!s.currentPeriodEnd && s.currentPeriodEnd > new Date() && s.status !== 'pending';
    await this.db
      .update(subscriptions)
      .set(
        paidUntilLater
          ? { cancelAtPeriodEnd: true, status: 'cancelled' }
          : { status: s.trialEndsAt && s.trialEndsAt > new Date() ? 'trialing' : 'cancelled', gatewaySubscriptionId: null, cancelAtPeriodEnd: false },
      )
      .where(eq(subscriptions.id, s.id));
    return this.entitlements(tenantId);
  }

  /** A charge failed: the plan stays on while Cashfree retries, and the billing page asks to check the mandate. */
  async markPaymentFailed(gatewaySubscriptionId: string) {
    await this.db
      .update(subscriptions)
      .set({ status: 'past_due' })
      .where(and(eq(subscriptions.gatewaySubscriptionId, gatewaySubscriptionId), eq(subscriptions.status, 'active')));
  }

  /** Re-reads one subscription from Cashfree, for webhooks that don't carry its status. */
  async refreshByGatewayId(gatewaySubscriptionId: string) {
    try {
      await this.syncFromCashfree(await this.cashfree.fetchSubscription(gatewaySubscriptionId));
    } catch (err) {
      this.logger.warn(`Couldn't fetch ${gatewaySubscriptionId} from Cashfree: ${(err as Error).message}`);
    }
  }

  /** Applies a Cashfree subscription state to our record. */
  async syncFromCashfree(cf: Pick<CashfreeSubscription, 'subscription_id' | 'subscription_status' | 'next_schedule_date'>) {
    const [s] = await this.db.select().from(subscriptions).where(eq(subscriptions.gatewaySubscriptionId, cf.subscription_id)).limit(1);
    if (!s) return;
    if (cf.subscription_status === 'LINK_EXPIRED') {
      // Checkout was never finished: back to the trial if it is still running.
      if (s.status === 'pending') {
        await this.db
          .update(subscriptions)
          .set({ status: s.trialEndsAt && s.trialEndsAt > new Date() ? 'trialing' : 'cancelled', gatewaySubscriptionId: null })
          .where(eq(subscriptions.id, s.id));
      }
      return;
    }
    const status = CASHFREE_STATUS[cf.subscription_status];
    if (!status) return;
    const next = cf.next_schedule_date ? new Date(cf.next_schedule_date) : null;
    await this.db
      .update(subscriptions)
      .set({
        status,
        // The next charge date is when the current paid period ends.
        ...(status === 'active' && next && !Number.isNaN(next.getTime()) && next > new Date() ? { currentPeriodEnd: next } : {}),
      })
      .where(eq(subscriptions.id, s.id));
  }

  /** Issues a GST invoice for a successful charge and moves the paid period on. Idempotent per payment id. */
  async recordCharge(charge: CashfreeCharge) {
    const [sub] = await this.db.select().from(subscriptions).where(eq(subscriptions.gatewaySubscriptionId, charge.subscriptionId)).limit(1);
    if (!sub) {
      this.logger.warn(`Charge for unknown subscription ${charge.subscriptionId}`);
      return null;
    }
    const [existing] = await this.db.select().from(invoices).where(eq(invoices.gatewayPaymentId, charge.paymentId)).limit(1);
    if (existing) return existing;

    const amount = Math.round(charge.amountRupees * 100);
    const periodStart = charge.paidAt;
    const periodEnd = new Date(periodStart);
    if (sub.interval === 'yearly') periodEnd.setFullYear(periodEnd.getFullYear() + 1);
    else periodEnd.setMonth(periodEnd.getMonth() + 1);
    await this.db
      .update(subscriptions)
      .set({ status: sub.cancelAtPeriodEnd ? sub.status : 'active', currentPeriodStart: periodStart, currentPeriodEnd: periodEnd })
      .where(eq(subscriptions.id, sub.id));

    const [tenant] = await this.db.select({ name: tenants.name }).from(tenants).where(eq(tenants.id, sub.tenantId)).limit(1);
    const buyer = await this.profile(sub.tenantId);
    const sellerState = this.config.get<string>('BILLING_STATE_CODE') ?? '05';
    const buyerState = buyer?.stateCode ?? sellerState;
    const tax = gstBreakup(amount, this.gstRate, sellerState, buyerState);
    const plan = this.options.plans[sub.plan];
    const issuedAt = charge.paidAt;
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
          gatewayPaymentId: charge.paymentId,
          description: this.describe(plan?.name ?? sub.plan, sub.interval, sub.quantity, sub.addons ?? []),
          periodStart,
          periodEnd,
          total: amount,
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
