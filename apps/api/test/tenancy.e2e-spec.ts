/**
 * Boots the whole API against Postgres + Redis and checks auth and tenant isolation end to end.
 * Needs DATABASE_URL (migrated) and Redis on REDIS_URL.
 */
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import { randomBytes } from 'node:crypto';
import request from 'supertest';

const d = process.env.DATABASE_URL ? describe : describe.skip;

d('Auth and tenant isolation', () => {
  let app: INestApplication;
  const suffix = Date.now();

  beforeAll(async () => {
    process.env.JWT_ACCESS_SECRET ??= randomBytes(32).toString('hex');
    process.env.ENCRYPTION_KEY ??= randomBytes(32).toString('base64');
    process.env.WORKERS_ENABLED = 'false';
    const { AppModule } = await import('../src/app.module');
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = mod.createNestApplication();
    app.use(cookieParser());
    app.setGlobalPrefix('api');
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
  });

  async function owner(name: string) {
    const agent = request.agent(app.getHttpServer());
    await agent
      .post('/api/auth/signup')
      .send({ name, email: `${name.toLowerCase()}-${suffix}@example.com`, password: 'password123' })
      .expect(201);
    await agent
      .post('/api/business')
      .send({ name: `${name} Clinic`, category: 'clinic', city: 'Rudrapur', ownerWhatsapp: '+919999999999' })
      .expect(201);
    return agent;
  }

  it('rejects unauthenticated access and bad passwords', async () => {
    await request(app.getHttpServer()).get('/api/business').expect(401);
    await request(app.getHttpServer()).post('/api/auth/login').send({ email: 'nobody@example.com', password: 'x' }).expect(401);
  });

  it('keeps each business’s data separate', async () => {
    const a = await owner('Asha');
    const b = await owner('Bala');

    const staffA = (await a.post('/api/staff').send({ name: 'Pooja' }).expect(201)).body;
    const locA = (await a.get('/api/locations').expect(200)).body[0];
    const reqA = (await a.post('/api/review-requests').send({ locationId: locA.id, phone: '9876500001' }).expect(201)).body;

    // B sees none of A's records…
    expect((await b.get('/api/staff').expect(200)).body).toEqual([]);
    expect((await b.get('/api/review-requests').expect(200)).body.total).toBe(0);
    // …and cannot change, use or read them by id.
    await b.patch(`/api/staff/${staffA.id}`).send({ name: 'Hacked' }).expect(404);
    await b.delete(`/api/locations/${locA.id}`).expect(404);
    await b.post('/api/review-requests').send({ locationId: locA.id, phone: '9876500002' }).expect(404);
    await b.post(`/api/review-requests/${reqA.id}/cancel`).expect(404);
    await b.get(`/api/locations/${locA.id}/qr`).expect(404);

    // A's data is intact.
    expect((await a.get('/api/staff').expect(200)).body[0].name).toBe('Pooja');
  });

  it('new businesses start a trial with plan limits', async () => {
    const c = await owner('Chetan');
    const billing = (await c.get('/api/billing').expect(200)).body;
    expect(billing.entitlements).toMatchObject({ trial: true, active: true, planName: 'Free trial' });
    await c.post('/api/locations').send({ name: 'Second' }).expect(201);
    await c.post('/api/locations').send({ name: 'Third' }).expect(201);
    await c.post('/api/locations').send({ name: 'Fourth' }).expect(402);
  });

  it('blocks the admin console for non-admins', async () => {
    const e = await owner('Esha');
    await e.get('/api/admin/metrics').expect(403);
  });
});
