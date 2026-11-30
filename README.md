# Rating Badhao (AI Review & Reputation Manager)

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
                  storage, jobs (BullMQ), messaging (WhatsApp + SMS), AI, billing (Razorpay + GST), admin
  shared/         @platform/shared — zod schemas and types used by both apps
infra/            docker-compose (local), Dockerfiles, AWS CDK stack for ap-south-1
docs/             WhatsApp/SMS templates, deploy guide, launch checklist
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

## Billing

`BillingModule.forRoot(plans)` (core) gives any product: a free trial created with the tenant, Razorpay
Subscriptions checkout (UPI AutoPay, cards), webhook-driven status (signature-checked, idempotent), entitlements
(`billing.entitlements(tenantId)` / `assertActive`), and **GST tax invoices** with gapless numbering per
financial year and CGST+SGST vs IGST by place of supply. Plans for this product live in
`apps/api/src/billing/plans.ts` (Starter ₹799, Growth ₹1,499, Multi-branch ₹1,999/location, + GST; yearly =
2 months free). When a trial or subscription lapses, sending and AI pause but public review pages keep working.

## Admin

`/admin` (platform staff only): MRR, paying/trial counts, business search, extend trial, suspend/reactivate.
Every action is written to `audit_logs`. Grant access with `npm run admin:grant -w @rrm/api -- email`.

## Deploy

AWS Mumbai via CDK (`infra/aws`): ECS Fargate (web, api, worker) behind one ALB, RDS PostgreSQL, ElastiCache
Redis, S3 + CloudFront, Secrets Manager. GitHub Actions runs CI on every push and deploys `main` after CI passes.
Full guide: [docs/deploy.md](docs/deploy.md). Launch steps: [docs/launch-checklist.md](docs/launch-checklist.md).

## Tests

```bash
npm test   # unit tests: crypto, AI JSON parsing, GST math, reply guardrails
# With DATABASE_URL (migrated) and Redis running, also: review-sync integration,
# and a full-app test of auth, tenant isolation, trial limits and admin access.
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
| 4 | Dashboard, Razorpay billing (trial, GST invoices), admin, AWS deploy | ✅ |

## Not in the MVP (per roadmap, Phase 2+)

Monthly AI report and owner Q&A, website review widget, Google Pub/Sub instant review notifications,
plan changes without cancelling, competitor tracking. The data needed for reports (labels, topics, staff
mentions) is already stored.

## Sign in with Google

`GET /api/auth/google` starts an OpenID Connect sign-in (scopes `openid email profile`) and
`/api/auth/google/callback` finishes it, sets the usual auth cookies and redirects to `/dashboard`
(or `/onboarding` for a new account). The state parameter is signed and bound to a short-lived httpOnly
nonce cookie. Only Google-verified emails are accepted; an existing account with the same email is reused.

Setup: set `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` and add `{WEB_URL}/api/auth/google/callback` as an
authorised redirect URI on the OAuth client. Without them the button shows as unavailable on the login page
and is hidden on the landing page.

## Theme

Light and dark themes come from the colour tokens in `apps/web/src/app/globals.css`; `[data-theme='dark']`
overrides them. The choice is stored in `localStorage` (falls back to the OS setting) and applied before first
paint. Wrap anything that must stay light (invoices, print cards) in `.theme-light`.
