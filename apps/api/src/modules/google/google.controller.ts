import { Body, Controller, Delete, Get, HttpCode, Logger, Param, ParseUUIDPipe, Post, Query, Res } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CurrentTenant, Public, RequireTenant, Roles, TenantRequestContext, ZodPipe } from '@platform/core';
import { linkGoogleLocationSchema } from '@platform/shared';
import type { LinkGoogleLocationInput } from '@platform/shared';
import type { Response } from 'express';
import { GoogleOAuthService } from './google-oauth.service';
import { GoogleService } from './google.service';

@Controller('google')
export class GoogleController {
  private readonly logger = new Logger(GoogleController.name);

  constructor(
    private readonly oauth: GoogleOAuthService,
    private readonly google: GoogleService,
    private readonly config: ConfigService,
  ) {}

  @RequireTenant()
  @Get('status')
  status(@CurrentTenant() t: TenantRequestContext) {
    return this.oauth.status(t.tenantId);
  }

  @Roles('owner', 'admin')
  @Get('connect-url')
  connectUrl(@CurrentTenant() t: TenantRequestContext) {
    return { url: this.oauth.authUrl(t.tenantId, t.userId) };
  }

  /** Google redirects here. The signed `state` identifies the tenant, so no session is needed. */
  @Public()
  @Get('callback')
  async callback(
    @Query('code') code: string | undefined,
    @Query('state') state: string | undefined,
    @Query('error') error: string | undefined,
    @Res() res: Response,
  ) {
    const back = `${this.config.get('WEB_URL')}/onboarding/google`;
    if (error || !code || !state) return res.redirect(`${back}?google=denied`);
    try {
      await this.oauth.handleCallback(code, state);
      return res.redirect(`${back}?google=connected`);
    } catch (err) {
      this.logger.warn(`Google callback failed: ${(err as Error).message}`);
      return res.redirect(`${back}?google=error&message=${encodeURIComponent((err as Error).message)}`);
    }
  }

  @Roles('owner', 'admin')
  @Get('locations')
  locations(@CurrentTenant() t: TenantRequestContext) {
    return this.google.listGoogleLocations(t.tenantId);
  }

  @Roles('owner', 'admin')
  @Post('link')
  link(@CurrentTenant() t: TenantRequestContext, @Body(new ZodPipe(linkGoogleLocationSchema)) body: LinkGoogleLocationInput) {
    return this.google.link(t.tenantId, body);
  }

  @Roles('owner', 'admin')
  @HttpCode(204)
  @Delete('link/:locationId')
  unlink(@CurrentTenant() t: TenantRequestContext, @Param('locationId', ParseUUIDPipe) locationId: string) {
    return this.google.unlink(t.tenantId, locationId);
  }

  @Roles('owner')
  @HttpCode(204)
  @Delete('connection')
  disconnect(@CurrentTenant() t: TenantRequestContext) {
    return this.oauth.disconnect(t.tenantId);
  }
}
