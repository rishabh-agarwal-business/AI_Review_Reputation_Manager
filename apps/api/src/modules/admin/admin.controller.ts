import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { AuthUser, CurrentUser, PlatformAdminOnly, ZodPipe } from '@platform/core';
import { BUSINESS_CATEGORIES } from '@platform/shared';
import { z } from 'zod';
import { AdminAnalyticsService } from './admin-analytics.service';
import { AdminManageService } from './admin-manage.service';
import { SmokeSeedService } from './smoke-seed.service';

const rangeQuery = z.object({ days: z.coerce.number().int().refine((d) => [7, 30, 90, 365].includes(d)).default(30) });
const paged = { page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(100).default(25) };
const businessesQuery = z.object({
  search: z.string().trim().max(100).optional(),
  filter: z.enum(['all', 'trial', 'paying', 'complimentary', 'past_due', 'lapsed', 'suspended', 'test', 'unverified']).default('all'),
  ...paged,
});
const usersQuery = z.object({ search: z.string().trim().max(100).optional(), filter: z.enum(['all', 'admins', 'blocked', 'no_business']).default('all'), ...paged });
const auditQuery = z.object({ action: z.string().trim().max(60).optional(), ...paged });
const revenueQuery = rangeQuery.extend(paged);

const businessPatch = z
  .object({
    name: z.string().trim().min(2).max(120),
    category: z.string().trim().min(2).max(40),
    city: z.string().trim().min(2).max(80),
    ownerWhatsapp: z.string().trim().regex(/^\+?\d{10,15}$/, 'Enter a phone number with country code'),
    gstin: z.string().trim().toUpperCase().regex(/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/, 'Not a valid GSTIN').nullable(),
  })
  .partial();
const grantSchema = z.object({
  plan: z.string().min(1).max(40),
  interval: z.enum(['monthly', 'yearly']).default('monthly'),
  quantity: z.number().int().min(1).max(100).default(1),
  days: z.number().int().min(1).max(3650),
  note: z.string().max(300).optional(),
  addons: z.array(z.string().min(1).max(40)).max(10).default([]),
});
const memberSchema = z.object({ email: z.string().trim().email(), name: z.string().trim().max(100).optional(), role: z.enum(['owner', 'admin', 'manager']) });
const phone = z.string().trim().transform((v) => v.replace(/[\s-]/g, '')).pipe(z.string().regex(/^\+?\d{10,15}$/, 'Enter a phone number with country code'));
const createBusinessSchema = z.object({
  name: z.string().trim().min(2).max(120),
  category: z.enum(BUSINESS_CATEGORIES),
  city: z.string().trim().min(2).max(80),
  address: z.string().trim().max(300).optional().or(z.literal('').transform(() => undefined)),
  googleReviewUrl: z.string().trim().url('Paste the full link, starting with https://').optional().or(z.literal('').transform(() => undefined)),
  ownerWhatsapp: phone,
  gstin: z.string().trim().toUpperCase().regex(/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/, 'Not a valid GSTIN').optional().or(z.literal('').transform(() => undefined)),
  owner: z.object({ name: z.string().trim().min(1).max(100), email: z.string().trim().email() }).optional(),
  googlePlaceId: z.string().trim().max(300).optional().or(z.literal('').transform(() => undefined)),
  verificationNote: z.string().trim().max(500).optional().or(z.literal('').transform(() => undefined)),
});
const placesQuery = z.object({ q: z.string().trim().min(3).max(150) });
const deleteBusinessSchema = z.object({ confirm: z.string().min(1) });
const testSchema = z.object({ isTest: z.boolean() });
const verifySchema = z.object({ verified: z.boolean(), note: z.string().trim().max(500).optional() });
const userPatch = z
  .object({
    name: z.string().trim().min(1).max(100),
    email: z.string().trim().email(),
    phone: z.string().trim().max(20).nullable(),
    isPlatformAdmin: z.boolean(),
  })
  .partial();
const blockSchema = z.object({ blocked: z.boolean(), reason: z.string().max(300).optional() });
const deleteUserSchema = z.object({ alsoSoleBusinesses: z.boolean().default(false) });
const paise = z.number().int().min(0).max(10_00_00_000);
const costsSchema = z.object({
  whatsappPaise: paise,
  smsPaise: paise,
  aiInputPerMillionPaise: paise,
  aiOutputPerMillionPaise: paise,
  paymentFeePercent: z.number().min(0).max(10),
  infraMonthlyPaise: paise,
});
const smokeSchema = z.object({ ownerWhatsapp: z.string().trim().regex(/^\+?\d{10,15}$/).optional() });

/** Rating Badhao admin console: analytics, money, and full control over businesses and people. */
@PlatformAdminOnly()
@Controller('admin')
export class ProductAdminController {
  constructor(
    private readonly analytics: AdminAnalyticsService,
    private readonly manage: AdminManageService,
    private readonly smoke: SmokeSeedService,
  ) {}

  @Get('overview')
  overview(@Query(new ZodPipe(rangeQuery)) q: z.infer<typeof rangeQuery>) {
    return this.analytics.overview(q.days);
  }

