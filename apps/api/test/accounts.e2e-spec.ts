/**
 * Accounts & payment recovery end to end, with the AI replaced by a script: the owner keeps the ledger by
 * WhatsApp and the dashboard, reminders go out on schedule, and STOP is respected.
 * Needs DATABASE_URL (migrated) and Redis on REDIS_URL.
 */
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import { randomBytes } from 'node:crypto';
import request from 'supertest';

const d = process.env.DATABASE_URL ? describe : describe.skip;

d('Accounts & payment recovery', () => {
  let app: INestApplication;
  const suffix = Date.now();
  const script: unknown[] = [];
  const ownerPhone = `9176${String(suffix).slice(-8)}`;
  const partyPhone = `9186${String(suffix).slice(-8)}`;
  const replies: string[] = [];

  beforeAll(async () => {
    process.env.JWT_ACCESS_SECRET ??= randomBytes(32).toString('hex');
    process.env.ENCRYPTION_KEY ??= randomBytes(32).toString('base64');
    process.env.WORKERS_ENABLED = 'false';
    const { AppModule } = await import('../src/app.module');
    const { AiService, InboxService } = await import('@platform/core');
    const mod = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(AiService)
      .useValue({
        configured: true,
        async completeJson(_req: unknown, schema: { parse: (v: unknown) => unknown }) {
          if (!script.length) throw new Error('No scripted AI answer left');
          return { value: schema.parse(script.shift()), generationId: randomUUIDish(), simulated: false };
        },
      })
      .compile();
    app = mod.createNestApplication();
    app.use(cookieParser());
    app.setGlobalPrefix('api');
    await app.init();
    jest.spyOn(app.get(InboxService), 'replyFromPlatform').mockImplementation(async (_to: string, text: string) => {
      replies.push(text);
      return { providerMessageId: 'sim', simulated: true };
    });
  });

  afterAll(async () => {
    await app?.close();
  });

  const randomUUIDish = () => '00000000-0000-4000-8000-' + randomBytes(6).toString('hex');

  async function owner(text: string) {
    const { AccountsWhatsappService } = await import('../src/modules/accounts/accounts-whatsapp.service');
    await app.get(AccountsWhatsappService).handle({ from: ownerPhone, name: 'Owner', message: { type: 'text', text } });
    return replies.at(-1)!;
  }

  it('keeps the ledger from WhatsApp and the dashboard, and sends reminders', async () => {
    const agent = request.agent(app.getHttpServer());
    await agent.post('/api/auth/signup').send({ name: 'Trader', email: `trader-${suffix}@example.com`, password: 'password123' }).expect(201);
    const biz = await agent.post('/api/business').send({ name: 'Agarwal Hardware', category: 'other', city: 'Rudrapur', ownerWhatsapp: `+${ownerPhone}` }).expect(201);
    const tenantId = biz.body.tenantId as string;

    // A bill by text.
    script.push({ intent: 'bill', party: 'Ramesh Traders', partyPhone: null, amount: 2500, date: null, note: null });
    expect(await owner('Ramesh Traders 2500 udhaar')).toMatch(/Bill noted: Ramesh Traders owes ₹2,500[\s\S]*Total due from Ramesh Traders: \*₹2,500\*[\s\S]*reply: \*Ramesh Traders 98XXXXXXXX\*/);

    // Their number, so reminders can go out.
    script.push({ intent: 'other', party: 'ramesh traders', partyPhone: partyPhone.slice(2), amount: null, date: null, note: null });
    expect(await owner(`Ramesh traders ${partyPhone.slice(2)}`)).toContain(`+${partyPhone}`);

    // A bill photo from the dashboard (same reader as WhatsApp).
    script.push({ isBill: true, direction: 'theirs_to_pay', party: 'RAMESH TRADERS', partyPhone: null, amount: 1500, date: '2026-12-01', billNumber: '17', paid: false, summary: 'paint' });
    const photo = await agent.post('/api/accounts/bill-photo').attach('file', Buffer.from('fake'), { filename: 'bill.jpg', contentType: 'image/jpeg' }).expect(200);
    expect(photo.body.message).toContain('Total due from Ramesh Traders: *₹4,000*');

    // A supplier's bill is not added.
    script.push({ isBill: true, direction: 'ours_to_pay', party: 'Asian Paints', partyPhone: null, amount: 9000, date: null, billNumber: null, paid: false, summary: null });
    const supplier = await agent.post('/api/accounts/bill-photo').attach('file', Buffer.from('fake'), { filename: 'b.jpg', contentType: 'image/jpeg' }).expect(200);
    expect(supplier.body.message).toContain('bill from your supplier');

    // A payment, then undo it.
    script.push({ intent: 'payment', party: 'Ramesh Traders', partyPhone: null, amount: 1000, date: null, note: null });
    expect(await owner('Ramesh Traders ne 1000 diye')).toContain('*₹3,000*');
    expect(await owner('undo')).toContain('Removed: payment of ₹1,000');
    expect(await owner('hisaab')).toContain('*₹4,000* due from 1 customer');

    const overview = (await agent.get('/api/accounts').expect(200)).body;
    expect(overview.totals).toEqual({ due: 400000, parties: 1, withoutPhone: 0 });
    const party = overview.parties[0];
    expect(party).toMatchObject({ name: 'Ramesh Traders', phone: partyPhone, balance: 400000, oldestUnpaid: '2026-12-01' });

    // Reminders: on, due straight away; the second run the same day sends nothing.
    await agent.put('/api/accounts/settings').send({ remindersEnabled: true, firstAfterDays: 0, everyDays: 7, paymentInfo: 'UPI agarwalhw@okicici' }).expect(200);
    const { RemindersService } = await import('../src/modules/accounts/reminders');
    const reminders = app.get(RemindersService);
    expect(await reminders.run(tenantId)).toBe(1);
    expect(await reminders.run(tenantId)).toBe(0);
    const { DB, outboundMessages } = await import('@platform/core');
    const { and, eq } = await import('drizzle-orm');
    const [sent] = await app.get(DB).select().from(outboundMessages).where(and(eq(outboundMessages.tenantId, tenantId), eq(outboundMessages.template, 'payment_reminder')));
    expect(sent?.to).toBe(partyPhone);
    expect(sent?.variables).toMatchObject({ party: 'Ramesh Traders', business: 'Agarwal Hardware', amount: '₹4,000', since: '1 Dec 2026', pay: 'Pay: UPI agarwalhw@okicici' });

    // The party replies STOP: no more reminders, even from the button.
    const { AccountsWhatsappService } = await import('../src/modules/accounts/accounts-whatsapp.service');
    await app.get(AccountsWhatsappService).handle({ from: partyPhone, name: 'Ramesh', message: { type: 'text', text: 'STOP' } });
    const res = await agent.post(`/api/accounts/parties/${party.id}/remind`).expect(400);
    expect(res.body.message).toContain('asked not to get reminders');

    // Marking paid clears the balance.
    await agent.post(`/api/accounts/parties/${party.id}/paid`).expect(200);
    expect((await agent.get('/api/accounts').expect(200)).body.totals.due).toBe(0);
  });

  it('ignores WhatsApp messages from numbers that are not an owner', async () => {
    const before = replies.length;
    const { AccountsWhatsappService } = await import('../src/modules/accounts/accounts-whatsapp.service');
    await app.get(AccountsWhatsappService).handle({ from: '910000000001', name: 'Stranger', message: { type: 'text', text: 'Ramesh 500 udhaar' } });
    expect(replies.length).toBe(before);
  });
});
