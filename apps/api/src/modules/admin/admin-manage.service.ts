import { BadRequestException, ConflictException, ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  AdminService,
  AuthService,
  BILLING_OPTIONS,
  BillingOptions,
  BillingService,
  Database,
  InjectDb,
  memberships,
  sessions,
  subscriptions,
  tenants,
  uniqueSlug,
  users,
} from '@platform/core';
import * as argon2 from 'argon2';
import { randomBytes } from 'node:crypto';
import { and, eq, gt, isNull, sql, SQL } from 'drizzle-orm';
import { businesses, locations } from '../../db';
import { isoRows } from './rows';
import { PlacesClient } from '../places/places.client';

type Row = Record<string, unknown>;
const num = (v: unknown) => (v == null ? 0 : Number(v));

export type BusinessFilter = 'all' | 'trial' | 'paying' | 'complimentary' | 'past_due' | 'lapsed' | 'suspended' | 'test' | 'unverified';
export type UserFilter = 'all' | 'admins' | 'blocked' | 'no_business';

/** How long the "set your password" link for an account made by an admin stays valid. */
const SETUP_LINK_DAYS = 7;

export interface CreateBusinessByAdmin {
  name: string;
  category: string;
  city: string;
  address?: string;
  googleReviewUrl?: string;
  ownerWhatsapp: string;
  gstin?: string;
  owner?: { name: string; email: string };
  /** The business as found on Google Maps: the main proof that it is real. */
  googlePlaceId?: string;
  /** How the admin checked it, when it isn't on Google Maps (e.g. "Visited the shop, saw the GST certificate"). */
  verificationNote?: string;
}

const PLAN_STATE = sql.raw(`case
  when t.status = 'suspended' then 'suspended'
  when s.tenant_id is null then 'none'
  when s.status in ('active','past_due') and s.gateway_subscription_id is null
       and (s.current_period_end is null or s.current_period_end > now()) then 'complimentary'
  when s.status = 'past_due' then 'past_due'
  when s.status = 'active' and s.gateway_subscription_id is not null then 'paying'
  when s.status in ('trialing','pending') and s.trial_ends_at > now() then 'trial'
  else 'lapsed' end`);

/** Platform-staff management of businesses and people. Every change is written to the audit log. */
@Injectable()
export class AdminManageService {
  constructor(
    @InjectDb() private readonly db: Database,
    private readonly admin: AdminService,
    private readonly auth: AuthService,
    private readonly config: ConfigService,
    @Inject(BILLING_OPTIONS) private readonly billing: BillingOptions,
    private readonly billingService: BillingService,
    private readonly places: PlacesClient,
  ) {}

  private async rows<T extends Row = Row>(q: SQL): Promise<T[]> {
    return isoRows((await this.db.execute<T>(q)).rows as T[]);
  }

  // ---------- Businesses ----------

