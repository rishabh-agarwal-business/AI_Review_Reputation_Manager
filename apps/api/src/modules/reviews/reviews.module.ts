import { BullModule } from '@nestjs/bullmq';
import { Module, Provider } from '@nestjs/common';
import { workersEnabled } from '@platform/core';
import { AlertsModule } from '../alerts/alerts.module';
import { GoogleModule } from '../google/google.module';
import { ReplyWriter, ReviewLabeler } from './reply-writer';
import { REVIEWS_QUEUE, ReviewSyncService } from './review-sync.service';
import { ReviewsController } from './reviews.controller';
import { ReviewsProcessor } from './reviews.processor';
import { ReviewsService } from './reviews.service';

const providers: Provider[] = [ReviewsService, ReviewSyncService, ReplyWriter, ReviewLabeler];
if (workersEnabled()) providers.push(ReviewsProcessor);

@Module({
  imports: [GoogleModule, AlertsModule, BullModule.registerQueue({ name: REVIEWS_QUEUE })],
  controllers: [ReviewsController],
  providers,
  exports: [ReviewsService, ReviewSyncService],
})
export class ReviewsModule {}
