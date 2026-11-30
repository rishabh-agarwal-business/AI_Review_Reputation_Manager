import { Injectable, NotFoundException } from '@nestjs/common';
import { Database, InjectDb, uniqueSlug } from '@platform/core';
import type { LocationInput } from '@platform/shared';
import { and, asc, eq } from 'drizzle-orm';
import { PlanLimits } from '../../billing/plan-limits';
import { locations } from '../../db';

@Injectable()
export class LocationsService {
  constructor(
    @InjectDb() private readonly db: Database,
    private readonly limits: PlanLimits,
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

  async create(tenantId: string, input: LocationInput) {
    await this.limits.assertCanAddLocation(tenantId);
    const [row] = await this.db
      .insert(locations)
      .values({ tenantId, ...input, slug: uniqueSlug(input.name) })
      .returning();
    return row!;
  }

  async update(tenantId: string, id: string, input: Partial<LocationInput>) {
    const [row] = await this.db
      .update(locations)
      .set(input)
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
