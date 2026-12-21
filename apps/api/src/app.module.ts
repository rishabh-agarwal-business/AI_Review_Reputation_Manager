import { Module } from '@nestjs/common';
import { AdminModule, AiModule, BillingModule, CoreModule, JobsModule, MessagingModule, workersEnabled } from '@platform/core';
import { BILLING } from './billing/plans';
import { PlanLimitsModule } from './billing/plan-limits.module';
import { envSchema } from './config/env';
import { dbSchema } from './db';
import { buildTemplates } from './messaging/templates';
import { AccountModule } from './modules/account/account.module';
import { AccountsModule } from './modules/accounts/accounts.module';
import { ProductAdminModule } from './modules/admin/admin.module';
import { AlertsModule } from './modules/alerts/alerts.module';
import { BusinessModule } from './modules/business/business.module';
import { FeedbackModule } from './modules/feedback/feedback.module';
import { FunnelModule } from './modules/funnel/funnel.module';
import { GoogleModule } from './modules/google/google.module';
import { HealthController } from './modules/health/health.controller';
import { LocationsModule } from './modules/locations/locations.module';
import { PlacesModule } from './modules/places/places.module';
import { DashboardModule } from './modules/dashboard/dashboard.module';
import { CompetitorsModule } from './modules/competitors/competitors.module';
import { ReviewsModule } from './modules/reviews/reviews.module';
import { ReportsModule } from './modules/reports/reports.module';
import { RequestsModule } from './modules/requests/requests.module';
import { SalesAgentModule } from './modules/sales-agent/sales-agent.module';
import { StaffModule } from './modules/staff/staff.module';
import { VoiceModule } from './modules/voice/voice.module';

@Module({
  imports: [
    CoreModule.forRoot({
      envSchema,
      dbSchema,
      features: [
        JobsModule.forRoot(),
        MessagingModule.forRoot({ templates: buildTemplates, workers: workersEnabled() }),
        AiModule,
        BillingModule.forRoot(BILLING),
        AdminModule,
      ],
    }),
    PlanLimitsModule,
    BusinessModule,
    LocationsModule,
    StaffModule,
    GoogleModule,
    PlacesModule,
    RequestsModule,
    FeedbackModule,
    FunnelModule,
    AlertsModule,
    ReviewsModule,
    DashboardModule,
    CompetitorsModule,
    ReportsModule,
    AccountModule,
    ProductAdminModule,
    SalesAgentModule,
    AccountsModule,
    VoiceModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
