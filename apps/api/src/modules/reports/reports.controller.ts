import { Body, Controller, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { CurrentTenant, RequireTenant, Roles, TenantRequestContext, ZodPipe } from '@platform/core';
import { z } from 'zod';
import { PlanLimits } from '../../billing/plan-limits';
import { MONTH_RE, previousMonth } from './month';
import { ReportsService } from './reports.service';

const listQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(24).default(12),
});
const generateSchema = z.object({ month: z.string().regex(MONTH_RE).optional() });

@RequireTenant()
@Controller('reports')
export class ReportsController {
  constructor(
    private readonly reports: ReportsService,
    private readonly limits: PlanLimits,
  ) {}

  @Get()
  async list(@CurrentTenant() t: TenantRequestContext, @Query(new ZodPipe(listQuery)) q: z.infer<typeof listQuery>) {
    const [page, enabled] = await Promise.all([this.reports.list(t.tenantId, q), this.limits.hasFeature(t.tenantId, 'monthlyReport')]);
    return { ...page, enabled };
  }

  @Get(':month')
  get(@CurrentTenant() t: TenantRequestContext, @Param('month') month: string) {
    return this.reports.get(t.tenantId, month);
  }

  /** Builds (or rebuilds) a report now. Defaults to last month; the current month gives a "so far" report. */
  @Roles('owner', 'admin')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @HttpCode(200)
  @Post('generate')
  async generate(@CurrentTenant() t: TenantRequestContext, @Body(new ZodPipe(generateSchema)) body: z.infer<typeof generateSchema>) {
    await this.limits.assertFeature(t.tenantId, 'monthlyReport', 'The monthly AI report');
    return this.reports.generate(t.tenantId, body.month ?? previousMonth());
  }
}
