import { Module } from '@nestjs/common';
import { AgentConfigService } from './agent-config.service';
import { OrdersService } from './orders.service';
import { SalesAgentController } from './sales-agent.controller';
import { SalesAgentService } from './sales-agent.service';

/** WhatsApp sales agent add-on: inbox, catalogue, AI replies, orders and bookings. */
@Module({
  controllers: [SalesAgentController],
  providers: [AgentConfigService, OrdersService, SalesAgentService],
  exports: [OrdersService, AgentConfigService],
})
export class SalesAgentModule {}
