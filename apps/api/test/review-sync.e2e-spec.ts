/**
 * Integration test for Google review sync against a real Postgres (DATABASE_URL), with a fake Google client.
 * Run after migrations: `npm test -w @rrm/api`.
 */
import { coreSchema, tenants } from '@platform/core';
import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { businesses, locations, productSchema, reviews } from '../src/db';
import type { GbpClient, GbpReview, GbpReviewPage } from '../src/modules/google/gbp.client';
import { ReviewSyncService } from '../src/modules/reviews/review-sync.service';

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;
const NOW = Date.now();

const review = (id: string, stars: GbpReview['starRating'], hoursAgo: number, reply?: string): GbpReview => {
  const t = new Date(NOW - hoursAgo * 3_600_000).toISOString();
  return {
    name: `accounts/1/locations/9/reviews/${id}`,
    reviewId: id,
    reviewer: { displayName: `Reviewer ${id}` },
    starRating: stars,
    comment: `Comment ${id}`,
    createTime: t,
    updateTime: t,
    reviewReply: reply ? { comment: reply, updateTime: t } : undefined,
  };
};

d('ReviewSyncService', () => {
  const pool = new Pool({ connectionString: url });
  const db = drizzle(pool, { schema: { ...coreSchema, ...productSchema }, casing: 'snake_case' });
  const jobs: { name: string; data: unknown }[] = [];
  const queue = { add: async (name: string, data: unknown) => jobs.push({ name, data }) };
  let pages: GbpReviewPage[] = [];
  const gbp = { listReviews: async () => pages.shift() ?? {} } as unknown as GbpClient;
  const sync = new ReviewSyncService(db as never, gbp, queue as never);
  let tenantId: string;
  let locationId: string;

  beforeAll(async () => {
    const [t] = await db.insert(tenants).values({ name: 'Sync Test', slug: `sync-${Date.now()}` }).returning();
    tenantId = t!.id;
    await db.insert(businesses).values({ tenantId, category: 'clinic', city: 'Rudrapur', ownerWhatsapp: '919999999999', autoReplyPositive: true });
    const [l] = await db
      .insert(locations)
      .values({ tenantId, name: 'Main', slug: `sync-main-${Date.now()}`, googleAccountName: 'accounts/1', googleLocationName: `locations/${Date.now()}` })
      .returning();
    locationId = l!.id;
  });

  afterAll(async () => {
    await db.delete(tenants).where(eq(tenants.id, tenantId));
    await pool.end();
  });

  it('first sync imports history without alerting on old reviews', async () => {
    pages = [
      { averageRating: 3.7, totalReviewCount: 3, reviews: [review('r1', 'FIVE', 1), review('r2', 'ONE', 24 * 30)], nextPageToken: 'p2' },
      { reviews: [review('r3', 'FIVE', 24 * 40, 'Thanks!')] },
    ];
    expect(await sync.syncLocation(locationId)).toEqual({ synced: 3 });

    const rows = await db.select().from(reviews).where(eq(reviews.locationId, locationId));
    expect(rows).toHaveLength(3);
    expect(rows.find((r) => r.googleName.endsWith('r3'))?.replySource).toBe('google');

    const [loc] = await db.select().from(locations).where(eq(locations.id, locationId));
    expect(loc!.googleRating).toBeCloseTo(3.7);
    expect(loc!.reviewsSyncedAt).not.toBeNull();

    expect(jobs.filter((j) => j.name === 'label')).toHaveLength(3);
    expect(jobs.filter((j) => j.name === 'alert')).toHaveLength(0); // r2 is a month old
    expect(jobs.filter((j) => j.name === 'auto-reply')).toHaveLength(1); // fresh 5-star r1
  });

  it('incremental sync stops at already-synced reviews and alerts on new bad ones', async () => {
    jobs.length = 0;
    pages = [{ reviews: [review('r4', 'TWO', 0.1), review('r1', 'FIVE', 1)] }];
    expect(await sync.syncLocation(locationId)).toEqual({ synced: 1 });
    expect(jobs.map((j) => j.name).sort()).toEqual(['alert', 'label']);
  });
});
