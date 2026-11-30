import { Body, Controller, Get, HttpCode, Inject, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import { AuthUser, CurrentUser, PlatformAdminOnly } from '../common/decorators';
import { ZodPipe } from '../common/zod.pipe';
import { BILLING_OPTIONS, BillingOptions } from '../billing/plans';
import { AdminService } from './admin.service';

const listQuery = z.object({
  search: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});
const auditQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});
const statusSchema = z.object({ status: z.enum(['active', 'suspended']), reason: z.string().max(300).optional() });
const trialSchema = z.object({ days: z.number().int().min(1).max(90) });

@PlatformAdminOnly()
@Controller('admin')
export class AdminController {
  constructor(
    private readonly admin: AdminService,
    @Inject(BILLING_OPTIONS) private readonly billing: BillingOptions,
  ) {}

  @Get('metrics')
  metrics() {
    return this.admin.metrics(this.billing.plans);
  }

  @Get('tenants')
  tenants(@Query(new ZodPipe(listQuery)) q: z.infer<typeof listQuery>) {
    return this.admin.listTenants(q);
  }

  @Get('tenants/:id/audit')
  audit(@Param('id', ParseUUIDPipe) id: string, @Query(new ZodPipe(auditQuery)) q: z.infer<typeof auditQuery>) {
    return this.admin.auditLog(id, q);
  }

  @HttpCode(204)
  @Post('tenants/:id/status')
  setStatus(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(statusSchema)) body: z.infer<typeof statusSchema>) {
    return this.admin.setStatus(u.userId, id, body.status, body.reason);
  }

  @HttpCode(200)
  @Post('tenants/:id/extend-trial')
  extendTrial(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(trialSchema)) body: z.infer<typeof trialSchema>) {
    return this.admin.extendTrial(u.userId, id, body.days);
  }
}
