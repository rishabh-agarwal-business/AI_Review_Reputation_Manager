import type { CookieOptions, Response } from 'express';

export const ACCESS_COOKIE = 'access_token';
export const REFRESH_COOKIE = 'refresh_token';
/** Refresh cookie is only sent to the auth endpoints. The web app proxies /api/* to the API. */
export const REFRESH_COOKIE_PATH = '/api/auth';

export interface CookieSettings {
  secure: boolean;
  domain?: string;
  accessTtlSeconds: number;
  refreshTtlDays: number;
}

export function setAuthCookies(res: Response, s: CookieSettings, access: string, refresh?: string) {
  const base: CookieOptions = { httpOnly: true, secure: s.secure, sameSite: 'lax', domain: s.domain };
  res.cookie(ACCESS_COOKIE, access, { ...base, path: '/', maxAge: s.accessTtlSeconds * 1000 });
  if (refresh) {
    res.cookie(REFRESH_COOKIE, refresh, {
      ...base,
      path: REFRESH_COOKIE_PATH,
      maxAge: s.refreshTtlDays * 86_400_000,
    });
  }
}

export function clearAuthCookies(res: Response, s: Pick<CookieSettings, 'domain'>) {
  res.clearCookie(ACCESS_COOKIE, { path: '/', domain: s.domain });
  res.clearCookie(REFRESH_COOKIE, { path: REFRESH_COOKIE_PATH, domain: s.domain });
}