  async listBusinesses(q: { search?: string; filter: BusinessFilter; page: number; pageSize: number }) {
    const like = q.search ? `%${q.search}%` : null;
    const where = sql`where true
      ${like ? sql`and (t.name ilike ${like} or b.city ilike ${like} or exists (select 1 from memberships m join users u on u.id = m.user_id where m.tenant_id = t.id and (u.email ilike ${like} or u.name ilike ${like} or u.phone ilike ${like})))` : sql``}
      ${
        q.filter === 'test'
          ? sql`and t.is_test`
          : q.filter === 'all'
            ? sql``
            : q.filter === 'unverified'
              ? sql`and b.verified_at is null`
              : sql`and not t.is_test and ${PLAN_STATE} = ${q.filter}`
      }`;
    const from = sql`from tenants t left join subscriptions s on s.tenant_id = t.id left join businesses b on b.tenant_id = t.id`;
    const [items, [total]] = await Promise.all([
      this.rows(sql`
        select t.id, t.name, t.status, t.is_test, t.created_at, b.category, b.city, b.onboarding_completed_at, b.verified_at, b.verification_requested_at,
          s.plan, s.status as sub_status, s.interval, s.quantity, s.trial_ends_at, s.current_period_end, ${PLAN_STATE} as state,
          (select u.email from memberships m join users u on u.id = m.user_id where m.tenant_id = t.id and m.role = 'owner' order by m.created_at limit 1) as owner_email,
          (select u.name from memberships m join users u on u.id = m.user_id where m.tenant_id = t.id and m.role = 'owner' order by m.created_at limit 1) as owner_name,
          (select count(*) from locations l where l.tenant_id = t.id)::int as branches,
          (select count(*) from review_requests q where q.tenant_id = t.id and q.created_at > now() - interval '30 days')::int as requests_30d,
          (select count(*) from reviews r where r.tenant_id = t.id)::int as reviews,
          (select max(q.created_at) from review_requests q where q.tenant_id = t.id) as last_request_at
        ${from} ${where}
        order by t.created_at desc limit ${q.pageSize} offset ${(q.page - 1) * q.pageSize}`),
      this.rows(sql`select count(*)::int as n ${from} ${where}`),
    ]);
    return {
      items: items.map((r) => ({
        id: String(r.id),
        name: String(r.name),
        status: r.status as 'active' | 'suspended',
        isTest: !!r.is_test,
        createdAt: r.created_at,
        category: r.category as string | null,
        city: r.city as string | null,
        onboarded: !!r.onboarding_completed_at,
        verified: !!r.verified_at,
        verificationRequested: !r.verified_at && !!r.verification_requested_at,
        plan: r.plan as string | null,
        planName: r.plan ? (this.billing.plans[String(r.plan)]?.name ?? String(r.plan)) : null,
        subscriptionStatus: r.sub_status as string | null,
        state: String(r.state) as BusinessFilter | 'none',
        trialEndsAt: r.trial_ends_at,
        currentPeriodEnd: r.current_period_end,
        ownerEmail: r.owner_email as string | null,
        ownerName: r.owner_name as string | null,
        branches: num(r.branches),
        requests30d: num(r.requests_30d),
        reviews: num(r.reviews),
        lastRequestAt: r.last_request_at,
      })),
      total: num(total?.n),
      page: q.page,
      pageSize: q.pageSize,
    };
  }

