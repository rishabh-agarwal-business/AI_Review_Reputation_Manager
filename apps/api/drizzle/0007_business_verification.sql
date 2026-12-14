ALTER TABLE "businesses" ADD COLUMN "verified_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "businesses" ADD COLUMN "verified_by" text;--> statement-breakpoint
ALTER TABLE "businesses" ADD COLUMN "verification_note" text;--> statement-breakpoint
ALTER TABLE "businesses" ADD COLUMN "verification_requested_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "businesses" ADD COLUMN "verification_request_note" text;--> statement-breakpoint
-- Businesses that existed before ownership checks keep working.
UPDATE "businesses" SET "verified_at" = now(), "verified_by" = 'existing' WHERE "verified_at" IS NULL;
