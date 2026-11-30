import { Controller, Get, Query } from '@nestjs/common';
import { CurrentTenant, RequireTenant, TenantRequestContext, ZodPipe } from '@platform/core';
import { z } from 'zod';
import { DashboardService } from './dashboard.service';

const q = z.object({ days: z.coerce.number().refine((d) => [7, 30, 90, 365].includes(d)).default(30) });

@RequireTenant()
@Controller('dashboard')
export class DashboardController {
  constructor(private readonly dashboard: DashboardService) {}

  @Get()
  overview(@CurrentTenant() t: TenantRequestContext, @Query(new ZodPipe(q)) query: z.infer<typeof q>) {
    return this.dashboard.overview(t.tenantId, query.days);
  }
}
