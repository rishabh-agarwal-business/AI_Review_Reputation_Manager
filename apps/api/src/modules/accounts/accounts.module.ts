import { BullModule } from '@nestjs/bullmq';
import { Module, Provider } from '@nestjs/common';
import { workersEnabled } from '@platform/core';
import { AccountsWhatsappService } from './accounts-whatsapp.service';
import { AccountsController } from './accounts.controller';
import { LedgerService } from './ledger.service';
import { RECOVERY_QUEUE, RemindersProcessor, RemindersService } from './reminders';

const providers: Provider[] = [LedgerService, RemindersService, AccountsWhatsappService];
if (workersEnabled()) providers.push(RemindersProcessor);

/** Accounts & payment recovery add-on: ledger from bill photos and notes on WhatsApp, and payment reminders. */
@Module({
  imports: [BullModule.registerQueue({ name: RECOVERY_QUEUE })],
  controllers: [AccountsController],
  providers,
})
export class AccountsModule {}
