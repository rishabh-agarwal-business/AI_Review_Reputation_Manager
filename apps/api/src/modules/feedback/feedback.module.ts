import { Module } from '@nestjs/common';
import { FeedbackController } from './feedback.controller';
import { FeedbackEvents } from './feedback.events';

@Module({ controllers: [FeedbackController], providers: [FeedbackEvents], exports: [FeedbackEvents] })
export class FeedbackModule {}