  async business(id: string) {
    const [t] = await this.rows(sql`
      select t.*, b.category, b.city, b.owner_whatsapp, b.gstin, b.logo_url, b.reply_tone, b.reply_language, b.auto_reply_positive,
        b.onboarding_completed_at, b.verified_at, b.verified_by, b.verification_note, b.verification_requested_at, b.verification_request_note,
        ${PLAN_STATE} as state,
        s.plan, s.status as sub_status, s.interval, s.quantity, s.trial_ends_at, s.current_period_start, s.current_period_end,
        s.cancel_at_period_end, s.gateway_subscription_id,
        g.google_email, g.status as google_status, g.last_error as google_error
      from tenants t left join businesses b on b.tenant_id = t.id left join subscriptions s on s.tenant_id = t.id
      left join google_connections g on g.tenant_id = t.id where t.id = ${id}`);
    if (!t) throw new NotFoundException('Business not found');

    const [members, branches, staffRows, [stats], invoiceRows, failures] = await Promise.all([
      this.rows(sql`select u.id, u.name, u.email, u.phone, u.last_login_at, u.blocked_at, m.role, m.created_at as joined_at
        from memberships m join users u on u.id = m.user_id where m.tenant_id = ${id} order by m.created_at`),
      this.rows(sql`select l.id, l.name, l.address, l.slug, l.google_location_name, l.google_review_url, l.google_rating, l.google_review_count,
          l.reviews_synced_at, l.sync_error,
          (select count(*) from reviews r where r.location_id = l.id)::int as reviews,
          (select count(*) from review_requests q where q.location_id = l.id)::int as requests
        from locations l where l.tenant_id = ${id} order by l.created_at`),
      this.rows(sql`select id, name, phone, active from staff where tenant_id = ${id} order by created_at`),
      this.rows(sql`select
          (select count(*) from review_requests where tenant_id = ${id})::int as requests,
          (select count(*) from review_requests where tenant_id = ${id} and created_at > now() - interval '30 days')::int as requests_30d,
          (select count(*) from review_requests where tenant_id = ${id} and status in ('reviewed'))::int as went_to_google,
          (select count(*) from reviews where tenant_id = ${id})::int as reviews,
          (select round(avg(rating)::numeric, 2) from reviews where tenant_id = ${id})::float as avg_rating,
          (select count(*) from reviews where tenant_id = ${id} and replied_at is not null)::int as replied,
          (select count(*) from feedback where tenant_id = ${id} and status = 'new')::int as open_feedback,
          (select count(*) from feedback where tenant_id = ${id})::int as feedback,
          (select count(*) from outbound_messages where tenant_id = ${id} and created_at > now() - interval '30 days')::int as messages_30d,
          (select count(*) from outbound_messages where tenant_id = ${id} and created_at > now() - interval '30 days' and status = 'failed')::int as failed_30d,
          (select count(*) from ai_generations where tenant_id = ${id} and created_at > now() - interval '30 days')::int as ai_30d,
          (select count(*) from monthly_reports where tenant_id = ${id})::int as reports,
          (select coalesce(sum(total),0) from invoices where tenant_id = ${id})::bigint as paid_total`),
      this.rows(sql`select id, number, description, total, issued_at from invoices where tenant_id = ${id} order by issued_at desc limit 10`),
      this.rows(sql`select id, template, channel, "to", error, created_at from outbound_messages
        where tenant_id = ${id} and status = 'failed' order by created_at desc limit 8`),
    ]);
    const audit = await this.admin.auditLog(id, { page: 1, pageSize: 20 });

    return {
      id: String(t.id),
      name: String(t.name),
      slug: String(t.slug),
      status: t.status as 'active' | 'suspended',
      isTest: !!t.is_test,
      createdAt: t.created_at,
      profile: {
        category: t.category as string | null,
        city: t.city as string | null,
        ownerWhatsapp: t.owner_whatsapp as string | null,
        gstin: t.gstin as string | null,
        logoUrl: t.logo_url as string | null,
        replyTone: t.reply_tone as string | null,
        replyLanguage: t.reply_language as string | null,
        autoReplyPositive: !!t.auto_reply_positive,
        onboardedAt: t.onboarding_completed_at,
      },
      verification: {
        verifiedAt: t.verified_at as string | null,
        verifiedBy: t.verified_by as string | null,
        note: t.verification_note as string | null,
        requestedAt: t.verification_requested_at as string | null,
        requestNote: t.verification_request_note as string | null,
      },
      subscription: t.plan
        ? {
            plan: String(t.plan),
            planName: this.billing.plans[String(t.plan)]?.name ?? String(t.plan),
            status: String(t.sub_status),
            state: String(t.state),
            interval: String(t.interval),
            quantity: num(t.quantity),
            trialEndsAt: t.trial_ends_at,
            currentPeriodStart: t.current_period_start,
            currentPeriodEnd: t.current_period_end,
            cancelAtPeriodEnd: !!t.cancel_at_period_end,
            gatewaySubscriptionId: t.gateway_subscription_id as string | null,
          }
        : null,
      google: t.google_status ? { email: t.google_email as string | null, status: String(t.google_status), error: t.google_error as string | null } : null,
      members: members.map((m) => ({
        id: String(m.id),
        name: String(m.name),
        email: String(m.email),
        phone: m.phone as string | null,
        role: String(m.role),
        lastLoginAt: m.last_login_at,
        blocked: !!m.blocked_at,
        joinedAt: m.joined_at,
      })),
      branches: branches.map((b) => ({
        id: String(b.id),
        name: String(b.name),
        address: b.address as string | null,
        slug: String(b.slug),
        googleLinked: !!b.google_location_name,
        googleReviewUrl: b.google_review_url as string | null,
        googleRating: b.google_rating as number | null,
        googleReviewCount: b.google_review_count as number | null,
        syncedAt: b.reviews_synced_at,
        syncError: b.sync_error as string | null,
        reviews: num(b.reviews),
        requests: num(b.requests),
      })),
      staff: staffRows.map((s) => ({ id: String(s.id), name: String(s.name), phone: s.phone as string | null, active: !!s.active })),
      stats: {
        requests: num(stats?.requests),
        requests30d: num(stats?.requests_30d),
        wentToGoogle: num(stats?.went_to_google),
        reviews: num(stats?.reviews),
        avgRating: stats?.avg_rating == null ? null : Number(stats.avg_rating),
        replied: num(stats?.replied),
        openFeedback: num(stats?.open_feedback),
        feedback: num(stats?.feedback),
        messages30d: num(stats?.messages_30d),
        failed30d: num(stats?.failed_30d),
        ai30d: num(stats?.ai_30d),
        reports: num(stats?.reports),
        paidTotalPaise: num(stats?.paid_total),
      },
      invoices: invoiceRows.map((i) => ({ id: String(i.id), number: String(i.number), description: String(i.description), totalPaise: num(i.total), issuedAt: i.issued_at })),
      failedMessages: failures.map((f) => ({ id: String(f.id), template: String(f.template), channel: f.channel as string | null, to: String(f.to), error: f.error as string | null, createdAt: f.created_at })),
      audit: audit.items,
    };
  }

