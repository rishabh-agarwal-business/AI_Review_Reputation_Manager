import { columns, tenants } from '@platform/core';
import { index, pgTable, text, timestamp, uniqueIndex, uuid, boolean } from 'drizzle-orm/pg-core';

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
  onboardingCompletedAt: timestamp('onboarding_completed_at', { withTimezone: true }),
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

export const productSchema = { businesses, locations, staff, googleConnections };
