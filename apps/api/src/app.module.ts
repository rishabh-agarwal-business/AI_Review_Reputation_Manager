import { Module } from '@nestjs/common';
import { CoreModule } from '@platform/core';
import { envSchema } from './config/env';
import { dbSchema } from './db';
import { BusinessModule } from './modules/business/business.module';
import { GoogleModule } from './modules/google/google.module';
import { HealthController } from './modules/health/health.controller';
import { LocationsModule } from './modules/locations/locations.module';
import { StaffModule } from './modules/staff/staff.module';

@Module({
  imports: [CoreModule.forRoot({ envSchema, dbSchema }), BusinessModule, LocationsModule, StaffModule, GoogleModule],
  controllers: [HealthController],
})
export class AppModule {}