  async updateBusiness(actor: string, id: string, patch: { name?: string; category?: string; city?: string; ownerWhatsapp?: string; gstin?: string | null }) {
    const { name, ...profile } = patch;
    const [t] = await this.db.select({ id: tenants.id }).from(tenants).where(eq(tenants.id, id)).limit(1);
    if (!t) throw new NotFoundException('Business not found');
    if (name) await this.db.update(tenants).set({ name }).where(eq(tenants.id, id));
    if (Object.keys(profile).length) await this.db.update(businesses).set(profile).where(eq(businesses.tenantId, id));
    await this.admin.audit(actor, id, 'business.update', patch);
  }

  /** Gives a plan (and any add-ons) without payment, for `days` days (no Cashfree subscription). */
  async grantPlan(actor: string, id: string, input: { plan: string; interval: 'monthly' | 'yearly'; quantity: number; days: number; note?: string; addons?: string[] }) {
    if (!this.billing.plans[input.plan]) throw new BadRequestException('Unknown plan');
    const addons = [...new Set(input.addons ?? [])];
    for (const a of addons) if (!this.billing.addons?.[a]) throw new BadRequestException(`Unknown add-on "${a}"`);
    const [s] = await this.db.select().from(subscriptions).where(eq(subscriptions.tenantId, id)).limit(1);
    if (s?.gatewaySubscriptionId && ['active', 'past_due', 'pending'].includes(s.status)) {
      throw new ConflictException('This business pays through Cashfree. Cancel that subscription before giving a free plan.');
    }
    const now = new Date();
    const values = {
      plan: input.plan,
      interval: input.interval,
      quantity: input.quantity,
      addons,
      status: 'active' as const,
      currentPeriodStart: now,
      currentPeriodEnd: new Date(now.getTime() + input.days * 86_400_000),
      cancelAtPeriodEnd: false,
      gatewaySubscriptionId: null,
    };
    if (s) await this.db.update(subscriptions).set(values).where(eq(subscriptions.tenantId, id));
    else await this.db.insert(subscriptions).values({ tenantId: id, ...values });
    await this.admin.audit(actor, id, 'plan.grant', { ...input, until: values.currentPeriodEnd });
  }

