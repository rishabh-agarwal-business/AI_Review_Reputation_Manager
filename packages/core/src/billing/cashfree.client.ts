import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

/** Subscription states Cashfree reports (API version 2025-01-01). */
export type CashfreeSubscriptionStatus =
  | 'INITIALIZED'
  | 'BANK_APPROVAL_PENDING'
  | 'ACTIVE'
  | 'ON_HOLD'
  | 'PAUSED'
  | 'CUSTOMER_PAUSED'
  | 'CANCELLED'
  | 'CUSTOMER_CANCELLED'
  | 'COMPLETED'
  | 'EXPIRED'
  | 'LINK_EXPIRED'
  | 'CARD_EXPIRED';

export interface CashfreeSubscription {
  subscription_id: string;
  cf_subscription_id?: string;
  subscription_status: CashfreeSubscriptionStatus | string;
  subscription_session_id?: string;
  next_schedule_date?: string | null;
  subscription_tags?: Record<string, string> | null;
}

export interface CreateSubscriptionInput {
  subscriptionId: string;
  customer: { name: string; email: string; phone: string };
  plan: { name: string; amountRupees: number; interval: 'monthly' | 'yearly'; maxCycles: number };
  /** When the first charge happens, e.g. the end of the free trial. Omit to start right away. */
  firstChargeAt?: Date;
  returnUrl: string;
  tags: Record<string, string>;
}

const API_VERSION = '2025-01-01';

/** Minimal Cashfree Subscriptions REST client (client id and secret headers). */
@Injectable()
export class CashfreeClient {
  constructor(private readonly config: ConfigService) {}

  get configured() {
    return !!(this.config.get('CASHFREE_CLIENT_ID') && this.config.get('CASHFREE_CLIENT_SECRET'));
  }

  /** "sandbox" or "production", for the browser SDK. */
  get mode(): 'sandbox' | 'production' {
    return this.config.get('CASHFREE_ENV') === 'production' ? 'production' : 'sandbox';
  }

  get webhookSecret(): string | null {
    return this.config.get<string>('CASHFREE_WEBHOOK_SECRET') || this.config.get<string>('CASHFREE_CLIENT_SECRET') || null;
  }

  /**
   * A PERIODIC subscription with the plan sent inline, so no plans need creating in the dashboard.
   * Cashfree charges it on schedule once the customer approves the mandate in checkout.
   */
  createSubscription(input: CreateSubscriptionInput) {
    return this.call<CashfreeSubscription>('POST', '/subscriptions', {
      subscription_id: input.subscriptionId,
      customer_details: {
        customer_name: input.customer.name.slice(0, 100),
        customer_email: input.customer.email,
        customer_phone: input.customer.phone,
      },
      plan_details: {
        plan_name: input.plan.name.slice(0, 40),
        plan_type: 'PERIODIC',
        plan_currency: 'INR',
        plan_amount: input.plan.amountRupees,
        plan_max_amount: input.plan.amountRupees,
        plan_max_cycles: input.plan.maxCycles,
        plan_intervals: 1,
        plan_interval_type: input.plan.interval === 'yearly' ? 'YEAR' : 'MONTH',
      },
      // ₹1 is the smallest check UPI and cards allow; it is refunded.
      authorization_details: { authorization_amount: 1, authorization_amount_refund: true, payment_methods: ['upi', 'card', 'enach'] },
      subscription_meta: { return_url: input.returnUrl, notification_channel: ['EMAIL', 'SMS'] },
      subscription_first_charge_time: input.firstChargeAt?.toISOString(),
      subscription_tags: input.tags,
    });
  }

  fetchSubscription(subscriptionId: string) {
    return this.call<CashfreeSubscription>('GET', `/subscriptions/${encodeURIComponent(subscriptionId)}`);
  }

  /** Stops all future charges. Cashfree has no "at the end of the period"; we keep access until then ourselves. */
  cancelSubscription(subscriptionId: string) {
    return this.call<CashfreeSubscription>('POST', `/subscriptions/${encodeURIComponent(subscriptionId)}/manage`, {
      subscription_id: subscriptionId,
      action: 'CANCEL',
    });
  }

  private async call<T>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> {
    if (!this.configured) throw new ServiceUnavailableException('Payments are not set up yet');
    const base = this.mode === 'production' ? 'https://api.cashfree.com/pg' : 'https://sandbox.cashfree.com/pg';
    const res = await fetch(`${base}${path}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        'x-api-version': API_VERSION,
        'x-client-id': this.config.getOrThrow<string>('CASHFREE_CLIENT_ID'),
        'x-client-secret': this.config.getOrThrow<string>('CASHFREE_CLIENT_SECRET'),
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(20_000),
    });
    const data = (await res.json().catch(() => ({}))) as T & { message?: string };
    if (!res.ok) throw new Error(`Cashfree ${res.status}: ${data.message ?? 'request failed'}`);
    return data;
  }
}
