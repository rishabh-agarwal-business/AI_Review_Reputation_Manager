import { Body, Controller, Get, HttpCode, Post, Req, Res } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { loginSchema, signupSchema, switchTenantSchema } from '@platform/shared';
import type { LoginInput, SignupInput } from '@platform/shared';
import type { Request, Response } from 'express';
import { AuthUser, CurrentUser, Public } from '../common/decorators';
import { ZodPipe } from '../common/zod.pipe';
import { AuthCookies } from './auth-cookies.service';
import { AuthService, ClientInfo } from './auth.service';
import { ACCESS_COOKIE, REFRESH_COOKIE } from './cookies';

@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly cookies: AuthCookies,
  ) {}

  @Public()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('signup')
  async signup(@Body(new ZodPipe(signupSchema)) body: SignupInput, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    return this.cookies.issue(res, await this.auth.signup(body, clientInfo(req)));
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @HttpCode(200)
  @Post('login')
  async login(@Body(new ZodPipe(loginSchema)) body: LoginInput, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    return this.cookies.issue(res, await this.auth.login(body, clientInfo(req)));
  }

  @Public()
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @HttpCode(200)
  @Post('refresh')
  async refresh(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const token = req.cookies?.[REFRESH_COOKIE] ?? (req.body as { refreshToken?: string } | undefined)?.refreshToken;
    try {
      return this.cookies.issue(res, await this.auth.refresh(token ?? '', clientInfo(req)));
    } catch (e) {
      this.cookies.clear(res);
      throw e;
    }
  }

  @Public()
  @HttpCode(204)
  @Post('logout')
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    await this.auth.logout(req.cookies?.[REFRESH_COOKIE]);
    this.cookies.clear(res);
  }

  @Get('me')
  me(@CurrentUser() user: AuthUser) {
    return this.auth.me(user.userId, user.tenantId);
  }

  @HttpCode(200)
  @Post('switch-tenant')
  async switchTenant(
    @CurrentUser() user: AuthUser,
    @Body(new ZodPipe(switchTenantSchema)) body: { tenantId: string },
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const sid = await this.auth.sessionIdFromAccess(accessTokenFrom(req));
    return this.cookies.issue(res, await this.auth.switchTenant(sid, user.userId, body.tenantId));
  }
}

export function clientInfo(req: Request): ClientInfo {
  return { userAgent: req.headers['user-agent'], ip: req.ip };
}

export function accessTokenFrom(req: Request): string {
  const header = req.headers.authorization;
  return header?.startsWith('Bearer ') ? header.slice(7) : (req.cookies?.[ACCESS_COOKIE] ?? '');
}
