import { DynamicModule, Global, Module, Type } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import type { ZodTypeAny } from 'zod';
import { AuthModule } from './auth/auth.module';
import { AllExceptionsFilter } from './common/all-exceptions.filter';
import { zodEnvValidator } from './config/core-env';
import { DatabaseModule } from './database/database.module';
import { StorageService } from './storage/storage.service';

export interface CoreModuleOptions {
  /** Product env schema — should extend `coreEnvSchema`. */
  envSchema: ZodTypeAny;
  /** Merged Drizzle schema: `{ ...coreSchema, ...productSchema }`. */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  dbSchema: Record<string, any>;
  /** Optional core feature modules (BillingModule.forRoot(...), WhatsAppModule, AiModule, JobsModule, AdminModule). */
  features?: Array<Type | DynamicModule>;
}

/**
 * One import that wires the platform foundation into a product:
 * validated config, Postgres (Drizzle), auth + tenancy (global guard), rate limiting,
 * storage and consistent error responses.
 */
@Global()
@Module({})
export class CoreModule {
  static forRoot(options: CoreModuleOptions): DynamicModule {
    return {
      module: CoreModule,
      imports: [
        ConfigModule.forRoot({ isGlobal: true, cache: true, validate: zodEnvValidator(options.envSchema) }),
        DatabaseModule.forRoot({ schema: options.dbSchema }),
        ThrottlerModule.forRoot([{ name: 'default', ttl: 60_000, limit: 120 }]),
        AuthModule,
        ...(options.features ?? []),
      ],
      providers: [
        StorageService,
        { provide: APP_GUARD, useClass: ThrottlerGuard },
        { provide: APP_FILTER, useClass: AllExceptionsFilter },
      ],
      exports: [StorageService],
    };
  }
}
