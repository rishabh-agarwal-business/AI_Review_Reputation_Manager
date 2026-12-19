import { sql } from 'drizzle-orm';
import {
  boolean,
  integer,
  jsonb,
  index,
  pgTable,
  real,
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
  /** Internal test/demo account (smoke test). Left out of every admin metric. */
  isTest: boolean('is_test').notNull().default(false),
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
  /** Set by platform staff to stop this person signing in. */
  blockedAt: timestamp('blocked_at', { withTimezone: true }),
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
    /** rotated: replaced by a refresh (its last access token stays valid); logout, all, reuse: signed out. */
    revokedReason: text('revoked_reason', { enum: ['rotated', 'logout', 'all', 'reuse', 'max_age'] }),
    /** When the person last typed their password or chose Google: refreshes carry it, for the absolute limit. */
    signedInAt: timestamp('signed_in_at', { withTimezone: true }),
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

/** One subscription per tenant. Mirrors the payment gateway's subscription; the trial lives here before checkout. */
export const subscriptions = pgTable('subscriptions', {
  id: id(),
  tenantId: uuid('tenant_id')
    .notNull()
    .unique()
    .references(() => tenants.id, { onDelete: 'cascade' }),
  plan: text('plan').notNull(),
  interval: text('interval', { enum: ['monthly', 'yearly'] }).notNull().default('monthly'),
  quantity: integer('quantity').notNull().default(1),
  /** Paid add-ons included in this subscription (keys of BillingOptions.addons). */
  addons: text('addons').array().notNull().default(sql`'{}'::text[]`),
  status: text('status', {
    enum: ['trialing', 'pending', 'active', 'past_due', 'halted', 'cancelled', 'expired'],
  }).notNull(),
  trialEndsAt: timestamp('trial_ends_at', { withTimezone: true }),
  currentPeriodStart: timestamp('current_period_start', { withTimezone: true }),
  currentPeriodEnd: timestamp('current_period_end', { withTimezone: true }),
  cancelAtPeriodEnd: boolean('cancel_at_period_end').notNull().default(false),
  /** Cashfree's subscription id; null for the trial and for plans given free by platform staff. */
  gatewaySubscriptionId: text('gateway_subscription_id').unique(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

/** Buyer details for GST invoices. */
export const billingProfiles = pgTable('billing_profiles', {
  tenantId: uuid('tenant_id')
    .primaryKey()
    .references(() => tenants.id, { onDelete: 'cascade' }),
  legalName: text('legal_name').notNull(),
  gstin: text('gstin'),
  stateCode: text('state_code').notNull(),
  address: text('address').notNull(),
  email: text('email').notNull(),
  updatedAt: updatedAt(),
});

/** GST tax invoices, one per successful charge. Amounts in paise. */
export const invoices = pgTable(
  'invoices',
  {
    id: id(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    number: text('number').notNull().unique(),
    /** Cashfree's payment id; one invoice per payment. */
    gatewayPaymentId: text('gateway_payment_id').notNull().unique(),
    description: text('description').notNull(),
    periodStart: timestamp('period_start', { withTimezone: true }),
    periodEnd: timestamp('period_end', { withTimezone: true }),
    total: integer('total').notNull(),
    taxable: integer('taxable').notNull(),
    cgst: integer('cgst').notNull().default(0),
    sgst: integer('sgst').notNull().default(0),
    igst: integer('igst').notNull().default(0),
    gstRate: real('gst_rate').notNull(),
    placeOfSupply: text('place_of_supply').notNull(),
    seller: jsonb('seller').$type<Record<string, string>>().notNull(),
    buyer: jsonb('buyer').$type<Record<string, string | null>>().notNull(),
    issuedAt: timestamp('issued_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('invoices_tenant_idx').on(t.tenantId, t.issuedAt)],
);

/** Gapless invoice numbering per financial year (GST rule). */
export const invoiceCounters = pgTable('invoice_counters', {
  financialYear: text('financial_year').primaryKey(),
  last: integer('last').notNull().default(0),
});

/** Processed webhook events, for idempotency. */
export const billingEvents = pgTable('billing_events', {
  id: text('id').primaryKey(),
  type: text('type').notNull(),
  payload: jsonb('payload').notNull(),
  createdAt: createdAt(),
});

/** Platform-admin actions (suspend, trial extension…). */
export const auditLogs = pgTable(
  'audit_logs',
  {
    id: id(),
    actorUserId: uuid('actor_user_id').references(() => users.id, { onDelete: 'set null' }),
    tenantId: uuid('tenant_id').references(() => tenants.id, { onDelete: 'cascade' }),
    action: text('action').notNull(),
    meta: jsonb('meta').$type<Record<string, unknown>>(),
    createdAt: createdAt(),
  },
  (t) => [index('audit_logs_tenant_idx').on(t.tenantId, t.createdAt)],
);

/** Anonymous site analytics: page views and tracked clicks. No cookies; visitor id lives in localStorage. */
export const analyticsEvents = pgTable(
  'analytics_events',
  {
    id: id(),
    visitorId: text('visitor_id').notNull(),
    userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
    /** page_view, click or signup. */
    name: text('name').notNull(),
    path: text('path').notNull(),
    /** For clicks: what was clicked, e.g. "hero_trial". */
    label: text('label'),
    referrer: text('referrer'),
    utmSource: text('utm_source'),
    utmMedium: text('utm_medium'),
    utmCampaign: text('utm_campaign'),
    device: text('device', { enum: ['mobile', 'tablet', 'desktop'] }).notNull(),
    country: text('country'),
    createdAt: createdAt(),
  },
  (t) => [index('analytics_events_created_idx').on(t.createdAt), index('analytics_events_name_idx').on(t.name, t.createdAt)],
);

/** Platform-wide settings edited from the admin console (cost assumptions…), one JSON value per key. */
export const platformSettings = pgTable('platform_settings', {
  key: text('key').primaryKey(),
  value: jsonb('value').$type<Record<string, unknown>>().notNull(),
  updatedAt: updatedAt(),
});

/**
 * A business's own WhatsApp Business number (Meta Cloud API). Customers chat with this number, and
 * inbound webhooks are routed to the tenant by its phone_number_id. The access token is encrypted.
 */
export const whatsappNumbers = pgTable(
  'whatsapp_numbers',
  {
    id: id(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    phoneNumberId: text('phone_number_id').notNull().unique(),
    wabaId: text('waba_id'),
    /** As customers see it, e.g. +91 98765 43210. */
    displayPhone: text('display_phone').notNull(),
    accessTokenEnc: text('access_token_enc').notNull(),
    active: boolean('active').notNull().default(true),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index('whatsapp_numbers_tenant_idx').on(t.tenantId)],
);

/** One chat thread between a business number and a customer. */
export const waConversations = pgTable(
  'wa_conversations',
  {
    id: id(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    /** The business number the chat is on; null for the in-app test chat. */
    numberId: uuid('number_id').references(() => whatsappNumbers.id, { onDelete: 'set null' }),
    /** E.164 digits without "+", or "test:<userId>" for the in-app test chat. */
    customerPhone: text('customer_phone').notNull(),
    customerName: text('customer_name'),
    /** ai: the assistant answers; human: staff took over and the assistant stays quiet. */
    mode: text('mode', { enum: ['ai', 'human'] }).notNull().default('ai'),
    /** Why the assistant handed over, shown to staff. */
    handoverReason: text('handover_reason'),
    unread: integer('unread').notNull().default(0),
    /** Free-form replies are allowed for 24 hours after the customer's last message (Meta rule). */
    lastInboundAt: timestamp('last_inbound_at', { withTimezone: true }),
    lastMessageAt: timestamp('last_message_at', { withTimezone: true }).notNull().defaultNow(),
    lastMessagePreview: text('last_message_preview'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('wa_conversations_tenant_customer_uq').on(t.tenantId, t.customerPhone),
    index('wa_conversations_tenant_idx').on(t.tenantId, t.lastMessageAt),
  ],
);

/** Every message in a conversation, both directions. */
export const waMessages = pgTable(
  'wa_messages',
  {
    id: id(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    conversationId: uuid('conversation_id')
      .notNull()
      .references(() => waConversations.id, { onDelete: 'cascade' }),
    direction: text('direction', { enum: ['in', 'out'] }).notNull(),
    author: text('author', { enum: ['customer', 'ai', 'staff', 'system'] }).notNull(),
    /** text, image, document, audio, location, interactive, unsupported. */
    type: text('type').notNull().default('text'),
    text: text('text'),
    mediaId: text('media_id'),
    mediaMime: text('media_mime'),
    status: text('status', { enum: ['received', 'queued', 'sent', 'delivered', 'read', 'failed'] }).notNull(),
    providerMessageId: text('provider_message_id').unique(),
    error: text('error'),
    /** Staff member who sent it, for author = staff. */
    userId: uuid('user_id'),
    createdAt: createdAt(),
  },
  (t) => [index('wa_messages_conversation_idx').on(t.conversationId, t.createdAt)],
);

export const coreSchema = {
  tenants,
  users,
  memberships,
  sessions,
  outboundMessages,
  aiGenerations,
  subscriptions,
  billingProfiles,
  invoices,
  invoiceCounters,
  billingEvents,
  auditLogs,
  analyticsEvents,
  platformSettings,
  whatsappNumbers,
  waConversations,
  waMessages,
};

export const columns = { id, createdAt, updatedAt };
