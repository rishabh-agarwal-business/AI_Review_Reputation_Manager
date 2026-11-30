import { Body, Controller, Get, HttpCode, Logger, Param, ParseUUIDPipe, Post, Put, Query, Req } from '@nestjs/common';
import type { RawBodyRequest } from '@nestjs/common';
import { ForbiddenException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SkipThrottle } from '@nestjs/throttler';
import type { Request } from 'express';
import { z } from 'zod';
import { CurrentTenant, Public, RequireTenant, Roles, TenantRequestContext } from '../common/decorators';
import { ZodPipe } from '../common/zod.pipe';
import { CryptoService } from '../crypto/crypto.service';
import { billingEvents, Database, InjectDb } from '../database';
import { BillingService } from './billing.service';
import { RazorpayClient, RazorpaySubscription } from './razorpay.client';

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
});
const invoiceListQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(10),
});
const verifySchema = z.object({
  razorpay_payment_id: z.string(),
  razorpay_subscription_id: z.string(),
  razorpay_signature: z.string(),
});

@Controller('billing')
export class BillingController {
  constructor(
    private readonly billing: BillingService,
    private readonly razorpay: RazorpayClient,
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
        status: subscription.status,
        cancelAtPeriodEnd: subscription.cancelAtPeriodEnd,
        currentPeriodEnd: subscription.currentPeriodEnd,
        hasPaymentMethod: !!subscription.razorpaySubscriptionId,
      },
      profile,
      plans: this.billing.catalog(),
      checkout: { enabled: this.razorpay.configured, keyId: this.razorpay.keyId },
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

  @Roles('owner')
  @HttpCode(200)
  @Post('verify')
  verify(@CurrentTenant() t: TenantRequestContext, @Body(new ZodPipe(verifySchema)) body: z.infer<typeof verifySchema>) {
    return this.billing.verifyCheckout(t.tenantId, {
      paymentId: body.razorpay_payment_id,
      subscriptionId: body.razorpay_subscription_id,
      signature: body.razorpay_signature,
    });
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

interface RazorpayWebhook {
  event: string;
  payload: {
    subscription?: { entity: RazorpaySubscription };
    payment?: { entity: { id: string; amount: number; created_at: number; status: string } };
  };
}

/** Configure in Razorpay Dashboard → Webhooks: {API_URL}/api/webhooks/razorpay, subscription.* events. */
@Public()
@SkipThrottle()
@Controller('webhooks/razorpay')
export class RazorpayWebhookController {
  private readonly logger = new Logger('RazorpayWebhook');

  constructor(
    @InjectDb() private readonly db: Database,
    private readonly billing: BillingService,
    private readonly crypto: CryptoService,
    private readonly config: ConfigService,
  ) {}

  @Post()
  @HttpCode(200)
  async receive(@Req() req: RawBodyRequest<Request>) {
    const secret = this.config.get<string>('RAZORPAY_WEBHOOK_SECRET');
    const signature = String(req.headers['x-razorpay-signature'] ?? '');
    if (!secret || !req.rawBody || !this.crypto.verifyHmacSha256(req.rawBody, secret, signature)) {
      throw new ForbiddenException('Invalid signature');
    }
    const body = req.body as RazorpayWebhook;
    const eventId = String(req.headers['x-razorpay-event-id'] ?? '');
    if (eventId) {
      const inserted = await this.db
        .insert(billingEvents)
        .values({ id: eventId, type: body.event, payload: body })
        .onConflictDoNothing()
        .returning({ id: billingEvents.id });
      if (!inserted.length) return { ok: true, duplicate: true };
    }

    const sub = body.payload.subscription?.entity;
    if (sub && body.event.startsWith('subscription.')) {
      await this.billing.syncFromRazorpay(sub);
      if (body.event === 'subscription.charged' && body.payload.payment?.entity) {
        const inv = await this.billing.recordCharge(sub, body.payload.payment.entity);
        if (inv) this.logger.log(`Invoice ${inv.number} issued for ${sub.id}`);
      }
    }
    return { ok: true };
  }
}
