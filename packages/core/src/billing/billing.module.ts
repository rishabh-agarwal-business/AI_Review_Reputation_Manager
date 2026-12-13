import { DynamicModule, Global, Module } from '@nestjs/common';
import { BillingController, CashfreeWebhookController } from './billing.controller';
import { BillingService } from './billing.service';
import { BILLING_OPTIONS, BillingOptions } from './plans';
import { CashfreeClient } from './cashfree.client';

/** Cashfree Subscriptions with a free trial, plan entitlements and GST invoices. */
@Global()
@Module({})
export class BillingModule {
  static forRoot(options: BillingOptions): DynamicModule {
    return {
      module: BillingModule,
      controllers: [BillingController, CashfreeWebhookController],
      providers: [BillingService, CashfreeClient, { provide: BILLING_OPTIONS, useValue: options }],
      exports: [BillingService, CashfreeClient, BILLING_OPTIONS],
    };
  }
}
