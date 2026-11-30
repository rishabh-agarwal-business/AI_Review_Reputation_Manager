import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { CurrentTenant, RequireTenant, Roles, TenantRequestContext, ZodPipe } from '@platform/core';
import { locationSchema } from '@platform/shared';
import type { LocationInput } from '@platform/shared';
import { LocationsService } from './locations.service';

@Controller('locations')
export class LocationsController {
  constructor(private readonly locations: LocationsService) {}

  @RequireTenant()
  @Get()
  list(@CurrentTenant() t: TenantRequestContext) {
    return this.locations.list(t.tenantId);
  }

  @Roles('owner', 'admin')
  @Post()
  create(@CurrentTenant() t: TenantRequestContext, @Body(new ZodPipe(locationSchema)) body: LocationInput) {
    return this.locations.create(t.tenantId, body);
  }

  @Roles('owner', 'admin')
  @Patch(':id')
  update(
    @CurrentTenant() t: TenantRequestContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(locationSchema.partial())) body: Partial<LocationInput>,
  ) {
    return this.locations.update(t.tenantId, id, body);
  }

  @Roles('owner', 'admin')
  @HttpCode(204)
  @Delete(':id')
  remove(@CurrentTenant() t: TenantRequestContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.locations.remove(t.tenantId, id);
  }
}
