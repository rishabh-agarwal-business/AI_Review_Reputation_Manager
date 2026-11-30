import { Body, Controller, HttpCode, Post, Req } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { analyticsEvents, Database, InjectDb, Public, ZodPipe } from '@platform/core';
import type { Request } from 'express';
import { z } from 'zod';

const eventSchema = z.object({
  v: z.string().min(8).max(64),
  n: z.enum(['page_view', 'click', 'signup']),
  p: z.string().min(1).max(300),
  l: z.string().max(80).optional(),
  r: z.string().max(500).optional(),
  us: z.string().max(100).optional(),
  um: z.string().max(100).optional(),
  uc: z.string().max(100).optional(),
});

/** Hostname of an outside referrer; our own pages count as no referrer. */
function referrerHost(ref: string | undefined, host: string | undefined) {
  if (!ref) return null;
  try {
    const h = new URL(ref).hostname.replace(/^www\./, '');
    return host && h === host.replace(/^www\./, '').split(':')[0] ? null : h;
  } catch {
    return null;
  }
}

export function deviceOf(ua: string | undefined): 'mobile' | 'tablet' | 'desktop' {
  if (!ua) return 'desktop';
  if (/ipad|tablet|(android(?!.*mobile))/i.test(ua)) return 'tablet';
  if (/mobi|iphone|android/i.test(ua)) return 'mobile';
  return 'desktop';
}

/** Anonymous page views and clicks for the admin analytics. No cookies, no personal data. */
@Controller()
export class TrackingController {
  constructor(@InjectDb() private readonly db: Database) {}

  @Public()
  @Throttle({ default: { limit: 120, ttl: 60_000 } })
  @HttpCode(204)
  @Post('t')
  async track(@Body(new ZodPipe(eventSchema)) e: z.infer<typeof eventSchema>, @Req() req: Request) {
    // Skip obvious bots so crawlers don't inflate visitor counts.
    if (/bot|crawl|spider|preview|headless|lighthouse/i.test(req.headers['user-agent'] ?? '')) return;
    const country = req.headers['cf-ipcountry'];
    await this.db.insert(analyticsEvents).values({
      visitorId: e.v,
      name: e.n,
      path: e.p.split('?')[0]!.slice(0, 200),
      label: e.l ?? null,
      referrer: referrerHost(e.r, req.headers.host),
      utmSource: e.us ?? null,
      utmMedium: e.um ?? null,
      utmCampaign: e.uc ?? null,
      device: deviceOf(req.headers['user-agent']),
      country: typeof country === 'string' && country !== 'XX' ? country : null,
    });
  }
}
