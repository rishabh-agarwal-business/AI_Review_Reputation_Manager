import { sql } from 'drizzle-orm';
import {
  boolean,
  integer,
  jsonb,
  index,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

const id = () => uuid('id').primaryKey().default(sql`gen_random_uuid()`);
const createdAt = () => timestamp('created_at', { withTimezone: true }).notNull().defaultNow();
const updatedAt = () =>
  timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date());

/** A tenant is one customer organisation (a business). Every tenant-owned row carries tenant_id. */
export const tenants = pgTable('tenants', {
  id: id(),
  name: text('name').notNull(),
  slug: text('slug').notNull().unique(),
  status: text('status', { enum: ['active', 'suspended'] }).notNull().default('active'),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const users = pgTable('users', {
  id: id(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  phone: text('phone'),
  passwordHash: text('password_hash').notNull(),
  isPlatformAdmin: boolean('is_platform_admin').notNull().default(false),
  lastLoginAt: timestamp('last_login_at', { withTimezone: true }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const memberships = pgTable(
  'memberships',
  {
    id: id(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    role: text('role', { enum: ['owner', 'admin', 'manager'] }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('memberships_tenant_user_uq').on(t.tenantId, t.userId), index('memberships_user_idx').on(t.userId)],
);

/** Refresh-token sessions. Only a SHA-256 hash of the token is stored; tokens rotate on every refresh. */
export const sessions = pgTable(
  'sessions',
  {
    id: id(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull().unique(),
    activeTenantId: uuid('active_tenant_id').references(() => tenants.id, { onDelete: 'set null' }),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    userAgent: text('user_agent'),
    ip: text('ip'),
    createdAt: createdAt(),
  },
  (t) => [index('sessions_user_idx').on(t.userId)],
);

/** Every WhatsApp/SMS message the platform sends, with delivery status from provider webhooks. */
export const outboundMessages = pgTable(
  'outbound_messages',
  {
    id: id(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    to: text('to').notNull(),
    /** Requested route: whatsapp, sms, or whatsapp_then_sms (SMS if WhatsApp fails). */
    route: text('route', { enum: ['whatsapp', 'sms', 'whatsapp_then_sms'] }).notNull(),
    /** Channel actually used for the latest attempt. */
    channel: text('channel', { enum: ['whatsapp', 'sms'] }),
    template: text('template').notNull(),
    variables: jsonb('variables').$type<Record<string, string>>().notNull(),
    status: text('status', { enum: ['queued', 'sent', 'delivered', 'read', 'failed'] }).notNull().default('queued'),
    providerMessageId: text('provider_message_id'),
    error: text('error'),
    attempts: integer('attempts').notNull().default(0),
    simulated: boolean('simulated').notNull().default(false),
    /** What the message belongs to in the product, e.g. ('review_request', <uuid>). */
    refType: text('ref_type'),
    refId: uuid('ref_id'),
    sendAt: timestamp('send_at', { withTimezone: true }).notNull().defaultNow(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index('outbound_messages_tenant_idx').on(t.tenantId, t.createdAt),
    index('outbound_messages_provider_idx').on(t.providerMessageId),
    index('outbound_messages_ref_idx').on(t.refType, t.refId),
  ],
);

/** Every LLM call: for cost tracking, plan limits, debugging and an audit trail of AI-written text. */
export const aiGenerations = pgTable(
  'ai_generations',
  {
    id: id(),
    tenantId: uuid('tenant_id').references(() => tenants.id, { onDelete: 'cascade' }),
    feature: text('feature').notNull(),
    provider: text('provider').notNull(),
    model: text('model').notNull(),
    status: text('status', { enum: ['ok', 'error', 'rejected'] }).notNull(),
    input: jsonb('input').$type<{ system: string; prompt: string }>().notNull(),
    output: text('output'),
    error: text('error'),
    inputTokens: integer('input_tokens'),
    outputTokens: integer('output_tokens'),
    latencyMs: integer('latency_ms'),
    simulated: boolean('simulated').notNull().default(false),
    refType: text('ref_type'),
    refId: uuid('ref_id'),
    createdAt: createdAt(),
  },
  (t) => [index('ai_generations_tenant_idx').on(t.tenantId, t.createdAt), index('ai_generations_ref_idx').on(t.refType, t.refId)],
);

export const coreSchema = { tenants, users, memberships, sessions, outboundMessages, aiGenerations };

export const columns = { id, createdAt, updatedAt };
