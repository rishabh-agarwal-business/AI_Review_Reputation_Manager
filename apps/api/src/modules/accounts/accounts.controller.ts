import { BadRequestException, Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Put, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { BillingService, CurrentTenant, CurrentUser, Database, InjectDb, RequireTenant, Roles, TenantRequestContext, tenants, ZodPipe } from '@platform/core';
import type { AuthUser } from '@platform/core';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { ADDONS } from '../../billing/plans';
import { AccountsWhatsappService } from './accounts-whatsapp.service';
import { cleanPhone, todayIST } from './bill-reader';
import { LedgerService } from './ledger.service';
import { RemindersService } from './reminders';

const phone = z
  .string()
  .trim()
  .nullish()
  .transform((v, ctx) => {
    if (!v) return null;
    const p = cleanPhone(v);
    if (!p) {
      ctx.addIssue({ code: 'custom', message: 'Enter a valid mobile number' });
      return z.NEVER;
    }
    return p;
  });
const rupeesToPaise = z
  .union([z.number(), z.string()])
  .transform((v, ctx) => {
    const n = Number(String(v).replace(/[₹,\s]/g, ''));
    if (!Number.isFinite(n) || n <= 0 || n > 10_000_000) {
      ctx.addIssue({ code: 'custom', message: 'Enter an amount in rupees' });
      return z.NEVER;
    }
    return Math.round(n * 100);
  });
const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Choose a date')
  .refine((d) => d <= todayIST(), 'The date can’t be in the future');

const entrySchema = z.object({
  party: z.string().trim().min(2, 'Enter the customer’s name').max(120),
  phone,
  kind: z.enum(['bill', 'payment']),
  amount: rupeesToPaise,
  date: date.optional(),
  billNumber: z.string().trim().max(40).nullish().transform((v) => v || null),
  note: z.string().trim().max(200).nullish().transform((v) => v || null),
});
const partyPatch = z.object({ name: z.string().trim().min(2).max(120), phone, remindersPaused: z.boolean() }).partial();
const settingsSchema = z
  .object({
    remindersEnabled: z.boolean(),
    firstAfterDays: z.coerce.number().int().min(0).max(180),
    everyDays: z.coerce.number().int().min(3).max(60),
    maxReminders: z.coerce.number().int().min(1).max(12),
    paymentInfo: z
      .string()
      .trim()
      .max(120)
      .nullable()
      .transform((v) => v || null),
  })
  .partial();

@Controller('accounts')
export class AccountsController {
  constructor(
    @InjectDb() private readonly db: Database,
    private readonly ledger: LedgerService,
    private readonly reminders: RemindersService,
    private readonly whatsapp: AccountsWhatsappService,
    private readonly billing: BillingService,
  ) {}

  private assertAddon(tenantId: string) {
    return this.billing.assertAddon(tenantId, ADDONS.accounts);
  }

  @RequireTenant()
  @Get()
  async overview(@CurrentTenant() t: TenantRequestContext) {
    const hasAddon = await this.billing.hasAddon(t.tenantId, ADDONS.accounts);
    if (!hasAddon) return { hasAddon, parties: [], settings: null, totals: null };
    const [parties, settings] = await Promise.all([this.ledger.balances(t.tenantId), this.ledger.settings(t.tenantId)]);
    const due = parties.filter((p) => p.balance > 0);
    return {
      hasAddon,
      parties,
      settings,
      totals: { due: due.reduce((s, p) => s + p.balance, 0), parties: due.length, withoutPhone: due.filter((p) => !p.phone).length },
    };
  }

  @RequireTenant()
  @Get('parties/:id')
  async party(@CurrentTenant() t: TenantRequestContext, @Param('id', ParseUUIDPipe) id: string) {
    await this.assertAddon(t.tenantId);
    const [party, entries, balance] = await Promise.all([this.ledger.party(t.tenantId, id), this.ledger.entries(t.tenantId, id), this.ledger.balanceOf(t.tenantId, id)]);
    return { party, entries, ...balance };
  }

  @Roles('owner', 'admin', 'manager')
  @Post('entries')
  async addEntry(@CurrentTenant() t: TenantRequestContext, @CurrentUser() u: AuthUser, @Body(new ZodPipe(entrySchema)) body: z.infer<typeof entrySchema>) {
    await this.assertAddon(t.tenantId);
    if (body.kind === 'payment' && !(await this.ledger.findPartyByName(t.tenantId, body.party))) {
      throw new BadRequestException(`There’s no customer called “${body.party}” yet`);
    }
    const party = await this.ledger.findOrCreateParty(t.tenantId, body.party, body.phone);
    const entry = await this.ledger.addEntry(t.tenantId, party.id, {
      kind: body.kind,
      amountPaise: body.amount,
      date: body.date ?? todayIST(),
      billNumber: body.billNumber,
      note: body.note,
      source: 'dashboard',
      createdBy: u.userId,
    });
    return { party, entry };
  }

  /** Same as sending the photo on WhatsApp: the AI reads it and adds the entry. */
  @Roles('owner', 'admin', 'manager')
  @HttpCode(200)
  @Post('bill-photo')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 5 * 1024 * 1024 } }))
  async billPhoto(@CurrentTenant() t: TenantRequestContext, @UploadedFile() file: Express.Multer.File | undefined, @Body('customer') customer?: string) {
    await this.assertAddon(t.tenantId);
    if (!file) throw new BadRequestException('Choose a photo of the bill');
    const [tenant] = await this.db.select({ id: tenants.id, name: tenants.name }).from(tenants).where(eq(tenants.id, t.tenantId)).limit(1);
    const message = await this.whatsapp.process(tenant!, {
      message: { type: 'image', text: customer?.trim() || null },
      image: { data: file.buffer, mime: file.mimetype },
    });
    // The WhatsApp tips (reply "undo", send a number) don't apply on the dashboard.
    return { message: message?.split('\n').filter((l) => !/^(To send|Wrong\?)/.test(l)).join('\n') ?? null };
  }

  @Roles('owner', 'admin', 'manager')
  @HttpCode(204)
  @Delete('entries/:id')
  async removeEntry(@CurrentTenant() t: TenantRequestContext, @Param('id', ParseUUIDPipe) id: string) {
    await this.ledger.removeEntry(t.tenantId, id);
  }

  @Roles('owner', 'admin', 'manager')
  @Patch('parties/:id')
  async updateParty(@CurrentTenant() t: TenantRequestContext, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(partyPatch)) body: z.infer<typeof partyPatch>) {
    await this.assertAddon(t.tenantId);
    return this.ledger.updateParty(t.tenantId, id, body);
  }

  @Roles('owner', 'admin')
  @HttpCode(204)
  @Delete('parties/:id')
  removeParty(@CurrentTenant() t: TenantRequestContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.ledger.removeParty(t.tenantId, id);
  }

  @Roles('owner', 'admin', 'manager')
  @HttpCode(200)
  @Post('parties/:id/paid')
  async markPaid(@CurrentTenant() t: TenantRequestContext, @CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    await this.assertAddon(t.tenantId);
    return this.ledger.markPaid(t.tenantId, id, u.userId, todayIST());
  }

  @Roles('owner', 'admin', 'manager')
  @HttpCode(200)
  @Post('parties/:id/remind')
  async remind(@CurrentTenant() t: TenantRequestContext, @Param('id', ParseUUIDPipe) id: string) {
    await this.assertAddon(t.tenantId);
    const r = await this.reminders.remindNow(t.tenantId, id);
    if (!r.sent) throw new BadRequestException(r.reason);
    return r;
  }

  @Roles('owner', 'admin')
  @Put('settings')
  async saveSettings(@CurrentTenant() t: TenantRequestContext, @Body(new ZodPipe(settingsSchema)) body: z.infer<typeof settingsSchema>) {
    await this.assertAddon(t.tenantId);
    return this.ledger.saveSettings(t.tenantId, body);
  }
}
