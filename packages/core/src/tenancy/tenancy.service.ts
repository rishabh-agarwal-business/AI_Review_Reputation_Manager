import { ConflictException, Injectable } from '@nestjs/common';
import type { MemberRole } from '@platform/shared';
import { and, eq } from 'drizzle-orm';
import { uniqueSlug } from '../common/slug';
import { Database, InjectDb, memberships, tenants } from '../database';

type Tx = Parameters<Parameters<Database['transaction']>[0]>[0];

@Injectable()
export class TenancyService {
  constructor(@InjectDb() private readonly db: Database) {}

  /**
   * Creates a tenant with the given user as owner. Pass `tx` to create it inside a larger
   * transaction (e.g. together with the product's business profile).
   */
  async createTenant(name: string, ownerUserId: string, tx?: Tx) {
    const run = async (db: Tx | Database) => {
      const [tenant] = await db.insert(tenants).values({ name, slug: uniqueSlug(name) }).returning();
      await db.insert(memberships).values({ tenantId: tenant!.id, userId: ownerUserId, role: 'owner' });
      return tenant!;
    };
    return tx ? run(tx) : this.db.transaction(run);
  }

  async getMembership(tenantId: string, userId: string) {
    const [row] = await this.db
      .select({ role: memberships.role, tenantStatus: tenants.status, tenantName: tenants.name })
      .from(memberships)
      .innerJoin(tenants, eq(tenants.id, memberships.tenantId))
      .where(and(eq(memberships.tenantId, tenantId), eq(memberships.userId, userId)))
      .limit(1);
    return row ?? null;
  }

  listMemberships(userId: string) {
    return this.db
      .select({ tenantId: tenants.id, tenantName: tenants.name, role: memberships.role })
      .from(memberships)
      .innerJoin(tenants, eq(tenants.id, memberships.tenantId))
      .where(eq(memberships.userId, userId))
      .orderBy(memberships.createdAt);
  }

  async addMember(tenantId: string, userId: string, role: MemberRole) {
    const existing = await this.getMembership(tenantId, userId);
    if (existing) throw new ConflictException('User is already a member');
    await this.db.insert(memberships).values({ tenantId, userId, role });
  }

  async rename(tenantId: string, name: string) {
    await this.db.update(tenants).set({ name }).where(eq(tenants.id, tenantId));
  }

  async getTenant(tenantId: string) {
    const [row] = await this.db.select().from(tenants).where(eq(tenants.id, tenantId)).limit(1);
    return row ?? null;
  }

  async setStatus(tenantId: string, status: 'active' | 'suspended') {
    await this.db.update(tenants).set({ status }).where(eq(tenants.id, tenantId));
  }
}
