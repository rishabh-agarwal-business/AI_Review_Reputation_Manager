import { Body, Controller, Get, HttpCode, Patch, Post, Req, Res, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  accessTokenFrom,
  AuthCookies,
  AuthService,
  AuthUser,
  CurrentTenant,
  CurrentUser,
  RequireTenant,
  Roles,
  TenantRequestContext,
  ZodPipe,
} from '@platform/core';
import { createBusinessSchema, updateBusinessSchema } from '@platform/shared';
import type { CreateBusinessInput, UpdateBusinessInput } from '@platform/shared';
import type { Request, Response } from 'express';
import { z } from 'zod';

const verificationRequestSchema = z.object({
  note: z.string().trim().min(10, 'Tell us in a sentence how you run this business').max(1000),
});
import { BusinessService } from './business.service';

@Controller('business')
export class BusinessController {
  constructor(
    private readonly business: BusinessService,
    private readonly auth: AuthService,
    private readonly cookies: AuthCookies,
  ) {}

  /** Onboarding step 1: creates the business and makes it the session's active tenant. */
  @Post()
  async create(
    @CurrentUser() user: AuthUser,
    @Body(new ZodPipe(createBusinessSchema)) body: CreateBusinessInput,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const tenant = await this.business.create(user.userId, body);
    const sid = await this.auth.sessionIdFromAccess(accessTokenFrom(req));
    const tokens = await this.auth.switchTenant(sid, user.userId, tenant.id);
    return { tenantId: tenant.id, ...this.cookies.issue(res, tokens) };
  }

  @RequireTenant()
  @Get()
  get(@CurrentTenant() t: TenantRequestContext) {
    return this.business.get(t.tenantId);
  }

  @Roles('owner', 'admin')
  @Post('verification-request')
  requestVerification(@CurrentTenant() t: TenantRequestContext, @Body(new ZodPipe(verificationRequestSchema)) body: { note: string }) {
    return this.business.requestVerification(t.tenantId, body.note);
  }

  @Roles('owner', 'admin')
  @Patch()
  update(@CurrentTenant() t: TenantRequestContext, @Body(new ZodPipe(updateBusinessSchema)) body: UpdateBusinessInput) {
    return this.business.update(t.tenantId, body);
  }

  @Roles('owner', 'admin')
  @Post('logo')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 2 * 1024 * 1024 } }))
  uploadLogo(@CurrentTenant() t: TenantRequestContext, @UploadedFile() file: Express.Multer.File) {
    return this.business.uploadLogo(t.tenantId, file);
  }

  @Roles('owner', 'admin')
  @HttpCode(200)
  @Post('complete-onboarding')
  complete(@CurrentTenant() t: TenantRequestContext) {
    return this.business.completeOnboarding(t.tenantId);
  }
}
