import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Response } from 'express';
import type { IssuedTokens } from './auth.service';
import { clearAuthCookies, CookieSettings, setAuthCookies } from './cookies';

/** Writes auth cookies. Product controllers use it too, e.g. after creating a tenant during onboarding. */
@Injectable()
export class AuthCookies {
  private readonly settings: CookieSettings;

  constructor(config: ConfigService) {
    this.settings = {
      secure: config.get('NODE_ENV') === 'production',
      domain: config.get<string>('COOKIE_DOMAIN') || undefined,
      accessTtlSeconds: config.get<number>('JWT_ACCESS_TTL_SECONDS') ?? 900,
      refreshTtlDays: config.get<number>('REFRESH_TTL_DAYS') ?? 30,
    };
  }

  /** Sets cookies for browsers and returns the access token for API/mobile clients. */
  issue(res: Response, tokens: IssuedTokens) {
    setAuthCookies(res, this.settings, tokens.accessToken, tokens.refreshToken);
    return { accessToken: tokens.accessToken, expiresIn: this.settings.accessTtlSeconds };
  }

  clear(res: Response) {
    clearAuthCookies(res, this.settings);
  }
}
