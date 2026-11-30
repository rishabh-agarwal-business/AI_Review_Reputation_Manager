import { Module } from '@nestjs/common';
import { CoreModule, JobsModule, MessagingModule, workersEnabled } from '@platform/core';
import { envSchema } from './config/env';
import { dbSchema } from './db';
import { buildTemplates } from './messaging/templates';
import { BusinessModule } from './modules/business/business.module';
import { FeedbackModule } from './modules/feedback/feedback.module';
import { FunnelModule } from './modules/funnel/funnel.module';
import { GoogleModule } from './modules/google/google.module';
import { HealthController } from './modules/health/health.controller';
import { LocationsModule } from './modules/locations/locations.module';
import { RequestsModule } from './modules/requests/requests.module';
import { StaffModule } from './modules/staff/staff.module';

@Module({
  imports: [
    CoreModule.forRoot({
      envSchema,
      dbSchema,
      features: [JobsModule.forRoot(), MessagingModule.forRoot({ templates: buildTemplates, workers: workersEnabled() })],
    }),
    BusinessModule,
    LocationsModule,
    StaffModule,
    GoogleModule,
    RequestsModule,
    FeedbackModule,
    FunnelModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