  /** Ends a free plan now. */
  async endPlan(actor: string, id: string) {
    const [s] = await this.db.select().from(subscriptions).where(eq(subscriptions.tenantId, id)).limit(1);
    if (!s) throw new NotFoundException('No plan to end');
    if (s.gatewaySubscriptionId && ['active', 'past_due'].includes(s.status)) {
      throw new ConflictException('This is a paid Cashfree subscription. Cancel it in the Cashfree dashboard, or ask the owner to cancel from Billing.');
    }
    await this.db.update(subscriptions).set({ status: 'expired', currentPeriodEnd: new Date(), trialEndsAt: new Date() }).where(eq(subscriptions.tenantId, id));
    await this.admin.audit(actor, id, 'plan.end');
  }

  /** Approves (or withdraws) a business as really run by its account, with how staff checked it. */
  async setVerified(actor: string, id: string, input: { verified: boolean; note?: string }) {
    const set = input.verified
      ? { verifiedAt: new Date(), verifiedBy: 'admin' as const, verificationNote: input.note?.trim() || 'Approved by staff' }
      : { verifiedAt: null, verifiedBy: null, verificationNote: input.note?.trim() || null, verificationRequestedAt: null };
    const rows = await this.db.update(businesses).set(set).where(eq(businesses.tenantId, id)).returning({ id: businesses.tenantId });
    if (!rows.length) throw new NotFoundException('Business not found');
    await this.admin.audit(actor, id, input.verified ? 'business.verify' : 'business.unverify', { note: input.note ?? null });
  }

  async setTest(actor: string, id: string, isTest: boolean) {
    await this.db.update(tenants).set({ isTest }).where(eq(tenants.id, id));
    await this.admin.audit(actor, id, isTest ? 'business.mark_test' : 'business.unmark_test');
  }

  /**
   * Adds someone to a business. If they have no account yet and a name is given, one is made for them
   * and a link to set their password comes back, to send them on WhatsApp.
   */
  async addMember(actor: string, id: string, input: { email: string; name?: string; role: 'owner' | 'admin' | 'manager' }) {
    const person = await this.findOrCreatePerson(input.email, input.name);
    const [exists] = await this.db.select({ id: memberships.id }).from(memberships).where(and(eq(memberships.tenantId, id), eq(memberships.userId, person.id))).limit(1);
    if (exists) await this.db.update(memberships).set({ role: input.role }).where(eq(memberships.id, exists.id));
    else await this.db.insert(memberships).values({ tenantId: id, userId: person.id, role: input.role });
    await this.admin.audit(actor, id, 'member.add', { email: input.email, role: input.role, userId: person.id, newAccount: person.created });
    return { created: person.created, setupLink: person.setupLink };
  }

  /**
   * Sets up a business for someone who can't do it themselves: the business, its first branch and a
   * 14-day trial. The owner's login is optional; without it the business runs from the admin console
   * and the owner still gets alerts on WhatsApp.
   */
  async createBusiness(actor: string, input: CreateBusinessByAdmin) {
    // Every business added for someone must be checked: found on Google Maps, or vouched for in a note.
    let place: Awaited<ReturnType<PlacesClient['get']>> = null;
    if (input.googlePlaceId) {
      place = await this.places.get(input.googlePlaceId);
      if (!place) throw new BadRequestException('Couldn’t confirm that Google Maps listing. Search again, or say how you checked the business.');
      if (place.status === 'CLOSED_PERMANENTLY') throw new BadRequestException('Google Maps shows this business as permanently closed.');
    } else if (!input.verificationNote || input.verificationNote.trim().length < 10) {
      throw new BadRequestException('Pick the business on Google Maps, or say how you checked that it is real.');
    }
    const verification = place
      ? { method: 'google_maps', placeId: place.placeId, mapsName: place.name, rating: place.rating, reviewCount: place.reviewCount, status: place.status }
      : { method: 'manual', note: input.verificationNote!.trim() };

    const person = input.owner ? await this.findOrCreatePerson(input.owner.email, input.owner.name) : null;
    const tenant = await this.db.transaction(async (tx) => {
      const [t] = await tx.insert(tenants).values({ name: input.name, slug: uniqueSlug(input.name) }).returning();
      await tx.insert(businesses).values({
        tenantId: t!.id,
        category: input.category,
        city: input.city,
        ownerWhatsapp: input.ownerWhatsapp,
        gstin: input.gstin,
        // Added by staff after the Google Maps or written check below, so it is verified from the start.
        verifiedAt: new Date(),
        verifiedBy: 'admin',
        verificationNote: place ? `Found on Google Maps: ${place.name}` : `Checked by staff: ${input.verificationNote!.trim()}`,
      });
      await tx.insert(locations).values({
        tenantId: t!.id,
        name: input.name,
        address: input.address || place?.address || input.city,
        googleReviewUrl: input.googleReviewUrl || place?.reviewUrl,
        googlePlaceId: place?.placeId,
        slug: uniqueSlug(input.name),
      });
      if (person) await tx.insert(memberships).values({ tenantId: t!.id, userId: person.id, role: 'owner' });
      await this.billingService.startTrial(t!.id, tx);
      return t!;
    });
    await this.admin.audit(actor, tenant.id, 'business.create', { name: input.name, ownerEmail: input.owner?.email ?? null, newAccount: !!person?.created, verification });
    return { id: tenant.id, ownerCreated: !!person?.created, setupLink: person?.setupLink ?? null };
  }

