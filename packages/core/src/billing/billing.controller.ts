import { Body, Controller, Get, HttpCode, Logger, Param, ParseUUIDPipe, Post, Put, Query, Req } from '@nestjs/common';
import type { RawBodyRequest } from '@nestjs/common';
import { ForbiddenException } from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import type { Request } from 'express';
import { z } from 'zod';
import { CurrentTenant, Public, RequireTenant, Roles, TenantRequestContext } from '../common/decorators';
import { ZodPipe } from '../common/zod.pipe';
import { CryptoService } from '../crypto/crypto.service';
import { billingEvents, Database, InjectDb } from '../database';
import { BillingService } from './billing.service';
import { CashfreeClient } from './cashfree.client';

const profileSchema = z.object({
  legalName: z.string().trim().min(2).max(160),
  gstin: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/, 'Invalid GSTIN')
    .optional()
    .or(z.literal('').transform(() => undefined)),
  stateCode: z.string().regex(/^\d{2}$/, 'Choose a state'),
  address: z.string().trim().min(5).max(400),
  email: z.string().trim().email(),
});
const subscribeSchema = z.object({
  plan: z.string().min(1),
  interval: z.enum(['monthly', 'yearly']),
  quantity: z.coerce.number().int().min(1).max(100).default(1),
  addons: z.array(z.string().min(1).max(40)).max(10).default([]),
  /** Cashfree needs a mobile number for the mandate. */
  phone: z
    .string()
    .trim()
    .transform((v) => v.replace(/[\s-]/g, '').replace(/^(\+?91|0)(?=\d{10}$)/, ''))
    .pipe(z.string().regex(/^[6-9]\d{9}$/, 'Enter a 10-digit Indian mobile number')),
});
const invoiceListQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(10),
});

@Controller('billing')
export class BillingController {
  constructor(
    private readonly billing: BillingService,
    private readonly cashfree: CashfreeClient,
  ) {}

  @RequireTenant()
  @Get()
  async overview(@CurrentTenant() t: TenantRequestContext) {
    const [entitlements, subscription, profile] = await Promise.all([
      this.billing.entitlements(t.tenantId),
      this.billing.subscription(t.tenantId),
      this.billing.profile(t.tenantId),
    ]);
    return {
      entitlements,
      subscription: subscription && {
        plan: subscription.plan,
        interval: subscription.interval,
        quantity: subscription.quantity,
        addons: subscription.addons,
        status: subscription.status,
        cancelAtPeriodEnd: subscription.cancelAtPeriodEnd,
        currentPeriodEnd: subscription.currentPeriodEnd,
        hasPaymentMethod: !!subscription.gatewaySubscriptionId,
      },
      profile,
      plans: this.billing.catalog(),
      addons: this.billing.addonCatalog(),
      checkout: { enabled: this.cashfree.configured, mode: this.cashfree.mode },
    };
  }

  @Roles('owner', 'admin')
  @Put('profile')
  saveProfile(@CurrentTenant() t: TenantRequestContext, @Body(new ZodPipe(profileSchema)) body: z.infer<typeof profileSchema>) {
    return this.billing.saveProfile(t.tenantId, body);
  }

  @Roles('owner')
  @Post('subscribe')
  subscribe(@CurrentTenant() t: TenantRequestContext, @Body(new ZodPipe(subscribeSchema)) body: z.infer<typeof subscribeSchema>) {
    return this.billing.subscribe(t.tenantId, body);
  }

  /** Called when the browser comes back from Cashfree's checkout. */
  @Roles('owner')
  @HttpCode(200)
  @Post('refresh')
  refresh(@CurrentTenant() t: TenantRequestContext) {
    return this.billing.refresh(t.tenantId);
  }

  @Roles('owner')
  @HttpCode(200)
  @Post('cancel')
  cancel(@CurrentTenant() t: TenantRequestContext) {
    return this.billing.cancel(t.tenantId);
  }

  @RequireTenant()
  @Get('invoices')
  invoices(@CurrentTenant() t: TenantRequestContext, @Query(new ZodPipe(invoiceListQuery)) q: z.infer<typeof invoiceListQuery>) {
    return this.billing.listInvoices(t.tenantId, q);
  }

