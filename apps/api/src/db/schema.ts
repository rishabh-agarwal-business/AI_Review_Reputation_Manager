import { sql } from 'drizzle-orm';
import { columns, tenants } from '@platform/core';
import { boolean, index, integer, jsonb, pgTable, real, smallint, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';

const { id, createdAt, updatedAt } = columns;
const tenantRef = () =>
  uuid('tenant_id')
    .notNull()
    .references(() => tenants.id, { onDelete: 'cascade' });

/** Product profile for a tenant (one business per tenant). */
export const businesses = pgTable('businesses', {
  tenantId: uuid('tenant_id')
    .primaryKey()
    .references(() => tenants.id, { onDelete: 'cascade' }),
  category: text('category').notNull(),
  city: text('city').notNull(),
  ownerWhatsapp: text('owner_whatsapp').notNull(),
  gstin: text('gstin'),
  logoUrl: text('logo_url'),
  replyTone: text('reply_tone').notNull().default('warm'),
  replyLanguage: text('reply_language').notNull().default('en'),
  replySignature: text('reply_signature'),
  /** Post AI replies to new 4–5 star reviews automatically (Growth plan). */
  autoReplyPositive: boolean('auto_reply_positive').notNull().default(false),
  onboardingCompletedAt: timestamp('onboarding_completed_at', { withTimezone: true }),
  /**
   * Proof that the people running this account really run the business. Until set, the business can be
   * set up but can't send review requests, and its public review page stays off.
   */
  verifiedAt: timestamp('verified_at', { withTimezone: true }),
  /** google: connected the Google profile; admin: approved or added by platform staff; existing: before checks began. */
  verifiedBy: text('verified_by', { enum: ['google', 'admin', 'existing'] }),
  verificationNote: text('verification_note'),
  /** The owner asked platform staff to approve, with how they own the business. */
  verificationRequestedAt: timestamp('verification_requested_at', { withTimezone: true }),
  verificationRequestNote: text('verification_request_note'),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

/** A branch. Public review pages live at /r/{slug}. */
export const locations = pgTable(
  'locations',
  {
    id: id(),
    tenantId: tenantRef(),
    name: text('name').notNull(),
    address: text('address'),
    slug: text('slug').notNull().unique(),
    googleAccountName: text('google_account_name'),
    googleLocationName: text('google_location_name'),
    googlePlaceId: text('google_place_id'),
    googleReviewUrl: text('google_review_url'),
    googleRating: real('google_rating'),
    googleReviewCount: integer('google_review_count'),
    reviewsSyncedAt: timestamp('reviews_synced_at', { withTimezone: true }),
    syncError: text('sync_error'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index('locations_tenant_idx').on(t.tenantId),
    uniqueIndex('locations_google_location_uq').on(t.googleLocationName),
  ],
);

/** Front-desk staff. They send review requests from a personal mobile link, without a login. */
export const staff = pgTable(
  'staff',
  {
    id: id(),
    tenantId: tenantRef(),
    locationId: uuid('location_id').references(() => locations.id, { onDelete: 'set null' }),
    name: text('name').notNull(),
    phone: text('phone'),
    accessToken: text('access_token').notNull().unique(),
    active: boolean('active').notNull().default(true),
    createdAt: createdAt(),
  },
  (t) => [index('staff_tenant_idx').on(t.tenantId)],
);

/** OAuth connection to Google Business Profile. Tokens are encrypted with CryptoService. */
export const googleConnections = pgTable('google_connections', {
  id: id(),
  tenantId: uuid('tenant_id')
    .notNull()
    .unique()
    .references(() => tenants.id, { onDelete: 'cascade' }),
  googleEmail: text('google_email'),
  refreshTokenEnc: text('refresh_token_enc').notNull(),
  scope: text('scope'),
  status: text('status', { enum: ['active', 'error', 'revoked'] }).notNull().default('active'),
  lastError: text('last_error'),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

/** A review request sent to a customer (WhatsApp/SMS), tracked through the funnel. */
export const reviewRequests = pgTable(
  'review_requests',
  {
    id: id(),
    tenantId: tenantRef(),
    locationId: uuid('location_id')
      .notNull()
      .references(() => locations.id, { onDelete: 'cascade' }),
    staffId: uuid('staff_id').references(() => staff.id, { onDelete: 'set null' }),
    sentByUserId: uuid('sent_by_user_id'),
    customerName: text('customer_name'),
    customerPhone: text('customer_phone').notNull(),
    route: text('route', { enum: ['whatsapp', 'sms', 'whatsapp_then_sms'] }).notNull(),
    token: text('token').notNull().unique(),
    status: text('status', {
      enum: ['scheduled', 'sent', 'delivered', 'opened', 'rated', 'reviewed', 'feedback', 'failed'],
    })
      .notNull()
      .default('scheduled'),
    rating: smallint('rating'),
    messageId: uuid('message_id'),
    error: text('error'),
    scheduledFor: timestamp('scheduled_for', { withTimezone: true }).notNull().defaultNow(),
    openedAt: timestamp('opened_at', { withTimezone: true }),
    ratedAt: timestamp('rated_at', { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index('review_requests_tenant_created_idx').on(t.tenantId, t.createdAt),
    index('review_requests_tenant_phone_idx').on(t.tenantId, t.customerPhone),
  ],
);

/** One visit to the public review page (from a request link, QR code, NFC card or shared link). */
export const funnelVisits = pgTable(
  'funnel_visits',
  {
    id: id(),
    tenantId: tenantRef(),
    locationId: uuid('location_id')
      .notNull()
      .references(() => locations.id, { onDelete: 'cascade' }),
    requestId: uuid('request_id').references(() => reviewRequests.id, { onDelete: 'set null' }),
    source: text('source', { enum: ['request', 'qr', 'nfc', 'link'] }).notNull(),
    rating: smallint('rating'),
    outcome: text('outcome', { enum: ['google', 'feedback'] }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index('funnel_visits_tenant_created_idx').on(t.tenantId, t.createdAt)],
);

/** Private feedback from customers who rated 1–3 (or chose not to post publicly). */
export const feedback = pgTable(
  'feedback',
  {
    id: id(),
    tenantId: tenantRef(),
    locationId: uuid('location_id')
      .notNull()
      .references(() => locations.id, { onDelete: 'cascade' }),
    visitId: uuid('visit_id').references(() => funnelVisits.id, { onDelete: 'set null' }),
    requestId: uuid('request_id').references(() => reviewRequests.id, { onDelete: 'set null' }),
    rating: smallint('rating').notNull(),
    message: text('message').notNull(),
    customerName: text('customer_name'),
    customerPhone: text('customer_phone'),
    status: text('status', { enum: ['new', 'resolved'] }).notNull().default('new'),
    resolvedNote: text('resolved_note'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index('feedback_tenant_created_idx').on(t.tenantId, t.createdAt)],
);

/** Google reviews, synced from Business Profile. */
export const reviews = pgTable(
  'reviews',
  {
    id: id(),
    tenantId: tenantRef(),
    locationId: uuid('location_id')
      .notNull()
      .references(() => locations.id, { onDelete: 'cascade' }),
    /** Full resource name: accounts/{a}/locations/{l}/reviews/{r} */
    googleName: text('google_name').notNull().unique(),
    reviewerName: text('reviewer_name'),
    reviewerPhotoUrl: text('reviewer_photo_url'),
    rating: smallint('rating').notNull(),
    comment: text('comment'),
    reviewedAt: timestamp('reviewed_at', { withTimezone: true }).notNull(),
    googleUpdatedAt: timestamp('google_updated_at', { withTimezone: true }).notNull(),
    replyComment: text('reply_comment'),
    repliedAt: timestamp('replied_at', { withTimezone: true }),
    replySource: text('reply_source', { enum: ['google', 'app', 'auto'] }),
    sentiment: text('sentiment', { enum: ['positive', 'neutral', 'negative'] }),
    topics: jsonb('topics').$type<string[]>(),
    staffMentioned: jsonb('staff_mentioned').$type<string[]>(),
    alertedAt: timestamp('alerted_at', { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index('reviews_tenant_reviewed_idx').on(t.tenantId, t.reviewedAt),
    index('reviews_tenant_location_idx').on(t.tenantId, t.locationId),
  ],
);

/** AI drafts and posted replies, so every AI-written reply is traceable. */
export const reviewReplies = pgTable(
  'review_replies',
  {
    id: id(),
    tenantId: tenantRef(),
    reviewId: uuid('review_id')
      .notNull()
      .references(() => reviews.id, { onDelete: 'cascade' }),
    text: text('text').notNull(),
    language: text('language').notNull(),
    status: text('status', { enum: ['draft', 'posted', 'failed'] }).notNull().default('draft'),
    aiGenerationId: uuid('ai_generation_id'),
    /** True when the posted text differs from the AI draft. */
    edited: boolean('edited').notNull().default(false),
    postedByUserId: uuid('posted_by_user_id'),
    postedAt: timestamp('posted_at', { withTimezone: true }),
    error: text('error'),
    createdAt: createdAt(),
  },
  (t) => [index('review_replies_review_idx').on(t.reviewId)],
);

/** Monthly AI report per business (Growth plan and above): numbers plus a plain-language summary. */
export const monthlyReports = pgTable(
  'monthly_reports',
  {
    id: id(),
    tenantId: tenantRef(),
    /** Calendar month in India time, "YYYY-MM". */
    month: text('month').notNull(),
    stats: jsonb('stats').$type<ReportStats>().notNull(),
    summary: jsonb('summary').$type<ReportSummary>().notNull(),
    aiGenerationId: uuid('ai_generation_id'),
    sentAt: timestamp('sent_at', { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex('monthly_reports_tenant_month_uq').on(t.tenantId, t.month)],
);

export interface ReportStats {
  reviews: number;
  average: number | null;
  distribution: number[];
  replied: number;
  /** Median hours from review to reply, for reviews replied to this month. */
  medianReplyHours: number | null;
  previous: { reviews: number; average: number | null };
  requestsSent: number;
  wentToGoogle: number;
  privateFeedback: number;
  topics: { topic: string; positive: number; negative: number }[];
  staff: { name: string; mentions: number }[];
  branches: { name: string; reviews: number; average: number | null }[];
}

export interface ReportSummary {
  headline: string;
  wins: string[];
  fixes: string[];
  staffShoutout: string | null;
}

// ---- WhatsApp sales agent (add-on) ---------------------------------------------------------------

/** How the business's WhatsApp assistant behaves. One row per business. */
export const salesAgentSettings = pgTable('sales_agent_settings', {
  tenantId: uuid('tenant_id')
    .primaryKey()
    .references(() => tenants.id, { onDelete: 'cascade' }),
  /** Off: chats still arrive in the inbox, but the assistant doesn't answer. */
  enabled: boolean('enabled').notNull().default(false),
  /** Hours, address, delivery area, policies, FAQs: everything the assistant may tell customers. */
  about: text('about').notNull().default(''),
  /** hinglish: reply in the customer's mix of Hindi and English; hi: Hindi; en: English. */
  language: text('language', { enum: ['hinglish', 'hi', 'en'] }).notNull().default('hinglish'),
  /** What the assistant collects: orders for products, bookings for appointments, or both. */
  takes: text('takes', { enum: ['orders', 'bookings', 'both', 'none'] }).notNull().default('both'),
  /** UPI id or payment instructions the assistant may share. */
  paymentInfo: text('payment_info'),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

/** Products and services the assistant can quote. Price null means "price on request". */
export const catalogItems = pgTable(
  'catalog_items',
  {
    id: id(),
    tenantId: tenantRef(),
    name: text('name').notNull(),
    description: text('description'),
    category: text('category'),
    pricePaise: integer('price_paise'),
    /** e.g. "per month", "per kg", "per session". */
    unit: text('unit'),
    available: boolean('available').notNull().default(true),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index('catalog_items_tenant_idx').on(t.tenantId, t.name)],
);

export interface OrderLine {
  name: string;
  qty: number;
  /** Unit price from the catalogue when the order was taken; null if on request. */
  pricePaise: number | null;
  catalogItemId: string | null;
}

/** Orders and bookings the assistant (or staff) took in a chat. */
export const orders = pgTable(
  'orders',
  {
    id: id(),
    tenantId: tenantRef(),
    /** Short number shown to the customer and staff, per business. */
    number: integer('number').notNull(),
    kind: text('kind', { enum: ['order', 'booking'] }).notNull(),
    conversationId: uuid('conversation_id'),
    customerPhone: text('customer_phone').notNull(),
    customerName: text('customer_name'),
    lines: jsonb('lines').$type<OrderLine[]>().notNull(),
    /** Sum of known line prices; lines priced on request are left out. */
    totalPaise: integer('total_paise'),
    /** Delivery address, for orders. */
    address: text('address'),
    /** As the customer said it, e.g. "kal shaam 6 baje". */
    preferredTime: text('preferred_time'),
    notes: text('notes'),
    status: text('status', { enum: ['new', 'confirmed', 'completed', 'cancelled'] }).notNull().default('new'),
    source: text('source', { enum: ['ai', 'staff'] }).notNull().default('ai'),
    /** Where it was taken: a WhatsApp chat or a phone call to the voice receptionist. */
    channel: text('channel', { enum: ['whatsapp', 'call'] }).notNull().default('whatsapp'),
    test: boolean('test').notNull().default(false),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex('orders_tenant_number_uq').on(t.tenantId, t.number), index('orders_tenant_idx').on(t.tenantId, t.createdAt)],
);

// ---- Accounts & payment recovery (add-on) ---------------------------------------------------------

/** Someone the business sells to on credit (or buys from). Balance = bills − payments. */
export const parties = pgTable(
  'parties',
  {
    id: id(),
    tenantId: tenantRef(),
    name: text('name').notNull(),
    /** E.164 digits without "+"; reminders need it. */
    phone: text('phone'),
    /** No reminders for this party (asked by the owner, or the party replied STOP). */
    remindersPaused: boolean('reminders_paused').notNull().default(false),
    pausedReason: text('paused_reason'),
    lastRemindedAt: timestamp('last_reminded_at', { withTimezone: true }),
    /** Reminders sent since the balance was last cleared. */
    remindersSent: integer('reminders_sent').notNull().default(0),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex('parties_tenant_name_uq').on(t.tenantId, sql`lower(${t.name})`), index('parties_tenant_phone_idx').on(t.tenantId, t.phone)],
);

/** A bill (money owed to the business) or a payment received against it. */
export const ledgerEntries = pgTable(
  'ledger_entries',
  {
    id: id(),
    tenantId: tenantRef(),
    partyId: uuid('party_id')
      .notNull()
      .references(() => parties.id, { onDelete: 'cascade' }),
    kind: text('kind', { enum: ['bill', 'payment'] }).notNull(),
    amountPaise: integer('amount_paise').notNull(),
    /** Date on the bill or of the payment (India date, YYYY-MM-DD). */
    date: text('date').notNull(),
    billNumber: text('bill_number'),
    note: text('note'),
    source: text('source', { enum: ['whatsapp_photo', 'whatsapp_text', 'dashboard'] }).notNull(),
    /** Who added it: a user id, or null when it came by WhatsApp from the owner's number. */
    createdBy: uuid('created_by'),
    aiGenerationId: uuid('ai_generation_id'),
    createdAt: createdAt(),
  },
  (t) => [index('ledger_entries_party_idx').on(t.partyId, t.date), index('ledger_entries_tenant_idx').on(t.tenantId, t.createdAt)],
);

/** Payment reminder rules, one row per business. */
export const recoverySettings = pgTable('recovery_settings', {
  tenantId: uuid('tenant_id')
    .primaryKey()
    .references(() => tenants.id, { onDelete: 'cascade' }),
  remindersEnabled: boolean('reminders_enabled').notNull().default(false),
  /** First reminder once the oldest unpaid bill is this many days old. */
  firstAfterDays: smallint('first_after_days').notNull().default(7),
  /** Then every this many days. */
  everyDays: smallint('every_days').notNull().default(7),
  /** Stop after this many reminders; the owner follows up personally. */
  maxReminders: smallint('max_reminders').notNull().default(4),
  /** UPI id or payment instructions put in the reminder. */
  paymentInfo: text('payment_info'),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

// ---- AI voice receptionist (add-on) ---------------------------------------------------------------

/** Voice receptionist settings. Business details and the catalogue are shared with the WhatsApp sales agent. */
export const voiceSettings = pgTable('voice_settings', {
  tenantId: uuid('tenant_id')
    .primaryKey()
    .references(() => tenants.id, { onDelete: 'cascade' }),
  enabled: boolean('enabled').notNull().default(false),
  /** The Exotel virtual number (ExoPhone) assigned by platform staff, E.164 digits without "+". */
  exophone: text('exophone').unique(),
  numberRequestedAt: timestamp('number_requested_at', { withTimezone: true }),
  /** First thing the receptionist says. Empty: a greeting with the business name. */
  greeting: text('greeting'),
  voice: text('voice').notNull().default('marin'),
  /** Send the caller a WhatsApp summary after the call. */
  followUp: boolean('follow_up').notNull().default(true),
  /** Callers may ask for a person: the call is then connected to the owner (needs the Exotel flow set up for it). */
  transfer: boolean('transfer').notNull().default(true),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export interface CallTurn {
  role: 'caller' | 'assistant';
  text: string;
}

/** One phone call answered by the receptionist. */
export const calls = pgTable(
  'calls',
  {
    id: id(),
    tenantId: tenantRef(),
    callSid: text('call_sid').notNull().unique(),
    /** E.164 digits without "+". */
    fromPhone: text('from_phone'),
    startedAt: timestamp('started_at', { withTimezone: true }).notNull().defaultNow(),
    endedAt: timestamp('ended_at', { withTimezone: true }),
    durationSec: integer('duration_sec'),
    transcript: jsonb('transcript').$type<CallTurn[]>().notNull().default([]),
    summary: text('summary'),
    /** What came of it. limit: the month's minutes were used up and the call went to the owner. */
    outcome: text('outcome', { enum: ['answered', 'booking', 'message', 'transferred', 'limit', 'failed'] }).notNull().default('answered'),
    /** For a message the caller left for the owner. */
    message: text('message'),
    callerName: text('caller_name'),
    orderId: uuid('order_id'),
    /** The caller asked for a person: the Exotel flow connects the call to the owner next. */
    transferRequested: boolean('transfer_requested').notNull().default(false),
    recordingUrl: text('recording_url'),
    followUpSentAt: timestamp('follow_up_sent_at', { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [index('calls_tenant_idx').on(t.tenantId, t.startedAt)],
);

/** One competitor in a snapshot: a nearby business of the same type, as Google Maps showed it. */
export interface CompetitorEntry {
  placeId: string;
  name: string;
  rating: number | null;
  reviewCount: number;
  /** Straight-line distance from this branch, in metres. */
  distanceM: number;
  mapsUrl: string | null;
  /** This branch itself. */
  isYou: boolean;
}

/**
 * Nearby competitors of a branch, taken at most once a day from Google Maps. Kept over time so the
 * owner can see who is gaining reviews faster, and so Google is asked once a day, not on every visit.
 */
export const competitorSnapshots = pgTable(
  'competitor_snapshots',
  {
    id: id(),
    tenantId: tenantRef(),
    locationId: uuid('location_id')
      .notNull()
      .references(() => locations.id, { onDelete: 'cascade' }),
    /** Google's type for the branch (e.g. "gym", "dental_clinic") used to find look-alikes. */
    placeType: text('place_type'),
    radiusM: integer('radius_m').notNull(),
    entries: jsonb('entries').$type<CompetitorEntry[]>().notNull(),
    takenAt: timestamp('taken_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('competitor_snapshots_loc_idx').on(t.tenantId, t.locationId, t.takenAt)],
);

export const productSchema = {
  businesses,
  locations,
  staff,
  googleConnections,
  reviewRequests,
  funnelVisits,
  feedback,
  reviews,
  reviewReplies,
  monthlyReports,
  salesAgentSettings,
  catalogItems,
  orders,
  parties,
  ledgerEntries,
  recoverySettings,
  voiceSettings,
  calls,
  competitorSnapshots,
};
