import { BadRequestException, Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { BillingService, CurrentTenant, CurrentUser, InboxService, RequireTenant, Roles, TenantRequestContext, ZodPipe } from '@platform/core';
import type { AuthUser } from '@platform/core';
import { z } from 'zod';
import { ADDONS } from '../../billing/plans';
import { AgentConfigService, MAX_CATALOG_ITEMS, parseCatalogText } from './agent-config.service';
import { OrdersService } from './orders.service';

const settingsSchema = z
  .object({
    enabled: z.boolean(),
    about: z.string().max(6000),
    language: z.enum(['hinglish', 'hi', 'en']),
    takes: z.enum(['orders', 'bookings', 'both', 'none']),
    paymentInfo: z
      .string()
      .trim()
      .max(300)
      .nullable()
      .transform((v) => v || null),
  })
  .partial();

const rupeesToPaise = z
  .union([z.number(), z.string()])
  .nullable()
  .transform((v, ctx) => {
    if (v === null || v === '') return null;
    const n = Number(String(v).replace(/[₹,\s]/g, ''));
    if (!Number.isFinite(n) || n < 0 || n > 10_000_000) {
      ctx.addIssue({ code: 'custom', message: 'Enter a price in rupees, or leave it empty' });
      return z.NEVER;
    }
    return Math.round(n * 100);
  });

const itemSchema = z.object({
  name: z.string().trim().min(2, 'Enter a name').max(120),
  description: z.string().trim().max(500).nullish().transform((v) => v || null),
  category: z.string().trim().max(60).nullish().transform((v) => v || null),
  price: rupeesToPaise.optional(),
  unit: z.string().trim().max(40).nullish().transform((v) => v || null),
  available: z.boolean().default(true),
});
const importSchema = z.object({ text: z.string().max(50_000) });
const numberSchema = z.object({
  phoneNumberId: z.string().trim().regex(/^\d{6,20}$/, 'The Phone number ID is a long number from WhatsApp Manager'),
  wabaId: z.string().trim().regex(/^\d{6,20}$/).optional().or(z.literal('').transform(() => undefined)),
  accessToken: z.string().trim().min(20, 'Paste the permanent access token').max(1000),
});
const conversationsQuery = z.object({ mode: z.enum(['ai', 'human']).optional(), before: z.coerce.date().optional() });
const replySchema = z.object({ text: z.string().trim().min(1).max(4000) });
const modeSchema = z.object({ mode: z.enum(['ai', 'human']) });
const testSchema = z.object({ text: z.string().trim().min(1).max(1000) });
const ordersQuery = z.object({
  status: z.enum(['new', 'confirmed', 'completed', 'cancelled']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20),
  test: z.enum(['true', 'false']).optional(),
});
const orderStatusSchema = z.object({ status: z.enum(['new', 'confirmed', 'completed', 'cancelled']) });

const toItem = ({ price, ...rest }: z.infer<typeof itemSchema>) => ({ ...rest, ...(price !== undefined ? { pricePaise: price } : {}) });

@Controller('sales-agent')
export class SalesAgentController {
  constructor(
    private readonly config: AgentConfigService,
    private readonly inbox: InboxService,
    private readonly billing: BillingService,
    private readonly ordersService: OrdersService,
  ) {}

  private assertAddon(tenantId: string) {
    return this.billing.assertAddon(tenantId, ADDONS.salesAgent);
  }

  /** Everything the setup page needs in one call. */
  @RequireTenant()
  @Get()
  async overview(@CurrentTenant() t: TenantRequestContext, @CurrentUser() u: AuthUser) {
    const [settings, catalog, number, hasAddon, newOrders, test] = await Promise.all([
      this.config.settings(t.tenantId),
      this.config.catalog(t.tenantId),
      this.inbox.number(t.tenantId),
      this.billing.hasAddon(t.tenantId, ADDONS.salesAgent),
      this.ordersService.newCount(t.tenantId),
      this.inbox.conversationByCustomer(t.tenantId, this.inbox.testConversationKey(u.userId)),
    ]);
    return { settings, catalog, number: this.inbox.presentNumber(number), hasAddon, newOrders, testConversationId: test?.id ?? null };
  }

  @Roles('owner', 'admin', 'manager')
  @Put('settings')
  async saveSettings(@CurrentTenant() t: TenantRequestContext, @Body(new ZodPipe(settingsSchema)) body: z.infer<typeof settingsSchema>) {
    if (body.enabled) await this.assertAddon(t.tenantId);
    return this.config.saveSettings(t.tenantId, body);
  }

  // ---- Catalogue ---------------------------------------------------------------------------

  @Roles('owner', 'admin', 'manager')
  @Post('catalog')
  async addItem(@CurrentTenant() t: TenantRequestContext, @Body(new ZodPipe(itemSchema)) body: z.infer<typeof itemSchema>) {
    await this.assertRoom(t.tenantId, 1);
    const [row] = await this.config.addItems(t.tenantId, [{ ...toItem(body), pricePaise: body.price ?? null }]);
    return row;
  }

  /** Paste a price list, one item per line. */
  @Roles('owner', 'admin', 'manager')
  @Post('catalog/import')
  async importItems(@CurrentTenant() t: TenantRequestContext, @Body(new ZodPipe(importSchema)) body: z.infer<typeof importSchema>) {
    const { items, skipped } = parseCatalogText(body.text);
    await this.assertRoom(t.tenantId, items.length);
    const added = await this.config.addItems(t.tenantId, items);
    return { added: added.length, skipped };
  }

  @Roles('owner', 'admin', 'manager')
  @Patch('catalog/:id')
  updateItem(
    @CurrentTenant() t: TenantRequestContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(itemSchema.partial())) body: Partial<z.infer<typeof itemSchema>>,
  ) {
    return this.config.updateItem(t.tenantId, id, toItem(body as z.infer<typeof itemSchema>));
  }

  @Roles('owner', 'admin', 'manager')
  @HttpCode(204)
  @Delete('catalog/:id')
  removeItem(@CurrentTenant() t: TenantRequestContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.config.removeItem(t.tenantId, id);
  }

  private async assertRoom(tenantId: string, adding: number) {
    const current = (await this.config.catalog(tenantId)).length;
    if (current + adding > MAX_CATALOG_ITEMS) {
      throw new BadRequestException(`The catalogue can hold up to ${MAX_CATALOG_ITEMS} items.`);
    }
  }

  // ---- WhatsApp number ---------------------------------------------------------------------

  @Roles('owner', 'admin')
  @Put('number')
  async connect(@CurrentTenant() t: TenantRequestContext, @Body(new ZodPipe(numberSchema)) body: z.infer<typeof numberSchema>) {
    await this.assertAddon(t.tenantId);
    return this.inbox.connectNumber(t.tenantId, body);
  }

  @Roles('owner', 'admin')
  @HttpCode(204)
  @Delete('number')
  async disconnect(@CurrentTenant() t: TenantRequestContext) {
    await this.inbox.disconnectNumber(t.tenantId);
    await this.config.saveSettings(t.tenantId, { enabled: false });
  }

  // ---- Chats -------------------------------------------------------------------------------

  @RequireTenant()
  @Get('chats')
  async conversations(@CurrentTenant() t: TenantRequestContext, @Query(new ZodPipe(conversationsQuery)) q: z.infer<typeof conversationsQuery>) {
    await this.assertAddon(t.tenantId);
    const rows = await this.inbox.conversations(t.tenantId, q);
    return rows.filter((c) => !c.customerPhone.startsWith('test:')).map((c) => ({ ...c, canReply: this.inbox.canReply(c) }));
  }

  @RequireTenant()
  @Get('chats/:id')
  async conversation(@CurrentTenant() t: TenantRequestContext, @Param('id', ParseUUIDPipe) id: string) {
    await this.assertAddon(t.tenantId);
    const [conversation, messages] = await Promise.all([this.inbox.conversationById(t.tenantId, id), this.inbox.messages(t.tenantId, id, 100)]);
    if (conversation.unread) await this.inbox.markRead(t.tenantId, id);
    return { conversation: { ...conversation, canReply: this.inbox.canReply(conversation) || conversation.customerPhone.startsWith('test:') }, messages };
  }

  /** Staff reply. Replying takes the chat over from the assistant. */
  @RequireTenant()
  @Post('chats/:id/reply')
  async reply(
    @CurrentTenant() t: TenantRequestContext,
    @CurrentUser() u: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(replySchema)) body: z.infer<typeof replySchema>,
  ) {
    await this.assertAddon(t.tenantId);
    const conv = await this.inbox.conversationById(t.tenantId, id);
    if (conv.mode === 'ai') await this.inbox.setMode(t.tenantId, id, 'human', 'Staff replied');
    return this.inbox.reply(t.tenantId, id, body.text, { author: 'staff', userId: u.userId });
  }

  @RequireTenant()
  @HttpCode(200)
  @Post('chats/:id/mode')
  async mode(@CurrentTenant() t: TenantRequestContext, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(modeSchema)) body: z.infer<typeof modeSchema>) {
    await this.assertAddon(t.tenantId);
    return this.inbox.setMode(t.tenantId, id, body.mode, body.mode === 'human' ? 'Taken over by staff' : undefined);
  }

  /** The owner chats with their own assistant, as a customer would, without a WhatsApp number. */
  @RequireTenant()
  @HttpCode(200)
  @Post('test')
  async test(@CurrentTenant() t: TenantRequestContext, @CurrentUser() u: AuthUser, @Body(new ZodPipe(testSchema)) body: z.infer<typeof testSchema>) {
    await this.assertAddon(t.tenantId);
    const existing = await this.inbox.conversationByCustomer(t.tenantId, this.inbox.testConversationKey(u.userId));
    // A handed-over test chat would never answer again: put the assistant back for each new test message.
    if (existing?.mode === 'human') await this.inbox.setMode(t.tenantId, existing.id, 'ai');
    const r = await this.inbox.receiveTest(t.tenantId, u.userId, body.text);
    return { conversationId: r?.conversation.id ?? existing?.id ?? null };
  }

  // ---- Orders ------------------------------------------------------------------------------

  @RequireTenant()
  @Get('orders')
  async orders(@CurrentTenant() t: TenantRequestContext, @Query(new ZodPipe(ordersQuery)) q: z.infer<typeof ordersQuery>) {
    return this.ordersService.list(t.tenantId, { ...q, includeTest: q.test === 'true' });
  }

  @RequireTenant()
  @Patch('orders/:id')
  setStatus(@CurrentTenant() t: TenantRequestContext, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(orderStatusSchema)) body: z.infer<typeof orderStatusSchema>) {
    return this.ordersService.setStatus(t.tenantId, id, body.status);
  }
}
