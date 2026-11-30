import { BadRequestException, Body, Controller, Get, NotFoundException, Param, Post } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { Database, InjectDb, Public, tenants, ZodPipe } from '@platform/core';
import { maskPhone, staffRequestSchema } from '@platform/shared';
import type { StaffRequestInput } from '@platform/shared';
import { and, asc, desc, eq, gte } from 'drizzle-orm';
import { locations, reviewRequests, staff } from '../../db';
import { RequestsService } from '../requests/requests.service';

/** Staff send review requests from a personal link (/s/{token}) without logging in. */
@Public()
@Throttle({ default: { limit: 30, ttl: 60_000 } })
@Controller('public/staff')
export class StaffPortalController {
  constructor(
    @InjectDb() private readonly db: Database,
    private readonly requests: RequestsService,
  ) {}

  @Get(':token')
  async get(@Param('token') token: string) {
    const member = await this.member(token);
    const branches = await this.db
      .select({ id: locations.id, name: locations.name })
      .from(locations)
      .where(
        and(eq(locations.tenantId, member.tenantId), member.locationId ? eq(locations.id, member.locationId) : undefined),
      )
      .orderBy(asc(locations.createdAt));
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);
    const today = await this.db
      .select({
        id: reviewRequests.id,
        customerName: reviewRequests.customerName,
        customerPhone: reviewRequests.customerPhone,
        status: reviewRequests.status,
        createdAt: reviewRequests.createdAt,
      })
      .from(reviewRequests)
      .where(and(eq(reviewRequests.staffId, member.id), gte(reviewRequests.createdAt, startOfDay)))
      .orderBy(desc(reviewRequests.createdAt))
      .limit(20);
    return {
      staffName: member.name,
      businessName: member.businessName,
      branches,
      today: today.map((r) => ({ ...r, customerPhone: maskPhone(r.customerPhone) })),
    };
  }

  @Post(':token/requests')
  async send(@Param('token') token: string, @Body(new ZodPipe(staffRequestSchema)) body: StaffRequestInput) {
    const member = await this.member(token);
    let locationId = member.locationId ?? body.locationId;
    if (!locationId) {
      // Single-branch businesses don't need to pick one.
      const branches = await this.db
        .select({ id: locations.id })
        .from(locations)
        .where(eq(locations.tenantId, member.tenantId))
        .limit(2);
      if (branches.length !== 1) throw new BadRequestException('Choose a branch');
      locationId = branches[0]!.id;
    }
    const req = await this.requests.create(
      member.tenantId,
      { ...body, locationId, channel: 'whatsapp_then_sms', delayMinutes: 0 },
      { staffId: member.id },
    );
    return { id: req.id, status: req.status };
  }

  private async member(token: string) {
    const [m] = await this.db
      .select({
        id: staff.id,
        name: staff.name,
        tenantId: staff.tenantId,
        locationId: staff.locationId,
        active: staff.active,
        businessName: tenants.name,
        tenantStatus: tenants.status,
      })
      .from(staff)
      .innerJoin(tenants, eq(tenants.id, staff.tenantId))
      .where(eq(staff.accessToken, token.slice(0, 64)))
      .limit(1);
    if (!m || !m.active || m.tenantStatus !== 'active') throw new NotFoundException('This link is no longer active');
    return m;
  }
}
