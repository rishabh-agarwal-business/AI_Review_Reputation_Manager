/**
 * The WhatsApp sales agent end to end, with the AI replaced by a script: a customer message arrives on the
 * business's number, the assistant answers, takes an order, and hands over when asked.
 * Needs DATABASE_URL (migrated) and Redis on REDIS_URL.
 */
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import { randomBytes } from 'node:crypto';
import request from 'supertest';

const d = process.env.DATABASE_URL ? describe : describe.skip;

d('WhatsApp sales agent', () => {
  let app: INestApplication;
  const suffix = Date.now();
  const script: string[] = [];

  beforeAll(async () => {
    process.env.JWT_ACCESS_SECRET ??= randomBytes(32).toString('hex');
    process.env.ENCRYPTION_KEY ??= randomBytes(32).toString('base64');
    process.env.WORKERS_ENABLED = 'false';
    const { AppModule } = await import('../src/app.module');
    const { AiService } = await import('@platform/core');
    const mod = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(AiService)
      .useValue({
        configured: true,
        async completeJson(_req: unknown, schema: { safeParse: (v: unknown) => { success: boolean; data?: unknown; error?: { issues: { message: string }[] } } }) {
          const next = script.shift();
          if (!next) throw new Error('No scripted AI answer left');
          const r = schema.safeParse(JSON.parse(next));
          if (!r.success) throw new Error(`Scripted answer rejected: ${r.error?.issues[0]?.message}`);
          return { value: r.data, generationId: 'g', simulated: false };
        },
      })
      .compile();
    app = mod.createNestApplication();
    app.use(cookieParser());
    app.setGlobalPrefix('api');
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
  });

  let tenantId = '';
  /** Runs what the inbox worker would run for this business's queued inbound messages. */
  async function drain() {
    const { InboxService, waMessages } = await import('@platform/core');
    const { DB } = await import('@platform/core');
    const { and, eq } = await import('drizzle-orm');
    const rows = await app
      .get(DB)
      .select({ id: waMessages.id })
      .from(waMessages)
      .where(and(eq(waMessages.status, 'received'), eq(waMessages.tenantId, tenantId)));
    for (const r of rows) {
      await app.get(InboxService).dispatch({ kind: 'business', messageId: r.id });
      await app.get(DB).update(waMessages).set({ status: 'read' }).where(eq(waMessages.id, r.id));
    }
  }

  it('answers, takes an order and hands over', async () => {
    const agent = request.agent(app.getHttpServer());
    await agent.post('/api/auth/signup').send({ name: 'Gym Owner', email: `gym-${suffix}@example.com`, password: 'password123' }).expect(201);
    tenantId = (await agent.post('/api/business').send({ name: 'Power Gym', category: 'gym', city: 'Rudrapur', ownerWhatsapp: '9999999999' }).expect(201)).body.tenantId;

    // Setup: catalogue from a pasted list, settings, and the business's own number.
    const imported = await agent.post('/api/sales-agent/catalog/import').send({ text: 'Monthly membership - 1500 per month\nProtein shake 120' }).expect(201);
    expect(imported.body.added).toBe(2);
    await agent.put('/api/sales-agent/settings').send({ enabled: true, about: 'Open 6am–10pm', takes: 'both' }).expect(200);
    const phoneNumberId = String(Date.now()).slice(-12);
    await agent.put('/api/sales-agent/number').send({ phoneNumberId, accessToken: 'test-token-'.padEnd(30, 'x') }).expect(200);

    const { InboxService } = await import('@platform/core');
    const inbox = app.get(InboxService);
    const customer = `9198${String(suffix).slice(-8)}`;

    // 1. A question: answered from the catalogue.
    script.push(JSON.stringify({ reply: 'Monthly membership ₹1,500 per month hai ji 🙂', action: 'none' }));
    await inbox.receiveFromWebhook(phoneNumberId, customer, 'Amit', { type: 'text', text: 'membership kitne ki hai?', providerMessageId: `wamid.${suffix}.1` });
    // Meta redelivers webhooks: the same message must not be stored or answered twice.
    await inbox.receiveFromWebhook(phoneNumberId, customer, 'Amit', { type: 'text', text: 'membership kitne ki hai?', providerMessageId: `wamid.${suffix}.1` });
    await drain();

    const chats = (await agent.get('/api/sales-agent/chats').expect(200)).body;
    expect(chats).toHaveLength(1);
    let thread = (await agent.get(`/api/sales-agent/chats/${chats[0].id}`).expect(200)).body;
    expect(thread.messages.map((m: { author: string }) => m.author)).toEqual(['customer', 'ai']);
    expect(thread.messages[1].text).toContain('₹1,500');

    // 2. An invented price is rejected by the guardrail: the chat goes to staff instead.
    script.push(JSON.stringify({ reply: 'Special offer: ₹999 only!', action: 'none' }));
    await inbox.receiveFromWebhook(phoneNumberId, customer, 'Amit', { type: 'text', text: 'koi offer?', providerMessageId: `wamid.${suffix}.2` });
    await drain();
    thread = (await agent.get(`/api/sales-agent/chats/${chats[0].id}`).expect(200)).body;
    expect(thread.conversation.mode).toBe('human');
    expect(thread.messages.at(-1).text).not.toContain('999');

    // 3. Back to the assistant; the customer confirms an order.
    await agent.post(`/api/sales-agent/chats/${chats[0].id}/mode`).send({ mode: 'ai' }).expect(200);
    script.push(
      JSON.stringify({
        reply: '2 Protein shake, total ₹240. Pickup at the counter.',
        action: 'order',
        order: { items: [{ name: 'protein shake', qty: 2 }], customerName: 'Amit' },
      }),
    );
    await inbox.receiveFromWebhook(phoneNumberId, customer, 'Amit', { type: 'text', text: 'haan 2 shake confirm kar do', providerMessageId: `wamid.${suffix}.3` });
    await drain();
    const orders = (await agent.get('/api/sales-agent/orders').expect(200)).body;
    expect(orders.total).toBe(1);
    expect(orders.items[0]).toMatchObject({ number: 1, kind: 'order', totalPaise: 24000, status: 'new', customerName: 'Amit' });
    thread = (await agent.get(`/api/sales-agent/chats/${chats[0].id}`).expect(200)).body;
    expect(thread.messages.at(-1).text).toContain('#1');

    // 4. Staff reply takes the chat over; the assistant then stays quiet.
    await agent.post(`/api/sales-agent/chats/${chats[0].id}/reply`).send({ text: 'Thank you Amit ji!' }).expect(201);
    await inbox.receiveFromWebhook(phoneNumberId, customer, 'Amit', { type: 'text', text: 'ok', providerMessageId: `wamid.${suffix}.4` });
    await drain(); // no scripted answer queued: would throw if the assistant tried to answer
    thread = (await agent.get(`/api/sales-agent/chats/${chats[0].id}`).expect(200)).body;
    expect(thread.messages.at(-1)).toMatchObject({ author: 'customer', text: 'ok' });

    await agent.patch(`/api/sales-agent/orders/${orders.items[0].id}`).send({ status: 'confirmed' }).expect(200);
  });

  it('keeps another business out of the chats', async () => {
    const other = request.agent(app.getHttpServer());
    await other.post('/api/auth/signup').send({ name: 'Other', email: `other-agent-${suffix}@example.com`, password: 'password123' }).expect(201);
    await other.post('/api/business').send({ name: 'Other Shop', category: 'clinic', city: 'Rudrapur', ownerWhatsapp: '9999999998' }).expect(201);
    expect((await other.get('/api/sales-agent/chats').expect(200)).body).toEqual([]);
    expect((await other.get('/api/sales-agent/orders').expect(200)).body.total).toBe(0);
  });
});
