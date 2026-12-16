import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Database, InjectDb, uniqueSlug } from '@platform/core';
import type { LocationInput } from '@platform/shared';
import { and, asc, eq } from 'drizzle-orm';
import { PlanLimits } from '../../billing/plan-limits';
import { locations } from '../../db';
import { PlacesClient } from '../places/places.client';

@Injectable()
export class LocationsService {
  constructor(
    @InjectDb() private readonly db: Database,
    private readonly limits: PlanLimits,
    private readonly places: PlacesClient,
  ) {}

  list(tenantId: string) {
    return this.db.select().from(locations).where(eq(locations.tenantId, tenantId)).orderBy(asc(locations.createdAt));
  }

  async get(tenantId: string, id: string) {
    const [row] = await this.db
      .select()
      .from(locations)
      .where(and(eq(locations.tenantId, tenantId), eq(locations.id, id)))
      .limit(1);
    if (!row) throw new NotFoundException('Branch not found');
    return row;
  }

  /**
   * A branch picked on Google Maps: confirm the listing with Google, then take its review link, map pin
   * and address (anything typed in the same request wins).
   */
  private async withPlace<T extends Partial<LocationInput>>(input: T) {
    const { googlePlaceId, ...rest } = input;
    if (!googlePlaceId) return rest;
    const place = await this.places.get(googlePlaceId);
    if (!place) throw new BadRequestException('Couldn’t find that listing on Google Maps. Search again, or paste your review link.');
    return {
      ...rest,
      googlePlaceId: place.placeId,
      googleReviewUrl: rest.googleReviewUrl ?? place.reviewUrl,
      address: rest.address || place.address,
    };
  }

  async create(tenantId: string, input: LocationInput) {
    await this.limits.assertCanAddLocation(tenantId);
    const values = await this.withPlace(input);
    const [row] = await this.db
      .insert(locations)
      .values({ tenantId, ...values, name: input.name, slug: uniqueSlug(input.name) })
      .returning();
    return row!;
  }

  async update(tenantId: string, id: string, input: Partial<LocationInput>) {
    const values = await this.withPlace(input);
    // Picking a Google listing keeps an address the owner already typed (more than just the city).
    if (input.googlePlaceId && !input.address) {
      const current = await this.get(tenantId, id);
      if (current.address && current.address.includes(' ')) delete (values as { address?: string }).address;
    }
    const [row] = await this.db
      .update(locations)
      .set(values)
      .where(and(eq(locations.tenantId, tenantId), eq(locations.id, id)))
      .returning();
    if (!row) throw new NotFoundException('Branch not found');
    return row;
  }

  async remove(tenantId: string, id: string) {
    const rows = await this.db
      .delete(locations)
      .where(and(eq(locations.tenantId, tenantId), eq(locations.id, id)))
      .returning({ id: locations.id });
    if (!rows.length) throw new NotFoundException('Branch not found');
  }
}