  /** Google Maps search for the "Add business" check. */
  async searchPlaces(q: string) {
    if (!this.places.configured) return { configured: false, results: [] };
    return { configured: true, results: await this.places.search(q) };
  }

  /** An existing account by email, or a new one with an unguessable password and a link to choose their own. */
  private async findOrCreatePerson(email: string, name?: string) {
    const lower = email.trim().toLowerCase();
    const [u] = await this.db.select({ id: users.id }).from(users).where(eq(users.email, lower)).limit(1);
    if (u) return { id: u.id, created: false, setupLink: null as string | null };
    if (!name?.trim()) throw new NotFoundException('No account with that email. Add their name and one will be made for them.');
    const passwordHash = await argon2.hash(randomBytes(24).toString('base64url'), { type: argon2.argon2id });
    const [created] = await this.db.insert(users).values({ name: name.trim(), email: lower, passwordHash }).returning();
    const token = this.auth.passwordResetToken(created!, SETUP_LINK_DAYS * 86_400);
    const setupLink = `${this.config.get('WEB_URL')}/reset-password?welcome=1&token=${encodeURIComponent(token)}`;
    return { id: created!.id, created: true, setupLink };
  }

  async removeMember(actor: string, id: string, userId: string) {
    const rows = await this.db.delete(memberships).where(and(eq(memberships.tenantId, id), eq(memberships.userId, userId))).returning({ id: memberships.id });
    if (!rows.length) throw new NotFoundException('Not a member');
    await this.admin.audit(actor, id, 'member.remove', { userId });
  }

  /** Deletes a business and everything in it. The people keep their accounts. */
  async deleteBusiness(actor: string, id: string, confirmName: string) {
    const [t] = await this.db.select({ name: tenants.name, slug: tenants.slug }).from(tenants).where(eq(tenants.id, id)).limit(1);
    if (!t) throw new NotFoundException('Business not found');
    if (t.name.trim() !== confirmName.trim()) throw new BadRequestException('Type the business name exactly to confirm');
    await this.db.delete(tenants).where(eq(tenants.id, id));
    await this.admin.audit(actor, null, 'business.delete', { tenantId: id, name: t.name, slug: t.slug });
  }

  // ---------- People ----------

