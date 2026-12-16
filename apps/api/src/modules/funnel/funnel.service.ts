import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Database, InjectDb, tenants } from '@platform/core';
import type { FeedbackInput } from '@platform/shared';
import { mapsLinks } from '@platform/shared';
import { and, eq } from 'drizzle-orm';
import { businesses, feedback, funnelVisits, locations, reviewRequests } from '../../db';
import { RequestsService } from '../requests/requests.service';
import { FeedbackEvents } from '../feedback/feedback.events';

export type VisitSource = 'request' | 'qr' | 'nfc' | 'link';

/** The public review page: rate first, 4–5 goes to Google, 1–3 goes to private feedback (Google always offered). */
@Injectable()
export class FunnelService {
  constructor(
    @InjectDb() private readonly db: Database,
    private readonly requests: RequestsService,
    private readonly events: FeedbackEvents,
  ) {}

  async startVisit(slug: string, opts: { token?: string; source?: string }) {
    const [row] = await this.db
      .select({
        locationId: locations.id,
        tenantId: locations.tenantId,
        locationName: locations.name,
        address: locations.address,
        googlePlaceId: locations.googlePlaceId,
        googleReviewUrl: locations.googleReviewUrl,
        businessName: tenants.name,
        tenantStatus: tenants.status,
        logoUrl: businesses.logoUrl,
        category: businesses.category,
        verifiedAt: businesses.verifiedAt,
      })
      .from(locations)
      .innerJoin(tenants, eq(tenants.id, locations.tenantId))
      .innerJoin(businesses, eq(businesses.tenantId, locations.tenantId))
      .where(eq(locations.slug, slug))
      .limit(1);
    if (!row || row.tenantStatus !== 'active') throw new NotFoundException('This review page does not exist');
    // A page in a business's name only goes live once the business is verified.
    if (!row.verifiedAt) throw new NotFoundException('This review page isn’t live yet. The business is still being verified.');

    let request = opts.token ? await this.requests.findByToken(opts.token) : null;
    if (request && request.locationId !== row.locationId) request = null;
    if (request) await this.requests.advance(request.id, 'opened', { openedAt: new Date() });

    const source: VisitSource = request ? 'request' : opts.source === 'qr' || opts.source === 'nfc' ? opts.source : 'link';
    const [visit] = await this.db
      .insert(funnelVisits)
      .values({ tenantId: row.tenantId, locationId: row.locationId, requestId: request?.id, source })
      .returning({ id: funnelVisits.id });

    return {
      visitId: visit!.id,
      businessName: row.businessName,
      locationName: row.locationName,
      logoUrl: row.logoUrl,
      category: row.category,
      googleReviewUrl: row.googleReviewUrl,
      address: row.address,
      directionsUrl: row.address || row.googlePlaceId ? mapsLinks({ name: row.businessName, address: row.address, googlePlaceId: row.googlePlaceId }).directions : null,
      customerName: request?.customerName ?? null,
    };
  }

  async rate(visitId: string, rating: number) {
    const visit = await this.visit(visitId);
    await this.db.update(funnelVisits).set({ rating }).where(eq(funnelVisits.id, visitId));
    if (visit.requestId) {
      await this.db
        .update(reviewRequests)
        .set({ rating, ratedAt: new Date() })
        .where(eq(reviewRequests.id, visit.requestId));
      await this.requests.advance(visit.requestId, 'rated');
    }
    // Google's review policy: every customer, whatever their rating, is offered Google the same way.
    // Private feedback is an extra choice for anyone, never a replacement for low ratings.
    return { next: 'choose' as const };
  }

  async clickedGoogle(visitId: string) {
    const visit = await this.visit(visitId);
    await this.db.update(funnelVisits).set({ outcome: 'google' }).where(eq(funnelVisits.id, visitId));
    if (visit.requestId) await this.requests.advance(visit.requestId, 'reviewed');
  }

  async submitFeedback(visitId: string, input: FeedbackInput) {
    const visit = await this.visit(visitId);
    if (!visit.rating) throw new BadRequestException('Choose a rating first');
    const [existing] = await this.db.select({ id: feedback.id }).from(feedback).where(eq(feedback.visitId, visitId)).limit(1);
    if (existing) throw new BadRequestException('Feedback already sent. Thank you!');

    let customerName = input.customerName;
    let customerPhone = input.customerPhone;
    if (visit.requestId) {
      const [req] = await this.db.select().from(reviewRequests).where(eq(reviewRequests.id, visit.requestId)).limit(1);
      customerName ??= req?.customerName ?? undefined;
      customerPhone ??= req?.customerPhone;
    }

    const [row] = await this.db
      .insert(feedback)
      .values({
        tenantId: visit.tenantId,
        locationId: visit.locationId,
        visitId,
        requestId: visit.requestId,
        rating: visit.rating,
        message: input.message,
        customerName,
        customerPhone,
      })
      .returning();
    await this.db.update(funnelVisits).set({ outcome: 'feedback' }).where(eq(funnelVisits.id, visitId));
    if (visit.requestId) await this.requests.advance(visit.requestId, 'feedback');
    await this.events.created(row!);
    return { ok: true };
  }

  private async visit(id: string) {
    const [v] = await this.db.select().from(funnelVisits).where(and(eq(funnelVisits.id, id))).limit(1);
    if (!v) throw new NotFoundException('Visit not found');
    return v;
  }
}
