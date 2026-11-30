import { Module } from '@nestjs/common';
import { AdminModule } from '@platform/core';
import { AdminAnalyticsService } from './admin-analytics.service';
import { ProductAdminController } from './admin.controller';
import { AdminManageService } from './admin-manage.service';
import { SmokeSeedService } from './smoke-seed.service';
import { TrackingController } from './tracking.controller';

/** Admin console API for Rating Badhao, plus the public analytics beacon. Builds on the core AdminModule. */
@Module({
  imports: [AdminModule],
  controllers: [ProductAdminController, TrackingController],
  providers: [AdminAnalyticsService, AdminManageService, SmokeSeedService],
  exports: [SmokeSeedService],
})
export class ProductAdminModule {}
