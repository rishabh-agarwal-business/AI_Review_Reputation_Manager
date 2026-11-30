import { Module } from '@nestjs/common';
import { FeedbackModule } from '../feedback/feedback.module';
import { RequestsModule } from '../requests/requests.module';
import { FunnelController } from './funnel.controller';
import { FunnelService } from './funnel.service';
import { StaffPortalController } from './staff-portal.controller';

@Module({
  imports: [RequestsModule, FeedbackModule],
  controllers: [FunnelController, StaffPortalController],
  providers: [FunnelService],
})
export class FunnelModule {}
