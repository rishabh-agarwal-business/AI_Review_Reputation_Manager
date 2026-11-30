import { DynamicModule, Global, Module } from '@nestjs/common';
import { BillingController, RazorpayWebhookController } from './billing.controller';
import { BillingService } from './billing.service';
import { BILLING_OPTIONS, BillingOptions } from './plans';
import { RazorpayClient } from './razorpay.client';

/** Razorpay Subscriptions with a free trial, plan entitlements and GST invoices. */
@Global()
@Module({})
export class BillingModule {
  static forRoot(options: BillingOptions): DynamicModule {
    return {
      module: BillingModule,
      controllers: [BillingController, RazorpayWebhookController],
      providers: [BillingService, RazorpayClient, { provide: BILLING_OPTIONS, useValue: options }],
      exports: [BillingService, RazorpayClient, BILLING_OPTIONS],
    };
  }
}
