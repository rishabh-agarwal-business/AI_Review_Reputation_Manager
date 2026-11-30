import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { CurrentTenant, RequireTenant, Roles, TenantRequestContext, ZodPipe } from '@platform/core';
import { REPLY_LANGUAGES } from '@platform/shared';
import { z } from 'zod';
import { ReviewSyncService } from './review-sync.service';
import { ReviewsService } from './reviews.service';

const listQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  locationId: z.string().uuid().optional(),
  id: z.string().uuid().optional(),
  rating: z.coerce.number().int().min(1).max(5).optional(),
  maxRating: z.coerce.number().int().min(1).max(5).optional(),
  /** Free text: matches the review text or the reviewer's name. */
  q: z.string().trim().max(100).optional(),
  sentiment: z.enum(['positive', 'neutral', 'negative']).optional(),
  replied: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => (v === undefined ? undefined : v === 'true')),
});
const draftSchema = z.object({
  language: z.enum(REPLY_LANGUAGES).optional(),
  instructions: z.string().trim().max(300).optional(),
});
const postSchema = z.object({ text: z.string().trim().min(1).max(4096) });

@RequireTenant()
@Controller('reviews')
export class ReviewsController {
  constructor(
    private readonly reviews: ReviewsService,
    private readonly sync: ReviewSyncService,
  ) {}

  @Get()
  list(@CurrentTenant() t: TenantRequestContext, @Query(new ZodPipe(listQuery)) q: z.infer<typeof listQuery>) {
    return this.reviews.list(t.tenantId, q);
  }

  @Get('summary')
  summary(@CurrentTenant() t: TenantRequestContext) {
    return this.reviews.summary(t.tenantId);
  }

  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Post(':id/draft')
  draft(
    @CurrentTenant() t: TenantRequestContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(draftSchema)) body: z.infer<typeof draftSchema>,
  ) {
    return this.reviews.draft(t.tenantId, id, body);
  }

  @Roles('owner', 'admin', 'manager')
  @HttpCode(200)
  @Post(':id/reply')
  reply(
    @CurrentTenant() t: TenantRequestContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(postSchema)) body: z.infer<typeof postSchema>,
  ) {
    return this.reviews.post(t.tenantId, id, body.text, { userId: t.userId, source: 'app' });
  }

  @Throttle({ default: { limit: 3, ttl: 60_000 } })
  @HttpCode(202)
  @Post('sync')
  async syncNow(@CurrentTenant() t: TenantRequestContext) {
    const summary = await this.reviews.summary(t.tenantId);
    const linked = summary.locations.filter((l) => l.linked);
    await Promise.all(linked.map((l) => this.sync.enqueueLocation(l.id)));
    return { queued: linked.length };
  }
}