  async listUsers(q: { search?: string; filter: UserFilter; page: number; pageSize: number }) {
    const like = q.search ? `%${q.search}%` : null;
    const where = sql`where true
      ${like ? sql`and (u.email ilike ${like} or u.name ilike ${like} or u.phone ilike ${like})` : sql``}
      ${q.filter === 'admins' ? sql`and u.is_platform_admin` : q.filter === 'blocked' ? sql`and u.blocked_at is not null` : q.filter === 'no_business' ? sql`and not exists (select 1 from memberships m where m.user_id = u.id)` : sql``}`;
    const [items, [total]] = await Promise.all([
      this.rows(sql`select u.id, u.name, u.email, u.phone, u.is_platform_admin, u.blocked_at, u.last_login_at, u.created_at,
          (select count(*) from memberships m where m.user_id = u.id)::int as businesses,
          (select t.name from memberships m join tenants t on t.id = m.tenant_id where m.user_id = u.id order by m.created_at limit 1) as first_business,
          (select t.id from memberships m join tenants t on t.id = m.tenant_id where m.user_id = u.id order by m.created_at limit 1) as first_business_id,
          (select count(*) from sessions s where s.user_id = u.id and s.revoked_at is null and s.expires_at > now())::int as sessions
        from users u ${where} order by u.created_at desc limit ${q.pageSize} offset ${(q.page - 1) * q.pageSize}`),
      this.rows(sql`select count(*)::int as n from users u ${where}`),
    ]);
    return {
      items: items.map((u) => ({
        id: String(u.id),
        name: String(u.name),
        email: String(u.email),
        phone: u.phone as string | null,
        isPlatformAdmin: !!u.is_platform_admin,
        blocked: !!u.blocked_at,
        lastLoginAt: u.last_login_at,
        createdAt: u.created_at,
        businesses: num(u.businesses),
        firstBusiness: u.first_business as string | null,
        firstBusinessId: u.first_business_id as string | null,
        sessions: num(u.sessions),
      })),
      total: num(total?.n),
      page: q.page,
      pageSize: q.pageSize,
    };
  }

  async user(id: string) {
    const [u] = await this.db.select().from(users).where(eq(users.id, id)).limit(1);
    if (!u) throw new NotFoundException('User not found');
    const [ms, activeSessions, audit] = await Promise.all([
      this.rows(sql`select t.id, t.name, t.status, t.is_test, m.role, m.created_at, ${PLAN_STATE} as state
        from memberships m join tenants t on t.id = m.tenant_id left join subscriptions s on s.tenant_id = t.id
        where m.user_id = ${id} order by m.created_at`),
      this.db
        .select({ id: sessions.id, createdAt: sessions.createdAt, userAgent: sessions.userAgent, ip: sessions.ip, activeTenantId: sessions.activeTenantId })
        .from(sessions)
        .where(and(eq(sessions.userId, id), isNull(sessions.revokedAt), gt(sessions.expiresAt, new Date())))
        .orderBy(sql`${sessions.createdAt} desc`)
        .limit(20),
      this.rows(sql`select a.action, a.meta, a.created_at, actor.email as actor, t.name as business from audit_logs a
        left join users actor on actor.id = a.actor_user_id left join tenants t on t.id = a.tenant_id
        where a.meta->>'userId' = ${id} or a.actor_user_id = ${id} order by a.created_at desc limit 25`),
    ]);
    return {
      id: u.id,
      name: u.name,
      email: u.email,
      phone: u.phone,
      isPlatformAdmin: u.isPlatformAdmin,
      blockedAt: u.blockedAt,
      lastLoginAt: u.lastLoginAt,
      createdAt: u.createdAt,
      memberships: ms.map((m) => ({ tenantId: String(m.id), name: String(m.name), status: String(m.status), isTest: !!m.is_test, role: String(m.role), state: String(m.state), joinedAt: m.created_at })),
      sessions: activeSessions,
      audit: audit.map((a) => ({ action: String(a.action), meta: a.meta, createdAt: a.created_at, actor: a.actor as string | null, business: a.business as string | null })),
    };
  }

  private async userOr404(id: string) {
    const [u] = await this.db.select().from(users).where(eq(users.id, id)).limit(1);
    if (!u) throw new NotFoundException('User not found');
    return u;
  }

