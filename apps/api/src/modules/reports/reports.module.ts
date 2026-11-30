import { BullModule } from '@nestjs/bullmq';
import { Module, Provider } from '@nestjs/common';
import { workersEnabled } from '@platform/core';
import { ReportsController } from './reports.controller';
import { REPORTS_QUEUE, ReportsProcessor } from './reports.processor';
import { ReportsService } from './reports.service';

const providers: Provider[] = [ReportsService];
if (workersEnabled()) providers.push(ReportsProcessor);

@Module({
  imports: [BullModule.registerQueue({ name: REPORTS_QUEUE })],
  controllers: [ReportsController],
  providers,
})
export class ReportsModule {}
