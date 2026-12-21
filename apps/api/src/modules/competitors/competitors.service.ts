import { Injectable, Logger } from '@nestjs/common';
import { Database, InjectDb } from '@platform/core';
import { and, asc, desc, eq, gte, lt, lte } from 'drizzle-orm';
import { CompetitorEntry, competitorSnapshots, locations } from '../../db';
import { PlacesClient } from '../places/places.client';
import { SMOKE_REVIEW_PREFIX } from '../admin/smoke';

/** Google is asked at most this often per branch. */
const REFRESH_MS = 24 * 60 * 60 * 1000;
/** Look-alikes within this distance. Wide enough for a town, small enough to be real competition. */
const RADIUS_M = 3000;
/** How far back "change" is measured. */
const COMPARE_DAYS = 30;

export type CompetitorView =
  | { state: 'no_key' }
  | { state: 'no_listing'; branch: { id: string; name: string } | null }
  | { state: 'error'; message: string }
  | {
      state: 'ok';
      branch: { id: string; name: string };
      placeType: string | null;
      radiusKm: number;
      takenAt: string;
      /** When the oldest snapshot used for "change" was taken; null until there is history. */
      comparedTo: string | null;
      rows: (CompetitorEntry & { reviewsGained: number | null; rank: number })[];
      /** gap > 0: reviews behind the rival (the leader); gap <= 0: this branch leads the rival (runner-up) by -gap. */
      you: { rank: number; of: number; rival: { name: string; reviewCount: number } | null; gap: number } | null;
      branches: { id: string; name: string }[];
    };

const toRad = (d: number) => (d * Math.PI) / 180;
function distanceM(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const R = 6_371_000;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(h)));
}

/** How a branch compares with similar businesses near it on Google Maps. */
@Injectable()
export class CompetitorsService {
  private readonly logger = new Logger(CompetitorsService.name);
  constructor(
    @InjectDb() private readonly db: Database,
    private readonly places: PlacesClient,
  ) {}

  async view(tenantId: string, locationId?: string): Promise<CompetitorView> {
    const all = await this.db
      .select({ id: locations.id, name: locations.name, placeId: locations.googlePlaceId })
      .from(locations)
      .where(eq(locations.tenantId, tenantId))
      .orderBy(asc(locations.createdAt));
    const branch = all.find((l) => l.id === locationId) ?? all.find((l) => l.placeId) ?? all[0];
    if (!branch?.placeId) return { state: 'no_listing', branch: branch ? { id: branch.id, name: branch.name } : null };

    const [latest] = await this.db
      .select()
      .from(competitorSnapshots)
      .where(and(eq(competitorSnapshots.tenantId, tenantId), eq(competitorSnapshots.locationId, branch.id)))
      .orderBy(desc(competitorSnapshots.takenAt))
      .limit(1);

    let snap = latest;
    // Smoke-test branches have invented listings: never ask Google about them.
    const stale = !branch.placeId.startsWith(SMOKE_REVIEW_PREFIX) && (!latest || Date.now() - latest.takenAt.getTime() > REFRESH_MS);
    if (stale) {
      if (!this.places.configured) {
        if (!latest) return { state: 'no_key' };
      } else {
        try {
          snap = await this.take(tenantId, branch.id, branch.placeId, branch.name);
        } catch (err) {
          this.logger.warn(`Competitor refresh failed for ${branch.id}: ${(err as Error).message}`);
          if (!latest) return { state: 'error', message: (err as Error).message };
        }
      }
    }
    if (!snap) return { state: 'error', message: 'Google Maps didn’t return this business’s location.' };

    // "Reviews gained" compares with the snapshot nearest to COMPARE_DAYS ago that is at least 3 days old.
    const since = new Date(Date.now() - COMPARE_DAYS * 86_400_000);
    const notBefore = new Date(Date.now() - 3 * 86_400_000);
    const sameBranch = and(eq(competitorSnapshots.tenantId, tenantId), eq(competitorSnapshots.locationId, branch.id));
    const [inWindow] = await this.db
      .select()
      .from(competitorSnapshots)
      .where(and(sameBranch, gte(competitorSnapshots.takenAt, since), lte(competitorSnapshots.takenAt, notBefore)))
      .orderBy(asc(competitorSnapshots.takenAt))
      .limit(1);
    const [lastBefore] = inWindow
      ? [undefined]
      : await this.db.select().from(competitorSnapshots).where(and(sameBranch, lt(competitorSnapshots.takenAt, since))).orderBy(desc(competitorSnapshots.takenAt)).limit(1);
    const older = inWindow ?? lastBefore;
    const before = new Map((older?.entries ?? []).map((e) => [e.placeId, e.reviewCount]));

    const rows = [...snap.entries]
      .sort((a, b) => b.reviewCount - a.reviewCount || (b.rating ?? 0) - (a.rating ?? 0))
      .map((e, i) => ({ ...e, rank: i + 1, reviewsGained: older && before.has(e.placeId) ? e.reviewCount - before.get(e.placeId)! : null }));
    const me = rows.find((r) => r.isYou);
    const others = rows.filter((r) => !r.isYou);
    return {
      state: 'ok',
      branch: { id: branch.id, name: branch.name },
      placeType: snap.placeType,
      radiusKm: snap.radiusM / 1000,
      takenAt: snap.takenAt.toISOString(),
      comparedTo: older ? older.takenAt.toISOString() : null,
      rows,
      you: me
        ? {
            rank: me.rank,
            of: rows.length,
            // The business with the most reviews, or the runner-up when this branch leads.
            rival: others[0] ? { name: others[0].name, reviewCount: others[0].reviewCount } : null,
            gap: others[0] ? others[0].reviewCount - me.reviewCount : 0,
          }
        : null,
      branches: all.filter((l) => l.placeId).map((l) => ({ id: l.id, name: l.name })),
    };
  }

  /** Ask Google for the branch's look-alikes nearby and keep the answer. */
  private async take(tenantId: string, locationId: string, placeId: string, branchName: string) {
    const here = await this.places.locate(placeId);
    if (!here) throw new Error('Google Maps didn’t return this business’s location.');
    // The branch's own most specific type; gyms are "gym", clinics "dental_clinic", and so on.
    const type = here.type ?? here.types.find((t) => !['point_of_interest', 'establishment'].includes(t)) ?? null;
    const found = type ? await this.places.nearby(here, type, RADIUS_M) : [];
    let entries: CompetitorEntry[] = found.map((p) => ({
      placeId: p.placeId,
      name: p.name,
      rating: p.rating,
      reviewCount: p.reviewCount,
      distanceM: distanceM(here, p),
      mapsUrl: p.mapsUrl,
      isYou: p.placeId === placeId,
    }));
    if (!entries.some((e) => e.isYou)) {
      // Nearby Search ranks by popularity, so a small business can be left out: add it ourselves.
      const self = await this.places.get(placeId);
      entries = [
        { placeId, name: self?.name || branchName, rating: self?.rating ?? null, reviewCount: self?.reviewCount ?? 0, distanceM: 0, mapsUrl: self?.mapsUrl ?? null, isYou: true },
        ...entries,
      ];
    }
    const [row] = await this.db
      .insert(competitorSnapshots)
      .values({ tenantId, locationId, placeType: type, radiusM: RADIUS_M, entries })
      .returning();
    return row;
  }
}
