/**
 * A phone call end to end: a fake Exotel Voicebot stream talks to the real API, which bridges it to a fake
 * OpenAI Realtime server. Checks audio framing, the greeting, a booking by function call, barge-in, hang-up,
 * the call log and the Exotel Passthru answer.
 * Needs DATABASE_URL (migrated) and Redis on REDIS_URL.
 */
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import { randomBytes } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import request from 'supertest';
import WebSocket, { WebSocketServer } from 'ws';

const d = process.env.DATABASE_URL ? describe : describe.skip;
type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function until<T>(fn: () => T | undefined | null | false, ms = 5000): Promise<T> {
  const end = Date.now() + ms;
  for (;;) {
    const v = fn();
    if (v) return v;
    if (Date.now() > end) throw new Error('Timed out waiting');
    await wait(20);
  }
}

d('AI voice receptionist', () => {
  let app: INestApplication;
  let fakeOpenAi: WebSocketServer;
  let rt: WebSocket | null = null;
  const fromOpenAiClient: Json[] = [];
  const suffix = Date.now();
  const exophone = `9180${String(suffix).slice(-8)}`;
  const auth = 'Basic ' + Buffer.from('exotel:secret-pass').toString('base64');

  beforeAll(async () => {
    fakeOpenAi = new WebSocketServer({ port: 0 });
    fakeOpenAi.on('connection', (ws, req) => {
      expect(req.headers.authorization).toBe('Bearer test-voice-key');
      rt = ws;
      ws.on('message', (raw) => fromOpenAiClient.push(JSON.parse(raw.toString())));
    });
    process.env.JWT_ACCESS_SECRET ??= randomBytes(32).toString('hex');
    process.env.ENCRYPTION_KEY ??= randomBytes(32).toString('base64');
    process.env.WORKERS_ENABLED = 'false';
    process.env.VOICE_API_KEY = 'test-voice-key';
    process.env.VOICE_REALTIME_URL = `ws://127.0.0.1:${(fakeOpenAi.address() as AddressInfo).port}/v1/realtime`;
    process.env.VOICE_STREAM_USER = 'exotel';
    process.env.VOICE_STREAM_PASSWORD = 'secret-pass';
    const { AppModule } = await import('../src/app.module');
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = mod.createNestApplication();
    app.use(cookieParser());
    app.setGlobalPrefix('api');
    await app.listen(0, '127.0.0.1');
  });

  afterAll(async () => {
    await app?.close();
    fakeOpenAi?.close();
  });

  it('answers a call, books an appointment and hangs up', async () => {
    const agent = request.agent(app.getHttpServer());
    await agent.post('/api/auth/signup').send({ name: 'Salon Owner', email: `salon-${suffix}@example.com`, password: 'password123' }).expect(201);
    const biz = await agent.post('/api/business').send({ name: 'Glow Salon', category: 'salon', city: 'Rudrapur', ownerWhatsapp: '9999977777' }).expect(201);
    const tenantId = biz.body.tenantId as string;
    await agent.post('/api/sales-agent/catalog/import').send({ text: 'Haircut - 300\nFacial - 900' }).expect(201);
    await agent.put('/api/sales-agent/settings').send({ about: 'Open 10am–8pm. Tuesday closed.' }).expect(200);

    // Can't switch on without a number; staff assign one.
    await agent.put('/api/voice/settings').send({ enabled: true }).expect(400);
    const { VoiceService } = await import('../src/modules/voice/voice.service');
    await app.get(VoiceService).assignNumber(tenantId, exophone);
    await agent.put('/api/voice/settings').send({ enabled: true }).expect(200);

    const port = (app.getHttpServer().address() as AddressInfo).port;
    // Wrong credentials are refused.
    const bad = new WebSocket(`ws://127.0.0.1:${port}/api/voice/exotel/stream`, { headers: { Authorization: 'Basic bm9wZTpub3Bl' } });
    await new Promise((r) => bad.on('error', r));

    const exotel = new WebSocket(`ws://127.0.0.1:${port}/api/voice/exotel/stream?sample-rate=24000`, { headers: { Authorization: auth } });
    const toExotel: Json[] = [];
    let closed = false;
    exotel.on('message', (raw) => toExotel.push(JSON.parse(raw.toString())));
    exotel.on('close', () => (closed = true));
    await new Promise((r) => exotel.on('open', r));
    const callSid = `call-${suffix}`;
    exotel.send(JSON.stringify({ event: 'connected' }));
    exotel.send(
      JSON.stringify({
        event: 'start',
        sequence_number: 1,
        stream_sid: 'stream-1',
        start: { stream_sid: 'stream-1', call_sid: callSid, account_sid: 'acc', from: '09876501234', to: `0${exophone.slice(2)}`, custom_parameters: {}, media_format: { encoding: 'base64', sample_rate: '24000' } },
      }),
    );
    exotel.send(JSON.stringify({ event: 'media', stream_sid: 'stream-1', media: { chunk: 1, timestamp: '20', payload: Buffer.alloc(960).toString('base64') } }));

    // The session is set up with the business's details, and the receptionist greets first.
    await until(() => rt);
    const session = await until(() => fromOpenAiClient.find((m) => m.type === 'session.update'));
    expect(session.session.instructions).toContain('Glow Salon');
    expect(session.session.instructions).toContain('Haircut: ₹300');
    expect(session.session.audio.input.format).toEqual({ type: 'audio/pcm', rate: 24000 });
    expect(session.session.tools.map((t: Json) => t.name)).toEqual(['book_appointment', 'take_message', 'end_call', 'transfer_to_person']);
    const greet = await until(() => fromOpenAiClient.find((m) => m.type === 'response.create'));
    expect(greet.response.instructions).toContain('Glow Salon');
    // Audio received before the model connected is passed on.
    await until(() => fromOpenAiClient.find((m) => m.type === 'input_audio_buffer.append'));

    // 7,000 bytes of speech → one 4,800-byte chunk, then the rest padded to whole 20 ms frames (2,880), then a mark.
    const send = (m: Json) => rt!.send(JSON.stringify(m));
    send({ type: 'response.output_audio.delta', item_id: 'item-1', delta: Buffer.alloc(7000, 1).toString('base64') });
    send({ type: 'response.output_audio.done', item_id: 'item-1' });
    send({ type: 'response.output_audio_transcript.done', transcript: 'Namaste! Glow Salon mein aapka swagat hai.' });
    const media = await until(() => {
      const m = toExotel.filter((x) => x.event === 'media');
      return m.length >= 2 && m;
    });
    expect(media.map((m) => Buffer.from(m.media.payload, 'base64').length)).toEqual([4800, 2880]);
    const mark = await until(() => toExotel.find((x) => x.event === 'mark'));
    exotel.send(JSON.stringify({ event: 'mark', stream_sid: 'stream-1', mark: { name: mark.mark.name } }));

    // The caller books a haircut.
    send({ type: 'conversation.item.input_audio_transcription.completed', transcript: 'Kal shaam 6 baje haircut book kar do, naam Neha.' });
    send({ type: 'response.function_call_arguments.done', call_id: 'fc-1', name: 'book_appointment', arguments: JSON.stringify({ caller_name: 'Neha', items: ['haircut'], preferred_time: 'kal shaam 6 baje' }) });
    const output = await until(() => fromOpenAiClient.find((m) => m.type === 'conversation.item.create'));
    expect(JSON.parse(output.item.output)).toMatchObject({ ok: true, booking_number: 1 });
    await until(() => fromOpenAiClient.filter((m) => m.type === 'response.create').length >= 2);

    // Barge-in: the caller talks over the receptionist.
    send({ type: 'response.output_audio.delta', item_id: 'item-2', delta: Buffer.alloc(9600, 2).toString('base64') });
    await until(() => toExotel.filter((x) => x.event === 'media').length >= 4);
    send({ type: 'input_audio_buffer.speech_started' });
    await until(() => toExotel.find((x) => x.event === 'clear'));
    const truncate = await until(() => fromOpenAiClient.find((m) => m.type === 'conversation.item.truncate'));
    expect(truncate).toMatchObject({ item_id: 'item-2', content_index: 0 });
    expect(truncate.audio_end_ms).toBeLessThanOrEqual(200);

    // Goodbye: the receptionist hangs up.
    send({ type: 'response.function_call_arguments.done', call_id: 'fc-2', name: 'end_call', arguments: '{}' });
    await until(() => closed, 4000);

    // The call log: duration, transcript, booking; the owner is told; Exotel's next step hangs up.
    const logged = await (async () => {
      for (let i = 0; i < 100; i++) {
        const r = (await agent.get('/api/voice').expect(200)).body.calls[0];
        if (r?.endedAt && r?.summary) return r;
        await wait(50);
      }
      throw new Error('Call not logged');
    })();
    expect(logged).toMatchObject({ callSid, fromPhone: '919876501234', outcome: 'booking', transferRequested: false });
    expect(logged.transcript).toEqual([
      { role: 'assistant', text: 'Namaste! Glow Salon mein aapka swagat hai.' },
      { role: 'caller', text: 'Kal shaam 6 baje haircut book kar do, naam Neha.' },
    ]);
    const orders = (await agent.get('/api/sales-agent/orders').expect(200)).body.items;
    expect(orders[0]).toMatchObject({ kind: 'booking', channel: 'call', customerName: 'Neha', preferredTime: 'kal shaam 6 baje', totalPaise: 30000 });

    const { DB, outboundMessages } = await import('@platform/core');
    const { and, eq } = await import('drizzle-orm');
    const alerts = await app.get(DB).select().from(outboundMessages).where(and(eq(outboundMessages.tenantId, tenantId), eq(outboundMessages.template, 'order_alert')));
    expect(alerts).toHaveLength(1);

    await request(app.getHttpServer()).get(`/api/voice/exotel/after-bot?CallSid=${callSid}`).expect(403);
    await request(app.getHttpServer()).get(`/api/voice/exotel/after-bot?CallSid=${callSid}`).set('Authorization', auth).expect(302);
    // A call the bot never took goes to the owner.
    await request(app.getHttpServer()).get('/api/voice/exotel/after-bot?CallSid=unknown-call').set('Authorization', auth).expect(200);
  });
});
