CREATE TABLE "ai_generations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid,
	"feature" text NOT NULL,
	"provider" text NOT NULL,
	"model" text NOT NULL,
	"status" text NOT NULL,
	"input" jsonb NOT NULL,
	"output" text,
	"error" text,
	"input_tokens" integer,
	"output_tokens" integer,
	"latency_ms" integer,
	"simulated" boolean DEFAULT false NOT NULL,
	"ref_type" text,
	"ref_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "review_replies" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"review_id" uuid NOT NULL,
	"text" text NOT NULL,
	"language" text NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"ai_generation_id" uuid,
	"edited" boolean DEFAULT false NOT NULL,
	"posted_by_user_id" uuid,
	"posted_at" timestamp with time zone,
	"error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "reviews" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"location_id" uuid NOT NULL,
	"google_name" text NOT NULL,
	"reviewer_name" text,
	"reviewer_photo_url" text,
	"rating" smallint NOT NULL,
	"comment" text,
	"reviewed_at" timestamp with time zone NOT NULL,
	"google_updated_at" timestamp with time zone NOT NULL,
	"reply_comment" text,
	"replied_at" timestamp with time zone,
	"reply_source" text,
	"sentiment" text,
	"topics" jsonb,
	"staff_mentioned" jsonb,
	"alerted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "reviews_google_name_unique" UNIQUE("google_name")
);
--> statement-breakpoint
ALTER TABLE "businesses" ADD COLUMN "auto_reply_positive" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "locations" ADD COLUMN "google_rating" real;--> statement-breakpoint
ALTER TABLE "locations" ADD COLUMN "google_review_count" integer;--> statement-breakpoint
ALTER TABLE "locations" ADD COLUMN "reviews_synced_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "locations" ADD COLUMN "sync_error" text;--> statement-breakpoint
ALTER TABLE "ai_generations" ADD CONSTRAINT "ai_generations_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "review_replies" ADD CONSTRAINT "review_replies_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "review_replies" ADD CONSTRAINT "review_replies_review_id_reviews_id_fk" FOREIGN KEY ("review_id") REFERENCES "public"."reviews"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_location_id_locations_id_fk" FOREIGN KEY ("location_id") REFERENCES "public"."locations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ai_generations_tenant_idx" ON "ai_generations" USING btree ("tenant_id","created_at");--> statement-breakpoint
CREATE INDEX "ai_generations_ref_idx" ON "ai_generations" USING btree ("ref_type","ref_id");--> statement-breakpoint
CREATE INDEX "review_replies_review_idx" ON "review_replies" USING btree ("review_id");--> statement-breakpoint
CREATE INDEX "reviews_tenant_reviewed_idx" ON "reviews" USING btree ("tenant_id","reviewed_at");--> statement-breakpoint
CREATE INDEX "reviews_tenant_location_idx" ON "reviews" USING btree ("tenant_id","location_id");