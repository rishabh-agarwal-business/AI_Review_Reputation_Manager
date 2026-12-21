import { ADDONS } from '../../billing/plans';
import { Injectable, Logger } from '@nestjs/common';
import {
  AdminService,
  aiGenerations,
  CryptoService,
  auditLogs,
  billingProfiles,
  Database,
  InjectDb,
  invoices,
  memberships,
  outboundMessages,
  subscriptions,
  tenants,
  users,
} from '@platform/core';
import * as argon2 from 'argon2';
import { and, eq, inArray, like, or } from 'drizzle-orm';
import { randomBytes, randomInt, randomUUID } from 'node:crypto';
import {
  businesses,
  CompetitorEntry,
  competitorSnapshots,
  feedback,
  funnelVisits,
  locations,
  monthlyReports,
  ReportStats,
  reviewReplies,
  reviewRequests,
  reviews,
  staff,
} from '../../db';
import { SMOKE_EMAIL, SMOKE_REVIEW_PREFIX } from './smoke';
import { seedAddons } from './smoke-seed-addons';

const DAYS = 180;
const FIRST = ['Neha', 'Amit', 'Pooja', 'Rahul', 'Kavita', 'Sanjay', 'Priya', 'Vikas', 'Anjali', 'Deepak', 'Ritu', 'Manoj', 'Sunita', 'Arjun', 'Meera', 'Karan', 'Shalini', 'Rohit', 'Ayesha', 'Gurpreet', 'Farhan', 'Lata', 'Naveen', 'Divya'];
const LAST = ['Rawat', 'Joshi', 'Bisht', 'Negi', 'Sharma', 'Pant', 'Arora', 'Rana', 'Mehra', 'Bhatt', 'Saxena', 'Tiwari', 'Singh', 'Khan', 'Verma', 'Gupta'];
const STAFF = ['Pooja', 'Ravi', 'Simran', 'Imran', 'Kiran'];
const BRANCHES = [
  { name: 'Sharma Dental Care, Civil Lines', address: 'Civil Lines, Rudrapur' },
  { name: 'Sharma Dental Care, Kashipur Road', address: 'Kashipur Road, Rudrapur' },
  { name: 'Sharma Dental Care, Haldwani', address: 'Nainital Road, Haldwani' },
];

