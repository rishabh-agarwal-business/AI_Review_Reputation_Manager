# AI Review & Reputation Manager

Product 1 of the SaaS roadmap. Local businesses (clinics, salons, restaurants, gyms…) collect more Google
reviews over WhatsApp/SMS/QR, reply to every review with AI drafts, and hear about bad reviews within minutes.

The repo is also the home of the **platform core** that later products (payment recovery, WhatsApp CRM,
coaching management…) reuse.

## Layout

```
apps/
  api/            NestJS API for this product (reviews, requests, funnel, inbox…)
  web/            Next.js 15 + Tailwind 4 dashboard, public review pages, staff mobile page
packages/
  core/           @platform/core — reusable Nest modules: config, database, auth, multi-tenancy,
                  storage, jobs (BullMQ), messaging (WhatsApp + SMS), AI — and from Week 4: billing, admin
  shared/         @platform/shared — zod schemas and types used by both apps
infra/            docker-compose for local Postgres + Redis; AWS deploy config
```

### How a new product reuses the core

```ts
@Module({
  imports: [
    CoreModule.forRoot({
      envSchema: coreEnvSchema.extend({ /* product env */ }),
      dbSchema: { ...coreSchema, ...productSchema },
    }),
    // product modules…
  ],
})
export class AppModule {}
```

Every route is authenticated by default. Mark routes with `@Public()`, `@RequireTenant()`,
`@Roles('owner', 'admin')` or `@PlatformAdminOnly()`, and read the verified tenant with `@CurrentTenant()`.
All tenant-owned tables carry `tenant_id`; services always filter by it.

## Local development

Requirements: Node 22, Docker (or a local Postgres 16 + Redis 7).

```bash
npm install
npm run infra:up                       # Postgres + Redis
cp apps/api/.env.example apps/api/.env # fill JWT_ACCESS_SECRET and ENCRYPTION_KEY
npm run build:packages
npm run db:migrate -w @rrm/api         # or: npm run db:migrate:dev -w @rrm/api
npm run dev                            # API on :4000, web on :3000
```

Generate secrets with `openssl rand -base64 48` (JWT) and `openssl rand -base64 32` (encryption key).

After changing a schema: `npm run build -w @platform/core && npm run db:generate`.

## Messaging

`MessagingModule.forRoot({ templates })` gives any product WhatsApp (Meta Cloud API) and SMS (MSG91) with:
queued and scheduled sends (BullMQ), retries with backoff, automatic SMS fallback when WhatsApp fails,
delivery receipts via webhook, and a record of every message in `outbound_messages`.
Without provider keys, sends are **simulated** and logged, so local development works offline.
Template setup: [docs/whatsapp-templates.md](docs/whatsapp-templates.md).

## AI

`AiService` (core) is the single entry point for LLM calls in every product:
- Provider is configuration (`AI_PROVIDER` = anthropic, openai or gemini); two tiers: `write` and `fast`.
- Every call is stored in `ai_generations` (prompt, output, tokens, latency) for audit, cost and plan limits.
- `validate()` guardrails: a rejected output gets one retry with the reason, then fails safely.
- `completeJson()` validates structured output with zod.

In this product: reply drafts in English, Hindi or Hinglish in the business's tone (no invented facts, offers,
contact details or medical claims; checked in code, not just in the prompt), review labelling
(sentiment, topics, staff names), and optional auto-replies to new 4–5★ reviews.

## Google review sync

A BullMQ job scheduler syncs every Google-linked branch every `REVIEW_SYNC_MINUTES`. The first sync imports
recent history without alerting; later syncs stop at the last synced review. New 1–2★ reviews (or reviews
edited down to 1–2★) trigger a WhatsApp alert to the owner, de-duplicated per review.

## Tests

```bash
npm test                      # unit tests (core crypto, AI JSON parsing, reply guardrails)
DATABASE_URL=… npm test -w @rrm/api   # also runs the review-sync integration test against Postgres
```

## Auth model

- Email + password (argon2id). Access token: JWT, 15 min, httpOnly cookie. Refresh token: random,
  stored hashed, 30 days, rotated on every refresh with reuse detection.
- The web app proxies `/api/*` to the API, so cookies are first-party and no CORS is needed in the browser.
- A user can belong to several businesses (tenants); the session carries the active one.

## Build progress

| Week | Scope | Status |
|------|-------|--------|
| 1 | Monorepo, core (auth, tenancy, DB, storage), onboarding, branches, staff, Google profile connect | ✅ |
| 2 | Review requests over WhatsApp/SMS, QR + NFC, rating funnel page, private feedback form | ✅ |
| 3 | Review inbox sync, AI reply drafts, bad-review alerts | ✅ |
| 4 | Dashboard, Razorpay billing (trial, GST invoices), admin, AWS deploy | ⏳ |
