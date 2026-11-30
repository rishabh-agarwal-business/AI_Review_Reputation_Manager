import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { CurrentTenant, RequireTenant, Roles, TenantRequestContext, ZodPipe } from '@platform/core';
import { staffSchema } from '@platform/shared';
import type { StaffInput } from '@platform/shared';
import { z } from 'zod';
import { StaffService } from './staff.service';

const updateStaffSchema = staffSchema.partial().extend({ active: z.boolean().optional() });

@Controller('staff')
export class StaffController {
  constructor(private readonly staff: StaffService) {}

  @RequireTenant()
  @Get()
  list(@CurrentTenant() t: TenantRequestContext) {
    return this.staff.list(t.tenantId);
  }

  @Roles('owner', 'admin', 'manager')
  @Post()
  create(@CurrentTenant() t: TenantRequestContext, @Body(new ZodPipe(staffSchema)) body: StaffInput) {
    return this.staff.create(t.tenantId, body);
  }

  @Roles('owner', 'admin', 'manager')
  @Patch(':id')
  update(
    @CurrentTenant() t: TenantRequestContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(updateStaffSchema)) body: z.infer<typeof updateStaffSchema>,
  ) {
    return this.staff.update(t.tenantId, id, body);
  }

  @Roles('owner', 'admin', 'manager')
  @HttpCode(200)
  @Post(':id/rotate-link')
  rotate(@CurrentTenant() t: TenantRequestContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.staff.rotateLink(t.tenantId, id);
  }

  @Roles('owner', 'admin')
  @HttpCode(204)
  @Delete(':id')
  remove(@CurrentTenant() t: TenantRequestContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.staff.remove(t.tenantId, id);
  }
}
