import { Module } from '@nestjs/common';
import { SalesAgentModule } from '../sales-agent/sales-agent.module';
import { VoiceController } from './voice.controller';
import { VoiceGateway } from './voice.gateway';
import { VoiceService } from './voice.service';

/** AI voice receptionist add-on: Exotel Voicebot stream ↔ OpenAI Realtime, bookings, messages, call log. */
@Module({
  imports: [SalesAgentModule],
  controllers: [VoiceController],
  providers: [VoiceService, VoiceGateway],
})
export class VoiceModule {}
