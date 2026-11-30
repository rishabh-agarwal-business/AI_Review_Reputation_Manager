import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CryptoService, Database, InjectDb } from '@platform/core';
import type { StaffInput } from '@platform/shared';
import { and, asc, eq } from 'drizzle-orm';
import { locations, staff } from '../../db';

@Injectable()
export class StaffService {
  constructor(
    @InjectDb() private readonly db: Database,
    private readonly crypto: CryptoService,
    private readonly config: ConfigService,
  ) {}

  async list(tenantId: string) {
    const rows = await this.db.select().from(staff).where(eq(staff.tenantId, tenantId)).orderBy(asc(staff.createdAt));
    return rows.map((s) => this.present(s));
  }

  async create(tenantId: string, input: StaffInput) {
    await this.assertLocation(tenantId, input.locationId);
    const [row] = await this.db
      .insert(staff)
      .values({ tenantId, ...input, accessToken: this.crypto.randomToken(18) })
      .returning();
    return this.present(row!);
  }

  async update(tenantId: string, id: string, input: Partial<StaffInput> & { active?: boolean }) {
    await this.assertLocation(tenantId, input.locationId);
    const [row] = await this.db
      .update(staff)
      .set(input)
      .where(and(eq(staff.tenantId, tenantId), eq(staff.id, id)))
      .returning();
    if (!row) throw new NotFoundException('Staff member not found');
    return this.present(row);
  }

  /** Invalidates the old mobile link (e.g. when a staff member leaves or a link is shared by mistake). */
  async rotateLink(tenantId: string, id: string) {
    const [row] = await this.db
      .update(staff)
      .set({ accessToken: this.crypto.randomToken(18) })
      .where(and(eq(staff.tenantId, tenantId), eq(staff.id, id)))
      .returning();
    if (!row) throw new NotFoundException('Staff member not found');
    return this.present(row);
  }

  async remove(tenantId: string, id: string) {
    const rows = await this.db
      .delete(staff)
      .where(and(eq(staff.tenantId, tenantId), eq(staff.id, id)))
      .returning({ id: staff.id });
    if (!rows.length) throw new NotFoundException('Staff member not found');
  }

  private async assertLocation(tenantId: string, locationId?: string) {
    if (!locationId) return;
    const [loc] = await this.db
      .select({ id: locations.id })
      .from(locations)
      .where(and(eq(locations.tenantId, tenantId), eq(locations.id, locationId)))
      .limit(1);
    if (!loc) throw new BadRequestException('Branch not found');
  }

  private present(s: typeof staff.$inferSelect) {
    const { accessToken, ...rest } = s;
    return { ...rest, mobileLink: `${this.config.get('WEB_URL')}/s/${accessToken}` };
  }
}
