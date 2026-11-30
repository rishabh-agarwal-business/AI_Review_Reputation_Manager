import { Module } from '@nestjs/common';
import { FeedbackModule } from '../feedback/feedback.module';
import { AlertsService } from './alerts.service';

@Module({ imports: [FeedbackModule], providers: [AlertsService], exports: [AlertsService] })
export class AlertsModule {}
