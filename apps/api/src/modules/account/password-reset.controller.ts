import { Body, Controller, HttpCode, Logger, Post } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Throttle } from '@nestjs/throttler';
import { AuthService, Database, InjectDb, MessagingService, Public, TenancyService, ZodPipe } from '@platform/core';
import { forgotPasswordSchema } from '@platform/shared';
import type { ForgotPasswordInput } from '@platform/shared';
import { eq } from 'drizzle-orm';
import { businesses } from '../../db';

/** Same answer whether or not the account exists, so the form can't be used to check emails. */
const GENERIC = {
  message: 'If an account with this email has a WhatsApp number, we have sent it a link to reset your password. It works for 30 minutes.',
};

/**
 * "Forgot password": sends a reset link on WhatsApp (this product has no email sending).
 * The number is the user's own phone, or the business owner's WhatsApp number from onboarding.
 * The link opens /reset-password, which calls the core POST /auth/reset-password.
 */
@Controller('auth')
export class PasswordResetController {
  private readonly logger = new Logger(PasswordResetController.name);

  constructor(
    @InjectDb() private readonly db: Database,
    private readonly auth: AuthService,
    private readonly tenancy: TenancyService,
    private readonly messaging: MessagingService,
    private readonly config: ConfigService,
  ) {}

  @Public()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @HttpCode(200)
  @Post('forgot-password')
  async forgot(@Body(new ZodPipe(forgotPasswordSchema)) body: ForgotPasswordInput) {
    const user = await this.auth.findByEmail(body.email);
    if (!user) return GENERIC;

    const memberships = await this.tenancy.listMemberships(user.id);
    const tenant = memberships.find((m) => m.role === 'owner') ?? memberships[0];
    if (!tenant) {
      this.logger.warn(`Password reset for ${user.id}: no business yet, nothing to send to`);
      return GENERIC;
    }
    let phone = user.phone ?? null;
    if (!phone && tenant.role === 'owner') {
      const [biz] = await this.db
        .select({ owner: businesses.ownerWhatsapp })
        .from(businesses)
        .where(eq(businesses.tenantId, tenant.tenantId))
        .limit(1);
      phone = biz?.owner ?? null;
    }
    if (!phone) {
      this.logger.warn(`Password reset for ${user.id}: no WhatsApp number on file`);
      return GENERIC;
    }

    const link = `${this.config.get('WEB_URL')}/reset-password?token=${encodeURIComponent(this.auth.passwordResetToken(user))}`;
    await this.messaging.send({
      tenantId: tenant.tenantId,
      to: phone.replace(/^\+/, ''),
      route: 'whatsapp',
      template: 'password_reset',
      vars: { name: user.name.split(/\s+/)[0] || 'there', link },
      refType: 'user',
      refId: user.id,
    });
    if (this.config.get('NODE_ENV') !== 'production') this.logger.log(`Password reset link (dev): ${link}`);
    return GENERIC;
  }
}
