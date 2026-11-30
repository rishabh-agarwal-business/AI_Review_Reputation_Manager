import { BadRequestException, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CryptoService } from '../crypto/crypto.service';

/** Sign-in only needs identity scopes. Business Profile access is a separate, later consent. */
const SCOPES = ['openid', 'email', 'profile'];
const STATE_TTL_SECONDS = 600;
const ISSUERS = new Set(['https://accounts.google.com', 'accounts.google.com']);

export interface GoogleIdentity {
  sub: string;
  email: string;
  name: string;
}

interface IdTokenClaims {
  iss?: string;
  aud?: string;
  sub?: string;
  exp?: number;
  email?: string;
  email_verified?: boolean | string;
  name?: string;
  given_name?: string;
}

/**
 * "Sign in with Google" (OpenID Connect authorization-code flow).
 *
 * The id_token comes straight from Google's token endpoint over TLS in exchange for our client secret,
 * so (per OIDC Core 3.1.3.7) its claims are trusted after checking issuer, audience and expiry.
 * CSRF / login-fixation is prevented by binding the signed `state` to a nonce kept in an httpOnly cookie.
 */
@Injectable()
export class GoogleSignInService {
  private readonly logger = new Logger(GoogleSignInService.name);

  constructor(
    private readonly config: ConfigService,
    private readonly crypto: CryptoService,
  ) {}

  get configured(): boolean {
    return !!(this.config.get('GOOGLE_CLIENT_ID') && this.config.get('GOOGLE_CLIENT_SECRET'));
  }

  /** Google redirects back through the web app's /api proxy, so auth cookies are first-party. */
  get redirectUri(): string {
    return `${this.config.get('WEB_URL')}/api/auth/google/callback`;
  }

  /** Returns the Google consent URL plus the nonce to store in a cookie. */
  start(next?: string): { url: string; nonce: string } {
    this.assertConfigured();
    const nonce = this.crypto.randomToken(16);
    const params = new URLSearchParams({
      client_id: this.config.getOrThrow('GOOGLE_CLIENT_ID'),
      redirect_uri: this.redirectUri,
      response_type: 'code',
      scope: SCOPES.join(' '),
      prompt: 'select_account',
      state: this.crypto.sign({ n: nonce, next: safeNext(next) }, STATE_TTL_SECONDS),
    });
    return { url: `https://accounts.google.com/o/oauth2/v2/auth?${params}`, nonce };
  }

  /** Verifies state against the cookie nonce, exchanges the code, and returns the verified identity. */
  async finish(code: string, state: string, cookieNonce: string | undefined): Promise<{ identity: GoogleIdentity; next: string | null }> {
    this.assertConfigured();
    const st = this.crypto.verify<{ n: string; next: string | null }>(state);
    if (!st || !cookieNonce || st.n !== cookieNonce) throw new BadRequestException('This sign-in link expired. Please try again.');

    const res = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code,
        redirect_uri: this.redirectUri,
        client_id: this.config.getOrThrow('GOOGLE_CLIENT_ID'),
        client_secret: this.config.getOrThrow('GOOGLE_CLIENT_SECRET'),
      }),
    });
    const body = (await res.json().catch(() => ({}))) as { id_token?: string; error?: string; error_description?: string };
    if (!res.ok || !body.id_token) {
      this.logger.warn(`Google token exchange failed: ${body.error ?? res.status} ${body.error_description ?? ''}`);
      throw new BadRequestException('Google sign-in failed. Please try again.');
    }

    const c = decodeClaims(body.id_token);
    if (!c || !ISSUERS.has(c.iss ?? '') || c.aud !== this.config.get('GOOGLE_CLIENT_ID')) {
      throw new BadRequestException('Google sign-in could not be verified.');
    }
    if (!c.exp || c.exp * 1000 < Date.now()) throw new BadRequestException('Google sign-in expired. Please try again.');
    if (!c.sub || !c.email) throw new BadRequestException('Google did not share an email address.');
    if (c.email_verified !== true && c.email_verified !== 'true') {
      throw new BadRequestException('Please verify your Google email address first.');
    }
    const email = c.email.trim().toLowerCase();
    const name = (c.name || c.given_name || email.split('@')[0] || 'there').slice(0, 80);
    return { identity: { sub: c.sub, email, name }, next: st.next };
  }

  private assertConfigured() {
    if (!this.configured) throw new ServiceUnavailableException('Google sign-in is not configured.');
  }
}

function decodeClaims(idToken: string): IdTokenClaims | null {
  try {
    return JSON.parse(Buffer.from(idToken.split('.')[1] ?? '', 'base64url').toString('utf8')) as IdTokenClaims;
  } catch {
    return null;
  }
}

/** Only same-site relative paths are allowed as post-login destinations (no open redirects). */
export function safeNext(next?: string | null): string | null {
  if (!next || !next.startsWith('/') || next.startsWith('//') || next.startsWith('/\\')) return null;
  return next.slice(0, 200);
}
