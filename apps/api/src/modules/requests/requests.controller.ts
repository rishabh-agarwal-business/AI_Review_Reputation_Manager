import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { CurrentTenant, RequireTenant, TenantRequestContext, ZodPipe } from '@platform/core';
import { createReviewRequestSchema, REQUEST_STATUSES } from '@platform/shared';
import type { CreateReviewRequestInput } from '@platform/shared';
import { z } from 'zod';
import { RequestsService } from './requests.service';

const listQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
  locationId: z.string().uuid().optional(),
  status: z.enum(REQUEST_STATUSES).optional(),
});

@RequireTenant()
@Controller('review-requests')
export class RequestsController {
  constructor(private readonly requests: RequestsService) {}

  @Post()
  create(@CurrentTenant() t: TenantRequestContext, @Body(new ZodPipe(createReviewRequestSchema)) body: CreateReviewRequestInput) {
    return this.requests.create(t.tenantId, body, { userId: t.userId });
  }

  @Get()
  list(@CurrentTenant() t: TenantRequestContext, @Query(new ZodPipe(listQuery)) q: z.infer<typeof listQuery>) {
    return this.requests.list(t.tenantId, q);
  }

  @HttpCode(204)
  @Post(':id/cancel')
  cancel(@CurrentTenant() t: TenantRequestContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.requests.cancel(t.tenantId, id);
  }
}
