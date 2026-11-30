import { createParamDecorator, ExecutionContext, SetMetadata, UnauthorizedException } from '@nestjs/common';
import type { MemberRole } from '@platform/shared';

export const IS_PUBLIC = 'isPublic';
/** Skips authentication for a route or controller. */
export const Public = () => SetMetadata(IS_PUBLIC, true);

export const ROLES = 'roles';
/** Restricts a tenant route to the given membership roles. Implies @RequireTenant(). */
export const Roles = (...roles: MemberRole[]) => SetMetadata(ROLES, roles);

export const REQUIRE_TENANT = 'requireTenant';
/** Route needs an active tenant (the user must belong to it). */
export const RequireTenant = () => SetMetadata(REQUIRE_TENANT, true);

export const PLATFORM_ADMIN = 'platformAdmin';
/** Route is only for platform staff (users.is_platform_admin). */
export const PlatformAdminOnly = () => SetMetadata(PLATFORM_ADMIN, true);

export interface AuthUser {
  userId: string;
  tenantId: string | null;
  role: MemberRole | null;
  isPlatformAdmin: boolean;
}

export interface TenantRequestContext {
  tenantId: string;
  role: MemberRole;
  userId: string;
}

export const CurrentUser = createParamDecorator((_: unknown, ctx: ExecutionContext): AuthUser => {
  const user = ctx.switchToHttp().getRequest().user as AuthUser | undefined;
  if (!user) throw new UnauthorizedException();
  return user;
});

/** The verified tenant context. Only available on routes guarded with @RequireTenant() or @Roles(). */
export const CurrentTenant = createParamDecorator((_: unknown, ctx: ExecutionContext): TenantRequestContext => {
  const tenant = ctx.switchToHttp().getRequest().tenant as TenantRequestContext | undefined;
  if (!tenant) throw new UnauthorizedException('No active business selected');
  return tenant;
});
