import { BadRequestException, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CryptoService, Database, InjectDb } from '@platform/core';
import { eq } from 'drizzle-orm';
import { googleConnections } from '../../db';

const SCOPES = ['openid', 'email', 'https://www.googleapis.com/auth/business.manage'];
const STATE_TTL_SECONDS = 600;

export class GoogleAuthError extends Error {}

interface TokenResponse {
  access_token: string;
  expires_in: number;
  refresh_token?: string;
  scope?: string;
  id_token?: string;
  error?: string;
  error_description?: string;
}

/** Google OAuth for Business Profile access. Stores only the encrypted refresh token. */
@Injectable()
export class GoogleOAuthService {
  private readonly logger = new Logger(GoogleOAuthService.name);
  private readonly accessCache = new Map<string, { token: string; expiresAt: number }>();

  constructor(
    @InjectDb() private readonly db: Database,
    private readonly crypto: CryptoService,
    private readonly config: ConfigService,
  ) {}

  get configured(): boolean {
    return !!(this.config.get('GOOGLE_CLIENT_ID') && this.config.get('GOOGLE_CLIENT_SECRET'));
  }

  private get redirectUri() {
    return `${this.config.get('API_URL')}/api/google/callback`;
  }

  authUrl(tenantId: string, userId: string): string {
    this.assertConfigured();
    const params = new URLSearchParams({
      client_id: this.config.getOrThrow('GOOGLE_CLIENT_ID'),
      redirect_uri: this.redirectUri,
      response_type: 'code',
      scope: SCOPES.join(' '),
      access_type: 'offline',
      prompt: 'consent',
      include_granted_scopes: 'true',
      state: this.crypto.sign({ tid: tenantId, uid: userId }, STATE_TTL_SECONDS),
    });
    return `https://accounts.google.com/o/oauth2/v2/auth?${params}`;
  }

  /** Handles the OAuth callback. Returns the tenant the connection was saved for. */
  async handleCallback(code: string, state: string): Promise<string> {
    this.assertConfigured();
    const st = this.crypto.verify<{ tid: string; uid: string }>(state);
    if (!st) throw new BadRequestException('This link expired. Please try connecting again.');

    const tokens = await this.tokenRequest({
      grant_type: 'authorization_code',
      code,
      redirect_uri: this.redirectUri,
    });
    if (!tokens.refresh_token) {
      throw new BadRequestException('Google did not return offline access. Remove the app from your Google account and try again.');
    }
    if (!tokens.scope?.includes('business.manage')) {
      throw new BadRequestException('Please allow access to manage your Business Profile.');
    }

    const values = {
      tenantId: st.tid,
      googleEmail: emailFromIdToken(tokens.id_token),
      refreshTokenEnc: this.crypto.encrypt(tokens.refresh_token),
      scope: tokens.scope,
      status: 'active' as const,
      lastError: null,
    };
    await this.db
      .insert(googleConnections)
      .values(values)
      .onConflictDoUpdate({ target: googleConnections.tenantId, set: values });
    this.accessCache.set(st.tid, { token: tokens.access_token, expiresAt: Date.now() + (tokens.expires_in - 60) * 1000 });
    return st.tid;
  }

  /** Returns a valid access token for the tenant, refreshing it when needed. */
  async accessToken(tenantId: string): Promise<string> {
    const cached = this.accessCache.get(tenantId);
    if (cached && cached.expiresAt > Date.now()) return cached.token;

    const [conn] = await this.db.select().from(googleConnections).where(eq(googleConnections.tenantId, tenantId)).limit(1);
    if (!conn || conn.status === 'revoked') throw new GoogleAuthError('Google Business Profile is not connected');

    try {
      const tokens = await this.tokenRequest({
        grant_type: 'refresh_token',
        refresh_token: this.crypto.decrypt(conn.refreshTokenEnc),
      });
      this.accessCache.set(tenantId, { token: tokens.access_token, expiresAt: Date.now() + (tokens.expires_in - 60) * 1000 });
      if (conn.status !== 'active') {
        await this.db.update(googleConnections).set({ status: 'active', lastError: null }).where(eq(googleConnections.id, conn.id));
      }
      return tokens.access_token;
    } catch (err) {
      const message = (err as Error).message;
      await this.db
        .update(googleConnections)
        .set({ status: 'error', lastError: message.slice(0, 500) })
        .where(eq(googleConnections.id, conn.id));
      throw new GoogleAuthError(`Google connection needs to be reconnected: ${message}`);
    }
  }

  async disconnect(tenantId: string) {
    const [conn] = await this.db.select().from(googleConnections).where(eq(googleConnections.tenantId, tenantId)).limit(1);
    if (!conn) return;
    try {
      await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(this.crypto.decrypt(conn.refreshTokenEnc))}`, {
        method: 'POST',
      });
    } catch (err) {
      this.logger.warn(`Token revoke failed for tenant ${tenantId}: ${(err as Error).message}`);
    }
    this.accessCache.delete(tenantId);
    await this.db.delete(googleConnections).where(eq(googleConnections.id, conn.id));
  }

  async status(tenantId: string) {
    const [conn] = await this.db
      .select({ email: googleConnections.googleEmail, status: googleConnections.status, lastError: googleConnections.lastError })
      .from(googleConnections)
      .where(eq(googleConnections.tenantId, tenantId))
      .limit(1);
    return { configured: this.configured, connected: conn?.status === 'active', ...(conn ?? {}) };
  }

  private async tokenRequest(params: Record<string, string>): Promise<TokenResponse> {
    const res = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: this.config.getOrThrow('GOOGLE_CLIENT_ID'),
        client_secret: this.config.getOrThrow('GOOGLE_CLIENT_SECRET'),
        ...params,
      }),
    });
    const body = (await res.json()) as TokenResponse;
    if (!res.ok || body.error) throw new Error(body.error_description ?? body.error ?? `HTTP ${res.status}`);
    return body;
  }

  private assertConfigured() {
    if (!this.configured) throw new ServiceUnavailableException('Google integration is not configured yet');
  }
}

function emailFromIdToken(idToken?: string): string | null {
  if (!idToken) return null;
  try {
    const payload = JSON.parse(Buffer.from(idToken.split('.')[1]!, 'base64url').toString('utf8')) as { email?: string };
    return payload.email ?? null;
  } catch {
    return null;
  }
}
