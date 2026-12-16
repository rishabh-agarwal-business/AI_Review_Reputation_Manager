import { CanActivate, ExecutionContext, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import type { MemberRole } from '@platform/shared';
import type { Request } from 'express';
import {
  AuthUser,
  IS_PUBLIC,
  PLATFORM_ADMIN,
  REQUIRE_TENANT,
  ROLES,
  TenantRequestContext,
} from '../common/decorators';
import { TenancyService } from '../tenancy/tenancy.service';
import { ACCESS_COOKIE } from './cookies';
import { SessionCheck } from './session-check';

export interface AccessTokenPayload {
  sub: string;
  sid: string;
  tid: string | null;
  pa: boolean;
}

/**
 * Global guard. Every route is authenticated unless marked @Public().
 * Tenant routes (@RequireTenant / @Roles) re-check membership against the database on each
 * request, so removing a member or suspending a tenant takes effect immediately.
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwt: JwtService,
    private readonly tenancy: TenancyService,
    private readonly sessions: SessionCheck,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    if (ctx.getType() !== 'http') return true;
    const targets = [ctx.getHandler(), ctx.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets)) return true;

    const req = ctx.switchToHttp().getRequest<Request & { user?: AuthUser; tenant?: TenantRequestContext }>();
    const token = extractToken(req);
    if (!token) throw new UnauthorizedException();

    let payload: AccessTokenPayload;
    try {
      payload = await this.jwt.verifyAsync<AccessTokenPayload>(token);
    } catch {
      throw new UnauthorizedException('Session expired');
    }
    // Signed out on this or another device, revoked by staff, or the person was blocked: stop now,
    // not when the 15-minute access token runs out.
    if (!(await this.sessions.allowed(payload.sid))) throw new UnauthorizedException('You were signed out. Sign in again.');

    req.user = { userId: payload.sub, tenantId: payload.tid, role: null, isPlatformAdmin: payload.pa };

    if (this.reflector.getAllAndOverride<boolean>(PLATFORM_ADMIN, targets) && !payload.pa) {
      throw new ForbiddenException();
    }

    const roles = this.reflector.getAllAndOverride<MemberRole[] | undefined>(ROLES, targets);
    const needsTenant = roles?.length || this.reflector.getAllAndOverride<boolean>(REQUIRE_TENANT, targets);
    if (!needsTenant) return true;

    if (!payload.tid) throw new ForbiddenException('No active business selected');
    let membership = await this.tenancy.getMembership(payload.tid, payload.sub);
    if (!membership && payload.pa) {
      // Platform staff on support access act as the owner, even on suspended businesses.
      const t = await this.tenancy.getTenant(payload.tid);
      if (t) membership = { role: 'owner', tenantStatus: 'active', tenantName: t.name };
    }
    if (!membership) throw new ForbiddenException('You are not a member of this business');
    if (membership.tenantStatus !== 'active' && !payload.pa) throw new ForbiddenException('This account is suspended');
    if (roles?.length && !roles.includes(membership.role)) throw new ForbiddenException('Insufficient role');

    req.user.role = membership.role;
    req.tenant = { tenantId: payload.tid, role: membership.role, userId: payload.sub };
    return true;
  }
}

function extractToken(req: Request): string | undefined {
  const header = req.headers.authorization;
  if (header?.startsWith('Bearer ')) return header.slice(7);
  return (req.cookies as Record<string, string> | undefined)?.[ACCESS_COOKIE];
}
