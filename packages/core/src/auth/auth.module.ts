import { Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { CryptoService } from '../crypto/crypto.service';
import { TenancyService } from '../tenancy/tenancy.service';
import { AuthCookies } from './auth-cookies.service';
import { AuthController } from './auth.controller';
import { AuthGuard } from './auth.guard';
import { SessionCheck } from './session-check';
import { AuthService } from './auth.service';
import { GoogleSignInService } from './google-signin.service';

/**
 * Email + password and Google (OIDC) auth with short-lived JWT access tokens and rotating refresh sessions,
 * plus multi-tenant membership checks. Registers AuthGuard globally.
 */
@Global()
@Module({
  imports: [
    JwtModule.registerAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: config.getOrThrow<string>('JWT_ACCESS_SECRET'),
        signOptions: { expiresIn: config.get<number>('JWT_ACCESS_TTL_SECONDS') ?? 900 },
      }),
    }),
  ],
  controllers: [AuthController],
  providers: [AuthService, AuthCookies, GoogleSignInService, TenancyService, CryptoService, SessionCheck, AuthGuard, { provide: APP_GUARD, useClass: AuthGuard }],
  exports: [AuthService, AuthCookies, TenancyService, CryptoService, JwtModule],
})
export class AuthModule {}