type Lang = 'en' | 'hi' | 'hinglish';
interface Text {
  text: string;
  topics: string[];
  lang: Lang;
}
const POSITIVE: Text[] = [
  { text: 'Dr. Sharma explained the whole root canal step by step. Painless and quick. Highly recommended!', topics: ['doctor', 'treatment'], lang: 'en' },
  { text: 'Very clean clinic and the staff at reception were really polite. Got my appointment on time.', topics: ['cleanliness', 'staff', 'wait_time'], lang: 'en' },
  { text: 'Bahut accha experience raha. {staff} ne sab achhe se samjhaya, bilkul dard nahi hua.', topics: ['staff', 'treatment'], lang: 'hinglish' },
  { text: 'डॉक्टर साहब बहुत अच्छे हैं, इलाज से पूरी तरह संतुष्ट हूँ। स्टाफ भी मददगार है।', topics: ['doctor', 'staff'], lang: 'hi' },
  { text: 'Charges are reasonable and the quality of work is excellent. My braces look great.', topics: ['price', 'quality'], lang: 'en' },
  { text: 'Kids-friendly dentist! My 7 year old was scared but {staff} made him laugh the whole time.', topics: ['staff', 'kids'], lang: 'en' },
  { text: 'Best dental clinic in Rudrapur. Modern equipment and no waiting.', topics: ['equipment', 'wait_time'], lang: 'en' },
  { text: 'Teeth cleaning ke baad bahut fresh feel ho raha hai. Thank you team!', topics: ['treatment'], lang: 'hinglish' },
  { text: 'Online appointment and WhatsApp reminder made it super easy. Smooth experience.', topics: ['booking'], lang: 'en' },
  { text: 'समय पर इलाज हुआ और फीस भी ठीक है। धन्यवाद।', topics: ['wait_time', 'price'], lang: 'hi' },
];
const NEUTRAL: Text[] = [
  { text: 'Treatment was fine but parking near the clinic is a big problem.', topics: ['location'], lang: 'en' },
  { text: 'Doctor accha hai par Sunday ko clinic band rehta hai, thoda mushkil hota hai.', topics: ['timings'], lang: 'hinglish' },
  { text: 'Okay experience. Had to wait 20 minutes past my slot.', topics: ['wait_time'], lang: 'en' },
];
const NEGATIVE: Text[] = [
  { text: 'Waited almost an hour even with an appointment. Nobody told us anything.', topics: ['wait_time', 'communication'], lang: 'en' },
  { text: 'Receptionist was rude on the phone when I asked about the bill.', topics: ['staff', 'communication'], lang: 'en' },
  { text: 'Bahut mehenga hai, bill mein extra charges jod diye bina bataye.', topics: ['price'], lang: 'hinglish' },
  { text: 'फिलिंग दो हफ्ते में निकल गई। दोबारा आना पड़ा।', topics: ['quality'], lang: 'hi' },
  { text: 'AC was not working and the waiting area was very crowded.', topics: ['cleanliness', 'comfort'], lang: 'en' },
];
const FEEDBACK_MESSAGES = [
  'Doctor was good but I waited 45 minutes. Please manage appointments better.',
  'Bill was higher than what was told on call.',
  'Reception staff could be more polite with elderly patients.',
  'Clinic was crowded and there was no place to sit.',
  'Mujhe report WhatsApp pe chahiye thi, nahi mili.',
];
const REPLY: Record<'positive' | 'neutral' | 'negative', Record<Lang, string>> = {
  positive: {
    en: 'Thank you so much, {name}! We are glad the visit went well. See you at your next check-up. — Team Sharma Dental Care',
    hinglish: 'Thank you {name} ji! Aapka bharosa hamare liye bahut maayne rakhta hai. Next check-up pe milte hain. — Team Sharma Dental Care',
    hi: 'धन्यवाद {name} जी! आपकी बातें हमारे पूरे स्टाफ़ के लिए खुशी की बात हैं। — टीम शर्मा डेंटल केयर',
  },
  neutral: {
    en: 'Thanks for the honest feedback, {name}. We are working on it and hope to make your next visit smoother. — Team Sharma Dental Care',
    hinglish: 'Feedback ke liye shukriya {name} ji. Hum is par kaam kar rahe hain. — Team Sharma Dental Care',
    hi: 'आपके सुझाव के लिए धन्यवाद {name} जी। हम इसे बेहतर करेंगे। — टीम शर्मा डेंटल केयर',
  },
  negative: {
    en: 'We are sorry about this, {name}. This is not the experience we want for anyone. Please call us on 98XXXXXX10 so we can make it right. — Dr. Sharma',
    hinglish: 'Sorry {name} ji, aapko pareshani hui. Kripya humein call karein, hum ise theek karenge. — Dr. Sharma',
    hi: 'क्षमा करें {name} जी, आपको असुविधा हुई। कृपया हमें कॉल करें, हम इसे ठीक करेंगे। — डॉ. शर्मा',
  },
};

const pick = <T>(a: readonly T[]): T => a[randomInt(a.length)]!;
const chance = (p: number) => Math.random() < p;
const token = (n = 9) => randomBytes(n).toString('base64url');
/** A moment on day `daysAgo` during clinic hours (10am to 8pm India time). */
function at(daysAgo: number) {
  const d = new Date(Date.now() - daysAgo * 86_400_000);
  const ist = new Date(d.getTime() + 330 * 60_000);
  ist.setUTCHours(10 + randomInt(10), randomInt(60), randomInt(60), 0);
  const t = new Date(ist.getTime() - 330 * 60_000);
  return t.getTime() > Date.now() ? new Date(Date.now() - randomInt(3_600_000)) : t;
}
const phone = (i: number) => `9198${String(70000000 + i).slice(-8)}`;
const after = (d: Date, minutes: number) => new Date(Math.min(Date.now(), d.getTime() + minutes * 60_000));
async function chunks<T>(rows: T[], size: number, fn: (part: T[]) => Promise<unknown>) {
  for (let i = 0; i < rows.length; i += size) await fn(rows.slice(i, i + size));
}

