import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export interface RazorpaySubscription {
  id: string;
  plan_id: string;
  status: string;
  quantity: number;
  current_start: number | null;
  current_end: number | null;
  short_url?: string;
  notes?: Record<string, string>;
}

/** Minimal Razorpay REST client (Basic auth with key id/secret). */
@Injectable()
export class RazorpayClient {
  constructor(private readonly config: ConfigService) {}

  get configured() {
    return !!(this.config.get('RAZORPAY_KEY_ID') && this.config.get('RAZORPAY_KEY_SECRET'));
  }

  get keyId(): string | null {
    return this.config.get<string>('RAZORPAY_KEY_ID') ?? null;
  }

  createSubscription(body: {
    plan_id: string;
    total_count: number;
    quantity: number;
    start_at?: number;
    customer_notify: 0 | 1;
    notes: Record<string, string>;
  }) {
    return this.call<RazorpaySubscription>('POST', '/subscriptions', body);
  }

  cancelSubscription(id: string, atCycleEnd: boolean) {
    return this.call<RazorpaySubscription>('POST', `/subscriptions/${id}/cancel`, { cancel_at_cycle_end: atCycleEnd ? 1 : 0 });
  }

  fetchSubscription(id: string) {
    return this.call<RazorpaySubscription>('GET', `/subscriptions/${id}`);
  }

  createPlan(body: { period: 'monthly' | 'yearly'; interval: number; item: { name: string; amount: number; currency: 'INR'; description?: string } }) {
    return this.call<{ id: string }>('POST', '/plans', body);
  }

  private async call<T>(method: string, path: string, body?: unknown): Promise<T> {
    if (!this.configured) throw new ServiceUnavailableException('Payments are not set up yet');
    const auth = Buffer.from(`${this.config.get('RAZORPAY_KEY_ID')}:${this.config.get('RAZORPAY_KEY_SECRET')}`).toString('base64');
    const res = await fetch(`https://api.razorpay.com/v1${path}`, {
      method,
      headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(20_000),
    });
    const data = (await res.json().catch(() => ({}))) as T & { error?: { description?: string } };
    if (!res.ok) throw new Error(`Razorpay ${res.status}: ${data.error?.description ?? 'request failed'}`);
    return data;
  }
}