  @RequireTenant()
  @Get('invoices/:id')
  invoice(@CurrentTenant() t: TenantRequestContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.billing.invoice(t.tenantId, id);
  }
}

interface CashfreeWebhook {
  type: string;
  event_time?: string;
  data?: {
    subscription_id?: string;
    payment_id?: string;
    cf_payment_id?: string | number;
    payment_amount?: number;
    payment_status?: string;
    payment_type?: string;
    payment_initiated_date?: string;
    subscription_details?: { subscription_id: string; subscription_status: string; next_schedule_date?: string | null };
    failure_details?: { failure_reason?: string };
  };
}

/** Configure in Cashfree Dashboard → Developers → Webhooks: {API_URL}/api/webhooks/cashfree, Subscriptions events, version 2025-01-01. */
@Public()
@SkipThrottle()
@Controller('webhooks/cashfree')
export class CashfreeWebhookController {
  private readonly logger = new Logger('CashfreeWebhook');

  constructor(
    @InjectDb() private readonly db: Database,
    private readonly billing: BillingService,
    private readonly cashfree: CashfreeClient,
    private readonly crypto: CryptoService,
  ) {}

  @Post()
  @HttpCode(200)
  async receive(@Req() req: RawBodyRequest<Request>) {
    const secret = this.cashfree.webhookSecret;
    const signature = String(req.headers['x-webhook-signature'] ?? '');
    const timestamp = String(req.headers['x-webhook-timestamp'] ?? '');
    // Signed as base64(HMAC-SHA256(timestamp + raw body)).
    if (!secret || !req.rawBody || !timestamp || !this.crypto.verifyHmacSha256(timestamp + req.rawBody.toString('utf8'), secret, signature, 'base64')) {
      throw new ForbiddenException('Invalid signature');
    }
    const body = req.body as CashfreeWebhook;
    // Cashfree sends no event id; the signed body itself identifies a delivery, so retries are ignored.
    const eventId = `cf_${this.crypto.sha256(req.rawBody.toString('utf8')).slice(0, 40)}`;
    const inserted = await this.db
      .insert(billingEvents)
      .values({ id: eventId, type: body.type, payload: body })
      .onConflictDoNothing()
      .returning({ id: billingEvents.id });
    if (!inserted.length) return { ok: true, duplicate: true };

    const d = body.data ?? {};
    if (body.type === 'SUBSCRIPTION_STATUS_CHANGED' && d.subscription_details) {
      await this.billing.syncFromCashfree(d.subscription_details);
    } else if (body.type === 'SUBSCRIPTION_PAYMENT_SUCCESS' && d.subscription_id && d.payment_status === 'SUCCESS' && d.payment_type !== 'AUTH') {
      const paymentId = String(d.cf_payment_id ?? d.payment_id ?? '');
      const paidAt = d.payment_initiated_date ? new Date(d.payment_initiated_date) : new Date();
      if (paymentId && typeof d.payment_amount === 'number' && d.payment_amount > 1) {
        const inv = await this.billing.recordCharge({
          subscriptionId: d.subscription_id,
          paymentId,
          amountRupees: d.payment_amount,
          paidAt: Number.isNaN(paidAt.getTime()) ? new Date() : paidAt,
        });
        if (inv) this.logger.log(`Invoice ${inv.number} issued for ${d.subscription_id}`);
      }
    } else if (body.type === 'SUBSCRIPTION_PAYMENT_FAILED' && d.subscription_id) {
      this.logger.warn(`Charge failed for ${d.subscription_id}: ${d.failure_details?.failure_reason ?? 'no reason given'}`);
      await this.billing.markPaymentFailed(d.subscription_id);
    } else if (body.type === 'SUBSCRIPTION_AUTH_STATUS' && d.subscription_id) {
      // The customer finished checkout; fetch the real state rather than trusting the event alone.
      await this.billing.refreshByGatewayId(d.subscription_id);
    }
    return { ok: true };
  }
}
