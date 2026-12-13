import { z } from 'zod';
import { normalizePhone } from './phone';

/**
 * A phone number, stored as +E.164. A 10-digit number (or one starting with 0) is read as Indian,
 * so people can type the number the way they know it; others start with + and their country code.
 */
export const phoneSchema = z
  .string()
  .trim()
  .transform((v, ctx) => {
    const n = normalizePhone(v);
    if (!n) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Enter a 10-digit mobile number' });
      return z.NEVER;
    }
    return `+${n}`;
  });

export const signupSchema = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(8, 'Use at least 8 characters').max(128),
  phone: phoneSchema.optional(),
});
export type SignupInput = z.infer<typeof signupSchema>;

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(1).max(128),
});
export type LoginInput = z.infer<typeof loginSchema>;

export const forgotPasswordSchema = z.object({ email: z.string().trim().toLowerCase().email() });
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;

export const resetPasswordSchema = z.object({
  token: z.string().min(20).max(2000),
  password: z.string().min(8, 'Use at least 8 characters').max(128),
});
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;

export const switchTenantSchema = z.object({ tenantId: z.string().uuid() });

export interface SessionUser {
  id: string;
  name: string;
  email: string;
  isPlatformAdmin: boolean;
}

export interface SessionMembership {
  tenantId: string;
  tenantName: string;
  role: string;
  /** A platform admin viewing this business through support access (not a real member). */
  support?: boolean;
}

export interface MeResponse {
  user: SessionUser;
  activeTenantId: string | null;
  memberships: SessionMembership[];
}
