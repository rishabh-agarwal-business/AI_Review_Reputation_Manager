import { Body, Controller, HttpCode, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { Public, ZodPipe } from '@platform/core';
import { feedbackSchema, funnelRateSchema } from '@platform/shared';
import type { FeedbackInput } from '@platform/shared';
import { FunnelService } from './funnel.service';

@Public()
@Throttle({ default: { limit: 30, ttl: 60_000 } })
@Controller('public/funnel')
export class FunnelController {
  constructor(private readonly funnel: FunnelService) {}

  @Post(':slug/visits')
  start(@Param('slug') slug: string, @Query('t') token?: string, @Query('src') source?: string) {
    return this.funnel.startVisit(slug.slice(0, 80), { token: token?.slice(0, 40), source });
  }

  @HttpCode(200)
  @Post('visits/:id/rate')
  rate(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(funnelRateSchema)) body: { rating: number }) {
    return this.funnel.rate(id, body.rating);
  }

  @HttpCode(204)
  @Post('visits/:id/google')
  google(@Param('id', ParseUUIDPipe) id: string) {
    return this.funnel.clickedGoogle(id);
  }

  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('visits/:id/feedback')
  feedback(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(feedbackSchema)) body: FeedbackInput) {
    return this.funnel.submitFeedback(id, body);
  }
}
