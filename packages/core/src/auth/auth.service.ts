import { ConflictException, ForbiddenException, Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import type { LoginInput, MeResponse, SignupInput } from '@platform/shared';
import * as argon2 from 'argon2';
import { and, eq, isNull } from 'drizzle-orm';
import { CryptoService } from '../crypto/crypto.service';
import { Database, InjectDb, sessions, users } from '../database';
import { TenancyService } from '../tenancy/tenancy.service';
import type { AccessTokenPayload } from './auth.guard';

export interface ClientInfo {
  userAgent?: string;
  ip?: string;
}

export interface IssuedTokens {
  accessToken: string;
  refreshToken?: string;
  sessionId: string;
}

/** A refresh token reused within this window is treated as a benign race between tabs, not theft. */
const REUSE_GRACE_MS = 30_000;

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

    await this.db.update(users).set({ lastLoginAt: new Date() }).where(eq(users.id, user.id));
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
        await this.revokeAll(session.userId);
      }
      throw new UnauthorizedException();
    }
    if (session.expiresAt < new Date()) throw new UnauthorizedException('Session expired');

    const [user] = await this.db.select().from(users).where(eq(users.id, session.userId)).limit(1);
    if (!user) throw new UnauthorizedException();

    // Drop the active tenant if the membership was removed meanwhile.
    let tenantId = session.activeTenantId;
    if (tenantId && !(await this.tenancy.getMembership(tenantId, user.id))) tenantId = null;

    await this.db.update(sessions).set({ revokedAt: new Date() }).where(eq(sessions.id, session.id));
    return this.startSession(user.id, tenantId, user.isPlatformAdmin, client);
  }

  async logout(refreshToken: string | undefined) {
    if (!refreshToken) return;
    await this.db
      .update(sessions)
      .set({ revokedAt: new Date() })
      .where(and(eq(sessions.tokenHash, this.crypto.sha256(refreshToken)), isNull(sessions.revokedAt)));
  }

  async revokeAll(userId: string) {
    await this.db
      .update(sessions)
      .set({ revokedAt: new Date() })
      .where(and(eq(sessions.userId, userId), isNull(sessions.revokedAt)));
  }

  /** Makes `tenantId` the active tenant for this session and returns a fresh access token. */
  async switchTenant(sessionId: string, userId: string, tenantId: string): Promise<IssuedTokens> {
    const membership = await this.tenancy.getMembership(tenantId, userId);
    if (!membership) throw new ForbiddenException('You are not a member of this business');
    const [session] = await this.db
      .update(sessions)
      .set({ activeTenantId: tenantId })
      .where(and(eq(sessions.id, sessionId), eq(sessions.userId, userId), isNull(sessions.revokedAt)))
      .returning();
    if (!session) throw new UnauthorizedException();
    const [user] = await this.db.select().from(users).where(eq(users.id, userId)).limit(1);
    const accessToken = await this.signAccess({ sub: userId, sid: sessionId, tid: tenantId, pa: !!user?.isPlatformAdmin });
    return { accessToken, sessionId };
  }

  async me(userId: string, activeTenantId: string | null): Promise<MeResponse> {
    const [user] = await this.db.select().from(users).where(eq(users.id, userId)).limit(1);
    if (!user) throw new UnauthorizedException();
    const memberships = await this.tenancy.listMemberships(userId);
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

  private async startSession(userId: string, tenantId: string | null, isAdmin: boolean, client: ClientInfo) {
    const refreshToken = this.crypto.randomToken();
    const days = this.config.get<number>('REFRESH_TTL_DAYS') ?? 30;
    const [session] = await this.db
      .insert(sessions)
      .values({
        userId,
        activeTenantId: tenantId,
        tokenHash: this.crypto.sha256(refreshToken),
        expiresAt: new Date(Date.now() + days * 86_400_000),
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
