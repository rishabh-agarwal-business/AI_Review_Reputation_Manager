import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { BillingService, Database, InjectDb, MessagingService, tenants } from '@platform/core';
import type { Job, Queue } from 'bullmq';
import { eq } from 'drizzle-orm';
import { parties, recoverySettings } from '../../db';
import { ADDONS } from '../../billing/plans';
import { scheduleOrWarn } from '../../common/schedule';
import { daysBetween, prettyDate, rupees, todayIST } from './bill-reader';
import { LedgerService, PartyBalance, RecoverySettings } from './ledger.service';

export const RECOVERY_QUEUE = 'recovery';
export type RecoveryJob = { name: 'daily-run' } | { name: 'tenant'; tenantId: string; day: string };

/** Who gets a reminder today, under the business's rules. Pure, for testing. */
export function dueForReminder(p: PartyBalance, s: Pick<RecoverySettings, 'firstAfterDays' | 'everyDays' | 'maxReminders'>, today: string, now = new Date()) {
  if (p.balance <= 0 || !p.phone || p.remindersPaused || !p.oldestUnpaid) return false;
  if (p.remindersSent >= s.maxReminders) return false;
  if (daysBetween(p.oldestUnpaid, today) < s.firstAfterDays) return false;
  // Allow an hour of slack, so a reminder sent at 11:05 doesn't block next week's run at 11:00.
  if (p.lastRemindedAt && now.getTime() - p.lastRemindedAt.getTime() < s.everyDays * 86_400_000 - 3_600_000) return false;
  return true;
}

@Injectable()
export class RemindersService {
  private readonly logger = new Logger(RemindersService.name);

  constructor(
    @InjectDb() private readonly db: Database,
    private readonly ledger: LedgerService,
    private readonly messaging: MessagingService,
    private readonly billing: BillingService,
  ) {}

  async tenantsWithReminders() {
    const rows = await this.db.select({ tenantId: recoverySettings.tenantId }).from(recoverySettings).where(eq(recoverySettings.remindersEnabled, true));
    return rows.map((r) => r.tenantId);
  }

  /** Sends today's reminders for one business. Returns how many went out. */
  async run(tenantId: string, today = todayIST()) {
    if (!(await this.billing.hasAddon(tenantId, ADDONS.accounts))) return 0;
    const settings = await this.ledger.settings(tenantId);
    if (!settings.remindersEnabled) return 0;
    const [t] = await this.db.select({ name: tenants.name }).from(tenants).where(eq(tenants.id, tenantId)).limit(1);
    const due = (await this.ledger.balances(tenantId)).filter((p) => dueForReminder(p, settings, today));
    for (const p of due) await this.send(tenantId, t?.name ?? 'us', p, settings);
    return due.length;
  }

  /** One reminder now, from the dashboard's "Remind" button. */
  async remindNow(tenantId: string, partyId: string) {
    const [t] = await this.db.select({ name: tenants.name }).from(tenants).where(eq(tenants.id, tenantId)).limit(1);
    const p = (await this.ledger.balances(tenantId)).find((x) => x.id === partyId);
    if (!p) return { sent: false, reason: 'Party not found' };
    if (p.balance <= 0) return { sent: false, reason: 'Nothing is due' };
    if (!p.phone) return { sent: false, reason: 'Add their WhatsApp number first' };
    if (p.remindersPaused) return { sent: false, reason: p.pausedReason === 'Replied STOP' ? 'They asked not to get reminders' : 'Reminders are paused for them' };
    await this.send(tenantId, t?.name ?? 'us', p, await this.ledger.settings(tenantId));
    return { sent: true };
  }

  private async send(tenantId: string, business: string, p: PartyBalance, s: RecoverySettings) {
    await this.messaging.send({
      tenantId,
      to: p.phone!,
      route: 'whatsapp',
      template: 'payment_reminder',
      vars: {
        party: p.name.slice(0, 60),
        business: business.slice(0, 60),
        amount: rupees(p.balance),
        since: prettyDate(p.oldestUnpaid!),
        pay: s.paymentInfo ? `Pay: ${s.paymentInfo.replace(/\s+/g, ' ').slice(0, 120)}` : 'Please pay at your earliest.',
      },
      refType: 'party',
      refId: p.id,
    });
    await this.db
      .update(parties)
      .set({ lastRemindedAt: new Date(), remindersSent: p.remindersSent + 1 })
      .where(eq(parties.id, p.id));
    this.logger.log(`Payment reminder to party ${p.id} of ${tenantId}`);
  }
}

/** Every day at 11 am India time, sends payment reminders that are due. */
@Processor(RECOVERY_QUEUE, { concurrency: 2 })
export class RemindersProcessor extends WorkerHost implements OnApplicationBootstrap {
  private readonly logger = new Logger(RemindersProcessor.name);

  constructor(
    @InjectQueue(RECOVERY_QUEUE) private readonly queue: Queue<RecoveryJob>,
    private readonly reminders: RemindersService,
  ) {
    super();
  }

  async onApplicationBootstrap() {
    await scheduleOrWarn(this.logger, 'payment reminders', () =>
      this.queue.upsertJobScheduler('daily-reminders', { pattern: '0 11 * * *', tz: 'Asia/Kolkata' }, { name: 'daily-run', data: { name: 'daily-run' } }),
    );
  }

  async process(job: Job<RecoveryJob>) {
    const data = job.data;
    if (data.name === 'daily-run') {
      const day = todayIST();
      const ids = await this.reminders.tenantsWithReminders();
      await this.queue.addBulk(
        ids.map((tenantId) => ({
          name: 'tenant',
          data: { name: 'tenant' as const, tenantId, day },
          // One run per business per day, even if the daily job repeats.
          opts: { jobId: `reminders-${tenantId}-${day}`, attempts: 3, backoff: { type: 'exponential', delay: 60_000 }, removeOnComplete: 1000 },
        })),
      );
      return { queued: ids.length };
    }
    return { sent: await this.reminders.run(data.tenantId, data.day) };
  }
}
