import { Body, Controller, ForbiddenException, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Put, Query, Req, Res } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SkipThrottle } from '@nestjs/throttler';
import { BillingService, CurrentTenant, PlatformAdminOnly, Public, RequireTenant, Roles, TenantRequestContext, ZodPipe } from '@platform/core';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { ADDONS, VOICE_MINUTES_PER_MONTH } from '../../billing/plans';
import { streamAuthorized } from './voice.gateway';
import { VoiceService } from './voice.service';

const VOICES = ['marin', 'cedar', 'coral', 'sage', 'shimmer', 'verse', 'ash', 'ballad', 'alloy', 'echo'] as const;
const settingsSchema = z
  .object({
    enabled: z.boolean(),
    greeting: z
      .string()
      .trim()
      .max(300)
      .nullable()
      .transform((v) => v || null),
    voice: z.enum(VOICES),
    followUp: z.boolean(),
    transfer: z.boolean(),
  })
  .partial();
const assignSchema = z.object({
  exophone: z
    .string()
    .trim()
    .nullable()
    .transform((v, ctx) => {
      if (!v) return null;
      let d = v.replace(/\D/g, '');
      if (d.length === 11 && d.startsWith('0')) d = `91${d.slice(1)}`;
      if (d.length === 10) d = `91${d}`;
      if (!/^91\d{10}$/.test(d)) {
        ctx.addIssue({ code: 'custom', message: 'Enter the ExoPhone, e.g. 080 4718 0000' });
        return z.NEVER;
      }
      return d;
    }),
});

@Controller('voice')
export class VoiceController {
  constructor(
    private readonly voice: VoiceService,
    private readonly billing: BillingService,
    private readonly config: ConfigService,
  ) {}

  @RequireTenant()
  @Get()
  async overview(@CurrentTenant() t: TenantRequestContext) {
    const hasAddon = await this.billing.hasAddon(t.tenantId, ADDONS.voice);
    if (!hasAddon) return { hasAddon, settings: null, calls: [], minutes: null };
    const [settings, calls, used] = await Promise.all([this.voice.settings(t.tenantId), this.voice.listCalls(t.tenantId), this.voice.minutesUsed(t.tenantId)]);
    return { hasAddon, settings, calls, minutes: { used, included: VOICE_MINUTES_PER_MONTH }, voices: VOICES };
  }

  @RequireTenant()
  @Get('calls/:id')
  call(@CurrentTenant() t: TenantRequestContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.voice.call(t.tenantId, id);
  }

  @Roles('owner', 'admin')
  @Put('settings')
  async save(@CurrentTenant() t: TenantRequestContext, @Body(new ZodPipe(settingsSchema)) body: z.infer<typeof settingsSchema>) {
    await this.billing.assertAddon(t.tenantId, ADDONS.voice);
    return this.voice.saveSettings(t.tenantId, body);
  }

  @Roles('owner', 'admin')
  @HttpCode(200)
  @Post('request-number')
  async requestNumber(@CurrentTenant() t: TenantRequestContext) {
    await this.billing.assertAddon(t.tenantId, ADDONS.voice);
    return this.voice.requestNumber(t.tenantId);
  }

  /** Platform staff: assign the ExoPhone bought for this business in Exotel. */
  @PlatformAdminOnly()
  @Put('admin/:tenantId/number')
  assign(@Param('tenantId', ParseUUIDPipe) tenantId: string, @Body(new ZodPipe(assignSchema)) body: z.infer<typeof assignSchema>) {
    return this.voice.assignNumber(tenantId, body.exophone);
  }

  /**
   * Exotel Passthru after the Voicebot applet. 200 → the flow's next step connects the caller to the owner;
   * 302 → hang up. Exotel sends CallSid (and RecordingUrl if recording is on) as query parameters.
   */
  @Public()
  @SkipThrottle()
  @Get('exotel/after-bot')
  async afterBot(@Req() req: Request, @Res() res: Response, @Query('CallSid') callSid?: string, @Query('RecordingUrl') recordingUrl?: string) {
    if (!streamAuthorized(req.headers.authorization, this.config.get('VOICE_STREAM_USER'), this.config.get('VOICE_STREAM_PASSWORD'))) throw new ForbiddenException();
    const connect = callSid ? await this.voice.shouldConnectToOwner(callSid, recordingUrl) : true;
    res.status(connect ? HttpStatus.OK : HttpStatus.FOUND).send(connect ? 'connect' : 'hangup');
  }
}