  @Get('traffic')
  traffic(@Query(new ZodPipe(rangeQuery)) q: z.infer<typeof rangeQuery>) {
    return this.analytics.traffic(q.days);
  }

  @Get('usage')
  usage(@Query(new ZodPipe(rangeQuery)) q: z.infer<typeof rangeQuery>) {
    return this.analytics.usage(q.days);
  }

  @Get('revenue')
  revenue(@Query(new ZodPipe(revenueQuery)) q: z.infer<typeof revenueQuery>) {
    return this.analytics.revenue(q.days, q);
  }

  // ---- Businesses ----

  @Get('businesses')
  businesses(@Query(new ZodPipe(businessesQuery)) q: z.infer<typeof businessesQuery>) {
    return this.manage.listBusinesses(q);
  }

  @Get('businesses/:id')
  business(@Param('id', ParseUUIDPipe) id: string) {
    return this.manage.business(id);
  }

  @HttpCode(204)
  @Patch('businesses/:id')
  updateBusiness(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(businessPatch)) body: z.infer<typeof businessPatch>) {
    return this.manage.updateBusiness(u.userId, id, body);
  }

  @HttpCode(204)
  @Post('businesses/:id/plan')
  grantPlan(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(grantSchema)) body: z.infer<typeof grantSchema>) {
    return this.manage.grantPlan(u.userId, id, body);
  }

  @HttpCode(204)
  @Post('businesses/:id/plan/end')
  endPlan(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.manage.endPlan(u.userId, id);
  }

  @HttpCode(204)
  @Post('businesses/:id/verify')
  setVerified(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(verifySchema)) body: z.infer<typeof verifySchema>) {
    return this.manage.setVerified(u.userId, id, body);
  }

  @HttpCode(204)
  @Post('businesses/:id/test')
  setTest(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(testSchema)) body: z.infer<typeof testSchema>) {
    return this.manage.setTest(u.userId, id, body.isTest);
  }

  @Get('places')
  searchPlaces(@Query(new ZodPipe(placesQuery)) q: z.infer<typeof placesQuery>) {
    return this.manage.searchPlaces(q.q);
  }

  @Post('businesses')
  createBusiness(@CurrentUser() u: AuthUser, @Body(new ZodPipe(createBusinessSchema)) body: z.infer<typeof createBusinessSchema>) {
    return this.manage.createBusiness(u.userId, body);
  }

  @Post('businesses/:id/members')
  addMember(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(memberSchema)) body: z.infer<typeof memberSchema>) {
    return this.manage.addMember(u.userId, id, body);
  }

  @HttpCode(204)
  @Delete('businesses/:id/members/:userId')
  removeMember(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Param('userId', ParseUUIDPipe) userId: string) {
    return this.manage.removeMember(u.userId, id, userId);
  }

  @HttpCode(204)
  @Post('businesses/:id/delete')
  deleteBusiness(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(deleteBusinessSchema)) body: z.infer<typeof deleteBusinessSchema>) {
    return this.manage.deleteBusiness(u.userId, id, body.confirm);
  }

  // ---- People ----

  @Get('users')
  users(@Query(new ZodPipe(usersQuery)) q: z.infer<typeof usersQuery>) {
    return this.manage.listUsers(q);
  }

  @Get('users/:id')
  user(@Param('id', ParseUUIDPipe) id: string) {
    return this.manage.user(id);
  }

  @HttpCode(204)
  @Patch('users/:id')
  updateUser(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(userPatch)) body: z.infer<typeof userPatch>) {
    return this.manage.updateUser(u.userId, id, body);
  }

  @HttpCode(204)
  @Post('users/:id/block')
  block(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(blockSchema)) body: z.infer<typeof blockSchema>) {
    return this.manage.setBlocked(u.userId, id, body.blocked, body.reason);
  }

  @HttpCode(204)
  @Post('users/:id/sessions/revoke')
  revoke(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.manage.revokeSessions(u.userId, id);
  }

  @HttpCode(200)
  @Post('users/:id/password-reset')
  resetLink(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.manage.passwordResetLink(u.userId, id);
  }

  @HttpCode(204)
  @Post('users/:id/delete')
  deleteUser(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(deleteUserSchema)) body: z.infer<typeof deleteUserSchema>) {
    return this.manage.deleteUser(u.userId, id, body.alsoSoleBusinesses);
  }

  // ---- System ----

  @Get('audit-log')
  audit(@Query(new ZodPipe(auditQuery)) q: z.infer<typeof auditQuery>) {
    return this.manage.audit(q);
  }

  @Get('settings/costs')
  costs() {
    return this.analytics.costs();
  }

  @Put('settings/costs')
  saveCosts(@Body(new ZodPipe(costsSchema)) body: z.infer<typeof costsSchema>) {
    return this.analytics.saveCosts(body);
  }

  @HttpCode(200)
  @Post('smoke-test')
  smokeTest(@CurrentUser() u: AuthUser, @Body(new ZodPipe(smokeSchema)) body: z.infer<typeof smokeSchema>) {
    return this.smoke.run(u.userId, body);
  }
}
