import { Controller, Get, Query } from '@nestjs/common';
import { CurrentTenant, RequireTenant, TenantRequestContext, ZodPipe } from '@platform/core';
import { z } from 'zod';
import { CompetitorsService } from './competitors.service';

const q = z.object({ location: z.string().uuid().optional() });

@RequireTenant()
@Controller('competitors')
export class CompetitorsController {
  constructor(private readonly competitors: CompetitorsService) {}

  /** Similar businesses near a branch on Google Maps, refreshed at most once a day. */
  @Get()
  list(@CurrentTenant() t: TenantRequestContext, @Query(new ZodPipe(q)) query: z.infer<typeof q>) {
    return this.competitors.view(t.tenantId, query.location);
  }
}
