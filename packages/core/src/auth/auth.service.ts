import { ConflictException, ForbiddenException, Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import type { LoginInput, MeResponse, SignupInput } from '@platform/shared';
import * as argon2 from 'argon2';
import { and, eq, isNull } from 'drizzle-orm';
import { CryptoService } from '../crypto/crypto.service';
import { auditLogs, Database, InjectDb, sessions, tenants, users } from '../database';
import { TenancyService } from '../tenancy/tenancy.service';
import type { AccessTokenPayload } from './auth.guard';
import { SessionCheck } from './session-check';

export interface ClientInfo {
  userAgent?: string;
  ip?: string;
}

export interface IssuedTokens {
  accessToken: string;
  refreshToken?: string;
  sessionId: string;
}

/** Password reset links stay valid this long. */
const RESET_TTL_SECONDS = 30 * 60;

/** A refresh token reused within this window is treated as a benign race between tabs, not theft. */
const REUSE_GRACE_MS = 30_000;

const BLOCKED_MESSAGE = 'This account has been blocked. Write to support if you think this is a mistake.';

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  /** Verified against when the email does not exist, so login timing doesn't reveal which emails are registered. */
  private readonly dummyHash = argon2.hash('timing-equaliser', { type: argon2.argon2id });

  constructor(
    @InjectDb() private readonly db: Database,
    private readonly jwt: JwtService,
    private readonly crypto: CryptoService,
    private readonly tenancy: TenancyService,
    private readonly config: ConfigService,
    private readonly sessionCheck: SessionCheck,
  ) {}

  async signup(input: SignupInput, client: ClientInfo): Promise<IssuedTokens> {
    const [existing] = await this.db.select({ id: users.id }).from(users).where(eq(users.email, input.email)).limit(1);
    if (existing) throw new ConflictException('An account with this email already exists');

    const passwordHash = await argon2.hash(input.password, { type: argon2.argon2id });
    const [user] = await this.db
      .insert(users)
      .values({ name: input.name, email: input.email, phone: input.phone, passwordHash })
      .returning();
    return this.startSession(user!.id, null, user!.isPlatformAdmin, client);
  }

  async login(input: LoginInput, client: ClientInfo): Promise<IssuedTokens> {
    const [user] = await this.db.select().from(users).where(eq(users.email, input.email)).limit(1);
    const ok = await argon2.verify(user?.passwordHash ?? (await this.dummyHash), input.password).catch(() => false);
    if (!user || !ok) throw new UnauthorizedException('Wrong email or password');
    if (user.blockedAt) throw new ForbiddenException(BLOCKED_MESSAGE);

    await this.db.update(users).set({ lastLoginAt: new Date() }).where(eq(users.id, user.id));
    const [first] = await this.tenancy.listMemberships(user.id);
    return this.startSession(user.id, first?.tenantId ?? null, user.isPlatformAdmin, client);
  }

  /**
   * Signs in (or signs up) a user whose email Google has verified. An existing account with the same
   * email is reused, so people who signed up with a password can also use Google.
   */
  async loginWithGoogle(identity: { email: string; name: string }, client: ClientInfo): Promise<IssuedTokens & { isNew: boolean; hasTenant: boolean }> {
    let [user] = await this.db.select().from(users).where(eq(users.email, identity.email)).limit(1);
    let isNew = false;
    if (!user) {
      // No password is set for Google-only accounts: store a hash of a random secret nobody knows.
      const passwordHash = await argon2.hash(this.crypto.randomToken(32), { type: argon2.argon2id });
      [user] = await this.db
        .insert(users)
        .values({ name: identity.name, email: identity.email, passwordHash })
        .onConflictDoNothing({ target: users.email })
        .returning();
      if (!user) [user] = await this.db.select().from(users).where(eq(users.email, identity.email)).limit(1);
      else isNew = true;
    }
    if (!user) throw new UnauthorizedException();
    if (user.blockedAt) throw new ForbiddenException(BLOCKED_MESSAGE);

    await this.db.update(users).set({ lastLoginAt: new Date() }).where(eq(users.id, user.id));
    const [first] = await this.tenancy.listMemberships(user.id);
    const tokens = await this.startSession(user.id, first?.tenantId ?? null, user.isPlatformAdmin, client);
    return { ...tokens, isNew, hasTenant: !!first };
  }

  async findByEmail(email: string) {
    const [user] = await this.db.select().from(users).where(eq(users.email, email.trim().toLowerCase())).limit(1);
    return user ?? null;
  }

  /**
   * Signed, expiring reset token. It embeds a fingerprint of the current password hash, so it stops working
   * as soon as the password changes: single use without storing anything.
   */
  passwordResetToken(user: { id: string; passwordHash: string }, ttlSeconds = RESET_TTL_SECONDS): string {
    return this.crypto.sign({ p: 'pwreset', uid: user.id, fp: this.crypto.sha256(user.passwordHash).slice(0, 24) }, ttlSeconds);
  }

  /** Sets a new password from a reset token, signs out every other session, and signs this browser in. */
  async resetPassword(token: string, newPassword: string, client: ClientInfo): Promise<IssuedTokens> {
    const data = this.crypto.verify<{ p: string; uid: string; fp: string }>(token);
    const invalid = () => new UnauthorizedException('This reset link has expired or was already used. Ask for a new one.');
    if (!data || data.p !== 'pwreset') throw invalid();
    const [user] = await this.db.select().from(users).where(eq(users.id, data.uid)).limit(1);
    if (!user || this.crypto.sha256(user.passwordHash).slice(0, 24) !== data.fp) throw invalid();
    if (user.blockedAt) throw new ForbiddenException(BLOCKED_MESSAGE);

    const passwordHash = await argon2.hash(newPassword, { type: argon2.argon2id });
    await this.db.update(users).set({ passwordHash, lastLoginAt: new Date() }).where(eq(users.id, user.id));
    await this.revokeAll(user.id);
    const [first] = await this.tenancy.listMemberships(user.id);
    return this.startSession(user.id, first?.tenantId ?? null, user.isPlatformAdmin, client);
  }

  /** Rotates the refresh token. Reuse of an old token outside the grace window revokes every session. */
  async refresh(refreshToken: string, client: ClientInfo): Promise<IssuedTokens> {
    const [session] = await this.db
      .select()
      .from(sessions)
      .where(eq(sessions.tokenHash, this.crypto.sha256(refreshToken)))
      .limit(1);
    if (!session) throw new UnauthorizedException();

    if (session.revokedAt) {
      if (Date.now() - session.revokedAt.getTime() > REUSE_GRACE_MS) {
        this.logger.warn(`Refresh token reuse for user ${session.userId}; revoking all sessions`);
        await this.revokeAll(session.userId, 'reuse');
      }
      throw new UnauthorizedException();
    }
    if (session.expiresAt < new Date()) throw new UnauthorizedException('Session expired');
    // An absolute limit: refreshing keeps a session going, but never past SESSION_MAX_DAYS from sign-in.
    const signedInAt = session.signedInAt ?? session.createdAt;
    const maxDays = this.config.get<number>('SESSION_MAX_DAYS') ?? 90;
    if (Date.now() - signedInAt.getTime() > maxDays * 86_400_000) {
      await this.db.update(sessions).set({ revokedAt: new Date(), revokedReason: 'max_age' }).where(eq(sessions.id, session.id));
      throw new UnauthorizedException('For your security, please sign in again.');
    }

    const [user] = await this.db.select().from(users).where(eq(users.id, session.userId)).limit(1);
    if (!user || user.blockedAt) throw new UnauthorizedException();

    // Drop the active tenant if the membership was removed meanwhile (platform staff keep support access).
    let tenantId = session.activeTenantId;
    if (tenantId && !(await this.tenancy.getMembership(tenantId, user.id)) && !(user.isPlatformAdmin && (await this.tenancy.getTenant(tenantId)))) {
      tenantId = null;
    }

    await this.db.update(sessions).set({ revokedAt: new Date(), revokedReason: 'rotated' }).where(eq(sessions.id, session.id));
    return this.startSession(user.id, tenantId, user.isPlatformAdmin, client, signedInAt);
  }

  async logout(refreshToken: string | undefined) {
    if (!refreshToken) return;
    await this.db
      .update(sessions)
      .set({ revokedAt: new Date(), revokedReason: 'logout' })
      .where(and(eq(sessions.tokenHash, this.crypto.sha256(refreshToken)), isNull(sessions.revokedAt)));
    this.sessionCheck.forget();
  }

  /** Signs a person out everywhere: every device, at once (used for "log out of all devices", blocks, resets). */
  async revokeAll(userId: string, reason: 'all' | 'reuse' = 'all') {
    await this.db
      .update(sessions)
      .set({ revokedAt: new Date(), revokedReason: reason })
      .where(and(eq(sessions.userId, userId), isNull(sessions.revokedAt)));
    // Rotated sessions' last access tokens must stop too.
    await this.db
      .update(sessions)
      .set({ revokedReason: reason })
      .where(and(eq(sessions.userId, userId), eq(sessions.revokedReason, 'rotated')));
    this.sessionCheck.forget();
  }

  /**
   * Makes `tenantId` the active tenant for this session and returns a fresh access token.
   * Platform staff may open any business (support access); that is audit-logged.
   */
  async switchTenant(sessionId: string, userId: string, tenantId: string): Promise<IssuedTokens> {
    const [user] = await this.db.select().from(users).where(eq(users.id, userId)).limit(1);
    if (!user) throw new UnauthorizedException();
    const membership = await this.tenancy.getMembership(tenantId, userId);
    if (!membership) {
      if (!user.isPlatformAdmin || !(await this.tenancy.getTenant(tenantId))) throw new ForbiddenException('You are not a member of this business');
      await this.db.insert(auditLogs).values({ actorUserId: userId, tenantId, action: 'support.enter' });
    }
    const [session] = await this.db
      .update(sessions)
      .set({ activeTenantId: tenantId })
      .where(and(eq(sessions.id, sessionId), eq(sessions.userId, userId), isNull(sessions.revokedAt)))
      .returning();
    if (!session) throw new UnauthorizedException();
    const accessToken = await this.signAccess({ sub: userId, sid: sessionId, tid: tenantId, pa: user.isPlatformAdmin });
    return { accessToken, sessionId };
  }

  /** Leaves support access: back to the admin's own first business, or none. */
  async leaveSupport(sessionId: string, userId: string): Promise<IssuedTokens> {
    const [first] = await this.tenancy.listMemberships(userId);
    const [session] = await this.db
      .update(sessions)
      .set({ activeTenantId: first?.tenantId ?? null })
      .where(and(eq(sessions.id, sessionId), eq(sessions.userId, userId), isNull(sessions.revokedAt)))
      .returning();
    if (!session) throw new UnauthorizedException();
    const [user] = await this.db.select().from(users).where(eq(users.id, userId)).limit(1);
    const accessToken = await this.signAccess({ sub: userId, sid: sessionId, tid: first?.tenantId ?? null, pa: !!user?.isPlatformAdmin });
    return { accessToken, sessionId };
  }

  async me(userId: string, activeTenantId: string | null): Promise<MeResponse> {
    const [user] = await this.db.select().from(users).where(eq(users.id, userId)).limit(1);
    if (!user) throw new UnauthorizedException();
    const memberships: MeResponse['memberships'] = await this.tenancy.listMemberships(userId);
    if (activeTenantId && user.isPlatformAdmin && !memberships.some((m) => m.tenantId === activeTenantId)) {
      const [t] = await this.db.select({ name: tenants.name }).from(tenants).where(eq(tenants.id, activeTenantId)).limit(1);
      if (t) memberships.push({ tenantId: activeTenantId, tenantName: t.name, role: 'owner', support: true });
    }
    return {
      user: { id: user.id, name: user.name, email: user.email, isPlatformAdmin: user.isPlatformAdmin },
      activeTenantId: memberships.some((m) => m.tenantId === activeTenantId) ? activeTenantId : null,
      memberships,
    };
  }

  /** Session id travels inside the access token so tenant switching can update the right session. */
  async sessionIdFromAccess(token: string): Promise<string> {
    const payload = await this.jwt.verifyAsync<AccessTokenPayload>(token);
    return payload.sid;
  }

  private async startSession(userId: string, tenantId: string | null, isAdmin: boolean, client: ClientInfo, signedInAt = new Date()) {
    const refreshToken = this.crypto.randomToken();
    const days = this.config.get<number>('REFRESH_TTL_DAYS') ?? 30;
    const [session] = await this.db
      .insert(sessions)
      .values({
        userId,
        activeTenantId: tenantId,
        tokenHash: this.crypto.sha256(refreshToken),
        expiresAt: new Date(Date.now() + days * 86_400_000),
        signedInAt,
        userAgent: client.userAgent?.slice(0, 300),
        ip: client.ip,
      })
      .returning({ id: sessions.id });
    const accessToken = await this.signAccess({ sub: userId, sid: session!.id, tid: tenantId, pa: isAdmin });
    return { accessToken, refreshToken, sessionId: session!.id };
  }

  private signAccess(payload: AccessTokenPayload) {
    return this.jwt.signAsync(payload);
  }
}
