import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger, OnApplicationBootstrap } from '@nestjs/common';
import type { Job, Queue } from 'bullmq';
import { PlanLimits } from '../../billing/plan-limits';
import { scheduleOrWarn } from '../../common/schedule';
import { previousMonth } from './month';
import { ReportsService } from './reports.service';

export const REPORTS_QUEUE = 'reports';
export type ReportJob = { name: 'monthly-run' } | { name: 'tenant'; tenantId: string; month: string };

/** On the 1st of every month at 9 am India time, builds last month's report for each eligible business and sends it on WhatsApp. */
@Processor(REPORTS_QUEUE, { concurrency: 2 })
export class ReportsProcessor extends WorkerHost implements OnApplicationBootstrap {
  private readonly logger = new Logger(ReportsProcessor.name);

  constructor(
    @InjectQueue(REPORTS_QUEUE) private readonly queue: Queue<ReportJob>,
    private readonly reports: ReportsService,
    private readonly limits: PlanLimits,
  ) {
    super();
  }

  async onApplicationBootstrap() {
    await scheduleOrWarn(this.logger, 'monthly reports', () =>
      this.queue.upsertJobScheduler('monthly-reports', { pattern: '0 9 1 * *', tz: 'Asia/Kolkata' }, { name: 'monthly-run', data: { name: 'monthly-run' } }),
    );
  }

  async process(job: Job<ReportJob>) {
    const data = job.data;
    if (data.name === 'monthly-run') {
      const month = previousMonth();
      const ids = await this.reports.allTenantIds();
      // jobId makes the fan-out idempotent if the run repeats.
      await this.queue.addBulk(
        ids.map((tenantId) => ({
          name: 'tenant',
          data: { name: 'tenant' as const, tenantId, month },
          opts: { jobId: `report-${tenantId}-${month}`, attempts: 3, backoff: { type: 'exponential', delay: 60_000 }, removeOnComplete: 1000 },
        })),
      );
      return { queued: ids.length, month };
    }
    if (!(await this.limits.hasFeature(data.tenantId, 'monthlyReport'))) return { skipped: 'plan' };
    await this.reports.generate(data.tenantId, data.month);
    const sent = await this.reports.send(data.tenantId, data.month);
    this.logger.log(`Monthly report ${data.month} for ${data.tenantId}${sent ? ' sent' : ''}`);
    return { sent };
  }
}
