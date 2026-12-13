ALTER TABLE "subscriptions" RENAME COLUMN "razorpay_subscription_id" TO "gateway_subscription_id";--> statement-breakpoint
ALTER TABLE "invoices" RENAME COLUMN "razorpay_payment_id" TO "gateway_payment_id";--> statement-breakpoint
ALTER TABLE "subscriptions" RENAME CONSTRAINT "subscriptions_razorpay_subscription_id_unique" TO "subscriptions_gateway_subscription_id_unique";--> statement-breakpoint
ALTER TABLE "invoices" RENAME CONSTRAINT "invoices_razorpay_payment_id_unique" TO "invoices_gateway_payment_id_unique";