/**
 * Builds (or rebuilds) one internal test business with six months of realistic data, so every screen can be
 * tried on production. The business is marked is_test: it never counts in admin metrics, and its reviews
 * are not on Google, so replies are stored locally only.
 */
@Injectable()
export class SmokeSeedService {
  private readonly logger = new Logger(SmokeSeedService.name);

  constructor(
    @InjectDb() private readonly db: Database,
    private readonly admin: AdminService,
    private readonly crypto: CryptoService,
  ) {}

  /**
   * @param opts.alsoOwners emails of existing accounts to add as owners too (e.g. the admin), so they can
   *   test every owner feature on this business from their own login. Missing accounts are skipped.
   */
  async run(actorUserId: string | null, opts: { ownerWhatsapp?: string; alsoOwners?: string[] } = {}) {
    const password = `Smoke-${token(9)}`;
    const passwordHash = await argon2.hash(password, { type: argon2.argon2id });

    // Remove the previous smoke business(es) but keep the login.
    let [user] = await this.db.select().from(users).where(eq(users.email, SMOKE_EMAIL)).limit(1);
    if (user) {
      const old = await this.db.select({ id: memberships.tenantId }).from(memberships).where(eq(memberships.userId, user.id));
      const ids = old.map((o) => o.id);
      if (ids.length) {
        // Its own earlier smoke businesses only (slug smoke-…), even if someone unmarked them as test.
        const tests = await this.db
          .select({ id: tenants.id })
          .from(tenants)
          .where(and(inArray(tenants.id, ids), or(eq(tenants.isTest, true), like(tenants.slug, 'smoke-%'))));
        for (const t of tests) await this.db.delete(tenants).where(eq(tenants.id, t.id));
      }
      await this.db.update(users).set({ passwordHash, blockedAt: null, name: 'Smoke Test' }).where(eq(users.id, user.id));
    } else {
      [user] = await this.db.insert(users).values({ name: 'Smoke Test', email: SMOKE_EMAIL, phone: '+919000000000', passwordHash }).returning();
    }
    const userId = user!.id;

    const slug = `smoke-${token(4).toLowerCase().replace(/[^a-z0-9]/g, 'x')}`;
    const [tenant] = await this.db.insert(tenants).values({ name: 'Sharma Dental Care (smoke test)', slug, isTest: true }).returning();
    const tenantId = tenant!.id;
    await this.db.insert(memberships).values({ tenantId, userId, role: 'owner' });
    // The admin who rebuilt it, and anyone named, become owners too: same data, their own login.
    const extraOwners = new Set<string>(actorUserId ? [actorUserId] : []);
    for (const email of opts.alsoOwners ?? []) {
      const [u] = await this.db.select({ id: users.id }).from(users).where(eq(users.email, email.trim().toLowerCase())).limit(1);
      if (u) extraOwners.add(u.id);
      else this.logger.warn(`No account with ${email}; sign up first to be added to the smoke-test business`);
    }
    extraOwners.delete(userId);
    for (const id of extraOwners) await this.db.insert(memberships).values({ tenantId, userId: id, role: 'owner' }).onConflictDoNothing();
    await this.db.insert(businesses).values({
      tenantId,
      category: 'clinic',
      city: 'Rudrapur',
      ownerWhatsapp: opts.ownerWhatsapp || '+919000000000',
      gstin: '05ABCDE1234F1Z5',
      replyTone: 'warm',
      replyLanguage: 'en',
      replySignature: 'Team Sharma Dental Care',
      autoReplyPositive: true,
      onboardingCompletedAt: new Date(Date.now() - DAYS * 86_400_000),
      verifiedAt: new Date(),
      verifiedBy: 'admin',
      verificationNote: 'Smoke-test business',
      createdAt: new Date(Date.now() - DAYS * 86_400_000),
    });
    const now = new Date();
    await this.db.insert(subscriptions).values({
      tenantId,
      plan: 'multi',
      interval: 'monthly',
      quantity: BRANCHES.length,
      addons: Object.values(ADDONS),
      status: 'active',
      currentPeriodStart: now,
      currentPeriodEnd: new Date(now.getTime() + 365 * 86_400_000),
    });
    await this.db.insert(billingProfiles).values({
      tenantId,
      legalName: 'Sharma Dental Care',
      gstin: '05ABCDE1234F1Z5',
      stateCode: '05',
      address: 'Civil Lines, Rudrapur, Uttarakhand 263153',
      email: SMOKE_EMAIL,
    });

    const locs = await this.db
      .insert(locations)
      .values(
        BRANCHES.map((b, i) => ({
          tenantId,
          name: b.name,
          address: b.address,
          slug: `${slug}-${i + 1}`,
          googleAccountName: `${SMOKE_REVIEW_PREFIX}accounts/${slug}`,
          googleLocationName: `${SMOKE_REVIEW_PREFIX}${slug}/locations/${i + 1}`,
          googleReviewUrl: 'https://www.google.com/search?q=Sharma+Dental+Care+Rudrapur',
          googlePlaceId: `${SMOKE_REVIEW_PREFIX}place-${slug}-${i + 1}`,
          googleRating: [4.6, 4.4, 4.2][i]!,
          googleReviewCount: [212, 148, 96][i]!,
          reviewsSyncedAt: new Date(Date.now() - randomInt(40) * 60_000),
          syncError: i === 2 ? 'Smoke test: example of a sync warning shown to the owner' : null,
        })),
      )
      .returning();
    const staffRows = await this.db
      .insert(staff)
      .values(STAFF.map((name, i) => ({ tenantId, locationId: locs[i % locs.length]!.id, name, phone: `+9190000000${i + 1}`, accessToken: token(18), active: i !== 4 })))
      .returning();

    // ---- Requests, messages, review-page visits and private feedback ----
    const reqRows: (typeof reviewRequests.$inferInsert)[] = [];
    const msgRows: (typeof outboundMessages.$inferInsert)[] = [];
    let n = 0;
    for (let day = DAYS; day >= 0; day--) {
      const growth = 1 - day / DAYS;
      const perDay = randomInt(2 + Math.round(growth * 8), 5 + Math.round(growth * 12));
      for (let r = 0; r < perDay; r++) {
        const created = at(day);
        const loc = locs[n % 10 < 5 ? 0 : n % 10 < 8 ? 1 : 2]!;
        const st = staffRows.filter((s) => s.locationId === loc.id);
        const fromStaff = chance(0.7) && st.length ? pick(st) : null;
        const roll = Math.random();
        const status =
          day === 0 && chance(0.3) ? 'scheduled' : roll < 0.04 ? 'failed' : roll < 0.24 ? 'delivered' : roll < 0.38 ? 'opened' : roll < 0.9 ? 'reviewed' : 'feedback';
        const rating = status === 'reviewed' ? (chance(0.8) ? 5 : 4) : status === 'feedback' ? 1 + randomInt(3) : status === 'opened' && chance(0.3) ? 4 : null;
        const id = randomUUID();
        const msgId = status === 'scheduled' ? null : randomUUID();
        const customerName = chance(0.75) ? `${pick(FIRST)} ${pick(LAST)}` : null;
        reqRows.push({
          id,
          tenantId,
          locationId: loc.id,
          staffId: fromStaff?.id ?? null,
          sentByUserId: fromStaff ? null : userId,
          customerName,
          customerPhone: phone(n),
          route: chance(0.85) ? 'whatsapp_then_sms' : 'whatsapp',
          token: token(),
          status,
          rating,
          messageId: msgId,
          error: status === 'failed' ? 'WhatsApp: number is not on WhatsApp and SMS fallback is off' : null,
          scheduledFor: status === 'scheduled' ? new Date(Date.now() + 2 * 3_600_000) : created,
          openedAt: ['opened', 'reviewed', 'feedback'].includes(status) ? after(created, 30 + randomInt(600)) : null,
          ratedAt: rating ? after(created, 60 + randomInt(900)) : null,
          createdAt: created,
          updatedAt: created,
        });
        if (msgId) {
          const sms = chance(0.08);
          msgRows.push({
            id: msgId,
            tenantId,
            to: `+${phone(n)}`,
            route: 'whatsapp_then_sms',
            channel: sms ? 'sms' : 'whatsapp',
            template: 'review_request',
            variables: { name: customerName ?? 'there', business: 'Sharma Dental Care' },
            status: status === 'failed' ? 'failed' : status === 'delivered' ? 'delivered' : 'read',
            error: status === 'failed' ? 'Recipient is not a WhatsApp user' : null,
            attempts: 1,
            simulated: true,
            refType: 'review_request',
            refId: id,
            sendAt: created,
            createdAt: created,
            updatedAt: created,
          });
        }
        n++;
      }
    }
    await chunks(reqRows, 400, (p) => this.db.insert(reviewRequests).values(p));
    await chunks(msgRows, 400, (p) => this.db.insert(outboundMessages).values(p));

    const visitRows: (typeof funnelVisits.$inferInsert)[] = [];
    const fbRows: (typeof feedback.$inferInsert)[] = [];
    for (const r of reqRows) {
      if (!['opened', 'reviewed', 'feedback'].includes(r.status!)) continue;
      const vid = randomUUID();
      const outcome = r.status === 'reviewed' ? 'google' : r.status === 'feedback' ? 'feedback' : null;
      visitRows.push({ id: vid, tenantId, locationId: r.locationId, requestId: r.id, source: 'request', rating: r.rating, outcome, createdAt: r.openedAt!, updatedAt: r.openedAt! });
      if (outcome === 'feedback') {
        fbRows.push({
          tenantId,
          locationId: r.locationId,
          visitId: vid,
          requestId: r.id,
          rating: r.rating!,
          message: pick(FEEDBACK_MESSAGES),
          customerName: r.customerName,
          customerPhone: chance(0.7) ? r.customerPhone : null,
          status: (r.createdAt as Date).getTime() < Date.now() - 10 * 86_400_000 && chance(0.8) ? 'resolved' : 'new',
          resolvedNote: null,
          createdAt: r.ratedAt!,
          updatedAt: r.ratedAt!,
        });
      }
    }
    // Walk-ins from the counter QR stand, NFC card and shared links.
    for (let i = 0; i < 220; i++) {
      const created = at(randomInt(DAYS));
      const rating = chance(0.85) ? 4 + randomInt(2) : 1 + randomInt(3);
      const outcome = chance(0.2) ? null : rating >= 4 ? 'google' : 'feedback';
      const vid = randomUUID();
      const loc = pick(locs);
      visitRows.push({ id: vid, tenantId, locationId: loc.id, source: pick(['qr', 'qr', 'qr', 'nfc', 'link'] as const), rating: outcome ? rating : null, outcome, createdAt: created, updatedAt: created });
      if (outcome === 'feedback') {
        fbRows.push({ tenantId, locationId: loc.id, visitId: vid, rating, message: pick(FEEDBACK_MESSAGES), customerName: chance(0.5) ? pick(FIRST) : null, status: chance(0.6) ? 'resolved' : 'new', createdAt: created, updatedAt: created });
      }
    }
    await chunks(visitRows, 400, (p) => this.db.insert(funnelVisits).values(p));
    await chunks(fbRows, 400, (p) => this.db.insert(feedback).values(p));

    // ---- Google reviews, replies and AI drafts ----
    const reviewRows: (typeof reviews.$inferInsert)[] = [];
    for (let day = DAYS; day >= 0; day--) {
      const growth = 1 - day / DAYS;
      const count = randomInt(1 + Math.round(growth * 2), 3 + Math.round(growth * 3));
      for (let i = 0; i < count; i++) {
        const roll = Math.random();
        const goodShare = 0.62 + growth * 0.25;
        const kind = roll < goodShare ? 'positive' : roll < goodShare + 0.1 ? 'neutral' : 'negative';
        const t = pick(kind === 'positive' ? POSITIVE : kind === 'neutral' ? NEUTRAL : NEGATIVE);
        const who = pick(STAFF.slice(0, 4));
        const comment = chance(0.1) ? null : t.text.replace('{staff}', who);
        const rating = kind === 'positive' ? (chance(0.78) ? 5 : 4) : kind === 'neutral' ? 3 : chance(0.6) ? 1 : 2;
        const reviewedAt = at(day);
        const name = `${pick(FIRST)} ${pick(LAST)}`;
        const replied = day > 2 ? chance(0.55 + growth * 0.35) : chance(0.2);
        const repliedAt = replied ? after(reviewedAt, 20 + randomInt(day > 30 ? 3000 : 600)) : null;
        reviewRows.push({
          id: randomUUID(),
          tenantId,
          locationId: locs[i % 3 === 0 ? 0 : randomInt(locs.length)]!.id,
          googleName: `${SMOKE_REVIEW_PREFIX}${slug}/${token(8)}`,
          reviewerName: name,
          rating,
          comment,
          reviewedAt,
          googleUpdatedAt: reviewedAt,
          replyComment: replied ? REPLY[kind][t.lang].replace('{name}', name.split(' ')[0]!) : null,
          repliedAt,
          replySource: replied ? (kind === 'positive' && chance(0.4) ? 'auto' : chance(0.85) ? 'app' : 'google') : null,
          sentiment: kind,
          topics: comment ? t.topics : [],
          staffMentioned: comment?.includes(who) ? [who] : [],
          alertedAt: rating <= 3 ? after(reviewedAt, 5) : null,
          createdAt: reviewedAt,
          updatedAt: repliedAt ?? reviewedAt,
        });
      }
    }
    await chunks(reviewRows, 300, (p) => this.db.insert(reviews).values(p));

    const aiRows: (typeof aiGenerations.$inferInsert)[] = [];
    const replyRows: (typeof reviewReplies.$inferInsert)[] = [];
    for (const r of reviewRows) {
      const lang: Lang = /[ऀ-ॿ]/.test(r.comment ?? '') ? 'hi' : /\b(bahut|accha|hai|nahi|ke|ji)\b/i.test(r.comment ?? '') ? 'hinglish' : 'en';
      if (r.replyComment && r.replySource !== 'google') {
        const gid = randomUUID();
        aiRows.push(this.ai(gid, tenantId, r, r.replyComment, r.reviewedAt as Date));
        replyRows.push({ tenantId, reviewId: r.id!, text: r.replyComment, language: lang, status: 'posted', aiGenerationId: gid, edited: chance(0.2), postedByUserId: r.replySource === 'app' ? userId : null, postedAt: r.repliedAt, createdAt: r.reviewedAt as Date });
      } else if (!r.replyComment && chance(0.6)) {
        const gid = randomUUID();
        const text = REPLY[r.sentiment!][lang].replace('{name}', (r.reviewerName ?? 'there').split(' ')[0]!);
        aiRows.push(this.ai(gid, tenantId, r, text, r.reviewedAt as Date));
        replyRows.push({ tenantId, reviewId: r.id!, text, language: lang, status: 'draft', aiGenerationId: gid, createdAt: after(r.reviewedAt as Date, 3) });
      }
    }
    await chunks(aiRows, 300, (p) => this.db.insert(aiGenerations).values(p));
    await chunks(replyRows, 300, (p) => this.db.insert(reviewReplies).values(p));

    // ---- Monthly reports for the last five complete months ----
    const reports: (typeof monthlyReports.$inferInsert)[] = [];
    for (let m = 5; m >= 1; m--) {
      const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - m, 1));
      const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - m + 1, 1));
      const prevStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - m - 1, 1));
      const inMonth = reviewRows.filter((r) => (r.reviewedAt as Date) >= start && (r.reviewedAt as Date) < end);
      const prev = reviewRows.filter((r) => (r.reviewedAt as Date) >= prevStart && (r.reviewedAt as Date) < start);
      const avg = (rs: typeof inMonth) => (rs.length ? Math.round((rs.reduce((a, r) => a + r.rating, 0) / rs.length) * 10) / 10 : null);
      const reqs = reqRows.filter((r) => (r.createdAt as Date) >= start && (r.createdAt as Date) < end);
      const topicMap = new Map<string, { positive: number; negative: number }>();
      for (const r of inMonth) for (const t of r.topics ?? []) {
        const e = topicMap.get(t) ?? { positive: 0, negative: 0 };
        if (r.sentiment === 'positive') e.positive++;
        if (r.sentiment === 'negative') e.negative++;
        topicMap.set(t, e);
      }
      const stats: ReportStats = {
        reviews: inMonth.length,
        average: avg(inMonth),
        distribution: [1, 2, 3, 4, 5].map((s) => inMonth.filter((r) => r.rating === s).length),
        replied: inMonth.filter((r) => r.repliedAt).length,
        medianReplyHours: 5 + randomInt(20),
        previous: { reviews: prev.length, average: avg(prev) },
        requestsSent: reqs.length,
        wentToGoogle: reqs.filter((r) => r.status === 'reviewed').length,
        privateFeedback: reqs.filter((r) => r.status === 'feedback').length,
        topics: [...topicMap.entries()].map(([topic, v]) => ({ topic, ...v })).sort((a, b) => b.positive + b.negative - a.positive - a.negative).slice(0, 6),
        staff: STAFF.slice(0, 4).map((name) => ({ name, mentions: inMonth.filter((r) => r.staffMentioned?.includes(name)).length })).sort((a, b) => b.mentions - a.mentions),
        branches: locs.map((l) => {
          const rs = inMonth.filter((r) => r.locationId === l.id);
          return { name: l.name, reviews: rs.length, average: avg(rs) };
        }),
      };
      const month = start.toISOString().slice(0, 7);
      const top = stats.topics[0]?.topic.replace('_', ' ') ?? 'service';
      reports.push({
        tenantId,
        month,
        stats,
        summary: {
          headline: `${stats.reviews} new reviews at ${stats.average ?? '–'}★, with patients praising the ${top}.`,
          wins: ['Patients keep mentioning how clearly the doctor explains treatment.', `${stats.staff[0]?.name ?? 'Pooja'} was named in the most 5★ reviews.`],
          fixes: ['Evening waiting times come up in most low ratings: stagger the 6–8pm slots.', 'Share the bill estimate before treatment starts.'],
          staffShoutout: `${stats.staff[0]?.name ?? 'Pooja'} at the front desk got the most mentions this month.`,
        },
        sentAt: new Date(end.getTime() + 9 * 3_600_000),
        createdAt: end,
        updatedAt: end,
      });
    }
    await this.db.insert(monthlyReports).values(reports);

    // ---- Nearby competitors (invented clinics): a snapshot a month ago and one today ----
    const RIVALS: [string, number, number, number][] = [
      // name, rating, reviews today, reviews gained in the month
      ['Smile Craft Dental Studio', 4.8, 286, 19],
      ['City Care Dental Clinic', 4.3, 174, 6],
      ['Pearl Tooth Clinic', 4.5, 131, 11],
      ['Dr. Mehta Dental Point', 4.1, 88, 2],
      ['Bright Smile Family Dentistry', 4.7, 64, 9],
      ['Kumaon Dental Hub', 3.9, 41, 1],
    ];
    const snaps: (typeof competitorSnapshots.$inferInsert)[] = [];
    locs.forEach((loc, li) => {
      const mine = { rating: [4.6, 4.4, 4.2][li]!, count: [212, 148, 96][li]!, gained: [27, 14, 8][li]! };
      const entries = (monthAgo: boolean): CompetitorEntry[] => [
        { placeId: loc.googlePlaceId!, name: loc.name, rating: mine.rating, reviewCount: mine.count - (monthAgo ? mine.gained : 0), distanceM: 0, mapsUrl: null, isYou: true },
        ...RIVALS.map(([name, rating, count, gained], ri) => ({
          placeId: `${SMOKE_REVIEW_PREFIX}rival-${ri}`,
          name,
          rating,
          reviewCount: count - (monthAgo ? gained : 0),
          distanceM: 400 + ((ri * 530 + li * 270) % 2600),
          mapsUrl: null,
          isYou: false,
        })),
      ];
      snaps.push({ tenantId, locationId: loc.id, placeType: 'dental_clinic', radiusM: 3000, entries: entries(true), takenAt: at(30) });
      snaps.push({ tenantId, locationId: loc.id, placeType: 'dental_clinic', radiusM: 3000, entries: entries(false), takenAt: new Date() });
    });
    await this.db.insert(competitorSnapshots).values(snaps);

    // ---- Example GST invoices (numbers prefixed SMOKE so they never touch the real series) ----
    const inv: (typeof invoices.$inferInsert)[] = [];
    for (let m = 5; m >= 0; m--) {
      const issued = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - m, 3, 5));
      if (issued > now) continue;
      const total = Math.round(1_99_900 * BRANCHES.length * 1.18);
      const taxable = Math.round((total * 100) / 118);
      const tax = total - taxable;
      inv.push({
        tenantId,
        number: `SMOKE/${slug}/${6 - m}`,
        gatewayPaymentId: `smoke_${slug}_${6 - m}`,
        description: `Multi-branch plan × ${BRANCHES.length}, ${issued.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })}`,
        periodStart: issued,
        periodEnd: new Date(issued.getTime() + 30 * 86_400_000),
        total,
        taxable,
        cgst: Math.floor(tax / 2),
        sgst: tax - Math.floor(tax / 2),
        igst: 0,
        gstRate: 18,
        placeOfSupply: '05',
        seller: { name: 'Rating Badhao', state: 'Uttarakhand', stateCode: '05' },
        buyer: { name: 'Sharma Dental Care', gstin: '05ABCDE1234F1Z5', stateCode: '05', address: 'Civil Lines, Rudrapur' },
        issuedAt: issued,
      });
    }
    await this.db.insert(invoices).values(inv);

    // ---- Add-ons: WhatsApp sales agent, accounts, voice receptionist ----
    const addons = await seedAddons(this.db, tenantId, slug, (v) => this.crypto.encrypt(v));

    await this.db.insert(auditLogs).values({ actorUserId, tenantId, action: 'smoke.seed', meta: { requests: reqRows.length, reviews: reviewRows.length } });
    if (actorUserId) await this.admin.audit(actorUserId, tenantId, 'smoke.reset');
    const summary = {
      email: SMOKE_EMAIL,
      password,
      tenantId,
      reviewPage: `/r/${locs[0]!.slug}`,
      staffLink: `/s/${staffRows[0]!.accessToken}`,
      counts: { branches: locs.length, staff: staffRows.length, requests: reqRows.length, reviews: reviewRows.length, feedback: fbRows.length, visits: visitRows.length, reports: reports.length, invoices: inv.length, ...addons },
    };
    this.logger.log(`Smoke-test business rebuilt: ${JSON.stringify(summary.counts)}`);
    return summary;
  }

  private ai(id: string, tenantId: string, r: typeof reviews.$inferInsert, output: string, at: Date): typeof aiGenerations.$inferInsert {
    return {
      id,
      tenantId,
      feature: 'review_reply',
      provider: 'smoke',
      model: 'smoke-test',
      status: 'ok',
      input: { system: 'Smoke test data', prompt: r.comment ?? `${r.rating}★ review without text` },
      output,
      inputTokens: 380 + randomInt(200),
      outputTokens: 60 + randomInt(60),
      latencyMs: 900 + randomInt(1500),
      simulated: true,
      refType: 'review',
      refId: r.id!,
      createdAt: after(at, 2),
    };
  }
}
