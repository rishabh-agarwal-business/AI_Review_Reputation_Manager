import { Body, Controller, Get, HttpCode, Logger, Post, Query, Req, Res } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Throttle } from '@nestjs/throttler';
import { loginSchema, resetPasswordSchema, signupSchema, switchTenantSchema } from '@platform/shared';
import type { LoginInput, ResetPasswordInput, SignupInput } from '@platform/shared';
import type { Request, Response } from 'express';
import { AuthUser, CurrentUser, Public } from '../common/decorators';
import { ZodPipe } from '../common/zod.pipe';
import { AuthCookies } from './auth-cookies.service';
import { AuthService, ClientInfo } from './auth.service';
import { ACCESS_COOKIE, REFRESH_COOKIE } from './cookies';
import { GoogleSignInService } from './google-signin.service';

const GOOGLE_STATE_COOKIE = 'g_oauth_state';
const GOOGLE_COOKIE_PATH = '/api/auth/google';

@Controller('auth')
export class AuthController {
  private readonly logger = new Logger(AuthController.name);

  constructor(
    private readonly auth: AuthService,
    private readonly cookies: AuthCookies,
    private readonly google: GoogleSignInService,
    private readonly config: ConfigService,
  ) {}

  /** Lets the web app show or hide the "Continue with Google" button. */
  /**
   * Cheap "is someone probably signed in here?" hint for public pages (e.g. to show "Dashboard" instead of
   * "Sign in"). Only checks that a session cookie exists; always 200, so anonymous visitors log no errors.
   */
  @Public()
  @Get('session')
  session(@Req() req: Request) {
    const c = (req.cookies ?? {}) as Record<string, string | undefined>;
    return { signedIn: !!(c[ACCESS_COOKIE] || c[REFRESH_COOKIE]) };
  }

  @Public()
  @Get('google/status')
  googleStatus() {
    return { enabled: this.google.configured };
  }

  /** Starts "Sign in with Google": sets a nonce cookie and redirects to Google's consent screen. */
  @Public()
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Get('google')
  googleStart(@Query('next') next: string | undefined, @Res() res: Response) {
    const web = this.config.get<string>('WEB_URL');
    if (!this.google.configured) return res.redirect(`${web}/login?error=google_unavailable`);
    const { url, nonce } = this.google.start(next);
    res.cookie(GOOGLE_STATE_COOKIE, nonce, {
      httpOnly: true,
      sameSite: 'lax',
      secure: this.config.get('NODE_ENV') === 'production',
      path: GOOGLE_COOKIE_PATH,
      maxAge: 10 * 60_000,
    });
    return res.redirect(url);
  }

  /** Google redirects here (through the web app's /api proxy). */
  @Public()
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Get('google/callback')
  async googleCallback(
    @Query('code') code: string | undefined,
    @Query('state') state: string | undefined,
    @Query('error') error: string | undefined,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const web = this.config.get<string>('WEB_URL');
    const nonce = req.cookies?.[GOOGLE_STATE_COOKIE] as string | undefined;
    res.clearCookie(GOOGLE_STATE_COOKIE, { path: GOOGLE_COOKIE_PATH });
    if (error || !code || !state) return res.redirect(`${web}/login?error=google_cancelled`);
    try {
      const { identity, next } = await this.google.finish(code, state, nonce);
      const result = await this.auth.loginWithGoogle(identity, clientInfo(req));
      this.cookies.issue(res, result);
      const dest = !result.hasTenant ? '/onboarding' : (next ?? '/dashboard');
      return res.redirect(`${web}${dest}`);
    } catch (err) {
      this.logger.warn(`Google sign-in failed: ${(err as Error).message}`);
      return res.redirect(`${web}/login?error=google_failed&message=${encodeURIComponent((err as Error).message)}`);
    }
  }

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

  /** Completes a password reset from the link sent by the product (e.g. on WhatsApp) and signs the user in. */
  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @HttpCode(200)
  @Post('reset-password')
  async resetPassword(@Body(new ZodPipe(resetPasswordSchema)) body: ResetPasswordInput, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    return this.cookies.issue(res, await this.auth.resetPassword(body.token, body.password, clientInfo(req)));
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

  /** Signs this person out of every device, this one included. */
  @HttpCode(204)
  @Post('logout-all')
  async logoutAll(@CurrentUser() user: AuthUser, @Res({ passthrough: true }) res: Response) {
    await this.auth.revokeAll(user.userId);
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

  @HttpCode(200)
  @Post('leave-support')
  async leaveSupport(@CurrentUser() user: AuthUser, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const sid = await this.auth.sessionIdFromAccess(accessTokenFrom(req));
    return this.cookies.issue(res, await this.auth.leaveSupport(sid, user.userId));
  }
}

export function clientInfo(req: Request): ClientInfo {
  return { userAgent: req.headers['user-agent'], ip: req.ip };
}

export function accessTokenFrom(req: Request): string {
  const header = req.headers.authorization;
  return header?.startsWith('Bearer ') ? header.slice(7) : (req.cookies?.[ACCESS_COOKIE] ?? '');
}