  async updateUser(actor: string, id: string, patch: { name?: string; email?: string; phone?: string | null; isPlatformAdmin?: boolean }) {
    await this.userOr404(id);
    if (actor === id && patch.isPlatformAdmin === false) throw new ForbiddenException('You can’t remove your own admin access');
    if (patch.email) {
      const email = patch.email.toLowerCase();
      const [other] = await this.db.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
      if (other && other.id !== id) throw new ConflictException('Another account already uses this email');
      patch.email = email;
    }
    await this.db.update(users).set(patch).where(eq(users.id, id));
    // Admin rights travel inside access tokens: sign them out so the change applies right away.
    if (patch.isPlatformAdmin !== undefined && actor !== id) await this.auth.revokeAll(id);
    await this.admin.audit(actor, null, 'user.update', { userId: id, ...patch });
  }

  async setBlocked(actor: string, id: string, blocked: boolean, reason?: string) {
    if (actor === id) throw new ForbiddenException('You can’t block yourself');
    await this.userOr404(id);
    await this.db.update(users).set({ blockedAt: blocked ? new Date() : null }).where(eq(users.id, id));
    if (blocked) await this.auth.revokeAll(id);
    await this.admin.audit(actor, null, blocked ? 'user.block' : 'user.unblock', { userId: id, reason });
  }

  async revokeSessions(actor: string, id: string) {
    await this.userOr404(id);
    await this.auth.revokeAll(id);
    await this.admin.audit(actor, null, 'user.sessions_revoke', { userId: id });
  }

  /** A password reset link to share with the person (valid 30 minutes, single use). */
  async passwordResetLink(actor: string, id: string) {
    const u = await this.userOr404(id);
    const link = `${this.config.get('WEB_URL')}/reset-password?token=${encodeURIComponent(this.auth.passwordResetToken(u))}`;
    await this.admin.audit(actor, null, 'user.password_reset_link', { userId: id });
    return { link, expiresInMinutes: 30 };
  }

  /** Deletes a person. Businesses where they were the only member go too, if asked. */
  async deleteUser(actor: string, id: string, alsoSoleBusinesses: boolean) {
    if (actor === id) throw new ForbiddenException('You can’t delete your own account here');
    const u = await this.userOr404(id);
    const sole = await this.rows<{ id: string; name: string }>(sql`select t.id, t.name from memberships m join tenants t on t.id = m.tenant_id
      where m.user_id = ${id} and (select count(*) from memberships m2 where m2.tenant_id = t.id) = 1`);
    if (sole.length && !alsoSoleBusinesses) {
      throw new ConflictException(`They are the only member of ${sole.map((s) => s.name).join(', ')}. Delete those businesses too, or add another owner first.`);
    }
    await this.db.transaction(async (tx) => {
      for (const s of sole) await tx.delete(tenants).where(eq(tenants.id, s.id));
      await tx.delete(users).where(eq(users.id, id));
    });
    await this.admin.audit(actor, null, 'user.delete', { userId: id, email: u.email, deletedBusinesses: sole.map((s) => s.name) });
  }

  // ---------- Audit ----------

  async audit(q: { action?: string; page: number; pageSize: number }) {
    const where = q.action ? sql`where a.action like ${`${q.action}%`}` : sql``;
    const [items, [total]] = await Promise.all([
      this.rows(sql`select a.id, a.action, a.meta, a.created_at, actor.email as actor, t.id as tenant_id, t.name as business
        from audit_logs a left join users actor on actor.id = a.actor_user_id left join tenants t on t.id = a.tenant_id
        ${where} order by a.created_at desc limit ${q.pageSize} offset ${(q.page - 1) * q.pageSize}`),
      this.rows(sql`select count(*)::int as n from audit_logs a ${where}`),
    ]);
    return {
      items: items.map((a) => ({
        id: String(a.id),
        action: String(a.action),
        meta: a.meta,
        createdAt: a.created_at,
        actor: a.actor as string | null,
        tenantId: a.tenant_id as string | null,
        business: a.business as string | null,
      })),
      total: num(total?.n),
      page: q.page,
      pageSize: q.pageSize,
    };
  }
}
