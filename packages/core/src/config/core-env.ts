import { z } from 'zod';

const bool = z
  .enum(['true', 'false', '1', '0'])
  .optional()
  .transform((v) => v === 'true' || v === '1');

/**
 * Environment variables every product built on @platform/core needs.
 * Products extend this schema with their own keys (see apps/api/src/config/env.ts).
 * Optional integration keys stay optional so the app boots in development without them;
 * each integration reports itself as "not configured" instead.
 */
export const coreEnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  APP_NAME: z.string().default('SaaS'),
  /** Public URL of the web app, used for redirects and links in messages. */
  WEB_URL: z.string().url().default('http://localhost:3000'),
  /** Public URL where the API is reachable (OAuth callbacks, webhooks). */
  API_URL: z.string().url().default('http://localhost:4000'),
  /** Full URL, or leave unset and provide DB_HOST/DB_PORT/DB_USER/DB_PASSWORD/DB_NAME (ECS + RDS secret). */
  DATABASE_URL: z.string().optional(),
  DB_HOST: z.string().optional(),
  DB_PORT: z.string().optional(),
  DB_USER: z.string().optional(),
  DB_PASSWORD: z.string().optional(),
  DB_NAME: z.string().optional(),
  DATABASE_SSL: bool,
  DATABASE_POOL_MAX: z.coerce.number().int().positive().default(10),
  REDIS_URL: z.string().default('redis://localhost:6379'),

  JWT_ACCESS_SECRET: z.string().min(32, 'JWT_ACCESS_SECRET must be at least 32 characters'),
  JWT_ACCESS_TTL_SECONDS: z.coerce.number().int().positive().default(900),
  REFRESH_TTL_DAYS: z.coerce.number().int().positive().default(30),
  /** Sign in again after this many days, however active the session (refreshes don't extend it). */
  SESSION_MAX_DAYS: z.coerce.number().int().positive().default(90),
  /** 32-byte key, base64 encoded, used for AES-256-GCM encryption of stored secrets (OAuth tokens). */
  ENCRYPTION_KEY: z
    .string()
    .refine((v) => Buffer.from(v, 'base64').length === 32, 'ENCRYPTION_KEY must be 32 bytes, base64 encoded'),
  COOKIE_DOMAIN: z.string().optional(),

  /** Google OAuth client (Web application). Enables "Sign in with Google"; unset = button shows as unavailable. */
  GOOGLE_CLIENT_ID: z.string().optional(),
  GOOGLE_CLIENT_SECRET: z.string().optional(),

  /** Run BullMQ processors in this process. Set false on web-facing API tasks when a worker service runs them. */
  WORKERS_ENABLED: z
    .enum(['true', 'false', '1', '0'])
    .default('true')
    .transform((v) => v === 'true' || v === '1'),
  QUEUE_PREFIX: z.string().default('q'),

  // WhatsApp Business Cloud API (Meta). Unset = messages are simulated and logged (development).
  WHATSAPP_PHONE_NUMBER_ID: z.string().optional(),
  WHATSAPP_ACCESS_TOKEN: z.string().optional(),
  WHATSAPP_APP_SECRET: z.string().optional(),
  WHATSAPP_VERIFY_TOKEN: z.string().optional(),
  WHATSAPP_API_VERSION: z.string().default('v21.0'),

  // MSG91 SMS (DLT-registered templates). Unset = SMS is simulated and logged.
  MSG91_AUTH_KEY: z.string().optional(),

  // LLM provider behind the platform AI service. No key = simulated output (development).
  AI_PROVIDER: z.enum(['anthropic', 'openai', 'gemini']).default('anthropic'),
  AI_API_KEY: z.string().optional(),
  /** Model for user-facing writing (reply drafts, reports). */
  AI_MODEL_WRITE: z.string().optional(),
  /** Small, cheap model for classification (sentiment, topics). */
  AI_MODEL_FAST: z.string().optional(),
  AI_TIMEOUT_MS: z.coerce.number().int().positive().default(30_000),

  // Cashfree Subscriptions. Unset = billing UI shows plans but checkout is disabled.
  CASHFREE_CLIENT_ID: z.string().optional(),
  CASHFREE_CLIENT_SECRET: z.string().optional(),
  /** sandbox for test keys, production for live keys. */
  CASHFREE_ENV: z.enum(['sandbox', 'production']).default('sandbox'),
  /** Key Cashfree signs webhooks with. Defaults to the client secret. */
  CASHFREE_WEBHOOK_SECRET: z.string().optional(),
  // Seller details printed on GST invoices.
  BILLING_LEGAL_NAME: z.string().default(''),
  BILLING_GSTIN: z.string().default(''),
  /** Two-digit GST state code of the seller, e.g. 05 for Uttarakhand. */
  BILLING_STATE_CODE: z.string().regex(/^\d{2}$/).default('05'),
  BILLING_ADDRESS: z.string().default(''),
  BILLING_SUPPORT_EMAIL: z.string().default(''),
  GST_RATE_PERCENT: z.coerce.number().min(0).max(28).default(18),
  INVOICE_PREFIX: z.string().default('INV'),

  STORAGE_DRIVER: z.enum(['local', 's3']).default('local'),
  STORAGE_LOCAL_DIR: z.string().default('./uploads'),
  AWS_REGION: z.string().default('ap-south-1'),
  S3_BUCKET: z.string().optional(),
  /** Public base URL for stored objects (CloudFront distribution in front of the bucket). */
  S3_PUBLIC_URL: z.string().url().optional(),
});

export type CoreEnv = z.infer<typeof coreEnvSchema>;

/** Resolves the Postgres URL from DATABASE_URL or the individual DB_* parts. */
export function databaseUrl(env: Record<string, string | undefined>): string {
  if (env.DATABASE_URL) return env.DATABASE_URL;
  const { DB_HOST, DB_PORT = '5432', DB_USER, DB_PASSWORD = '', DB_NAME = 'postgres' } = env;
  if (!DB_HOST || !DB_USER) throw new Error('Set DATABASE_URL, or DB_HOST and DB_USER');
  return `postgres://${encodeURIComponent(DB_USER)}:${encodeURIComponent(DB_PASSWORD)}@${DB_HOST}:${DB_PORT}/${DB_NAME}`;
}

/** Builds a validate() function for @nestjs/config from any zod schema. */
export function zodEnvValidator<T extends z.ZodTypeAny>(schema: T) {
  return (raw: Record<string, unknown>): z.infer<T> => {
    const parsed = schema.safeParse(raw);
    if (!parsed.success) {
      const issues = parsed.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`).join('\n');
      throw new Error(`Invalid environment configuration:\n${issues}`);
    }
    return parsed.data;
  };
}
