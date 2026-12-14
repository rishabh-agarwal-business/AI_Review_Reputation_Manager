import { ConflictException, ForbiddenException, Injectable, NotFoundException, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CryptoService, Database, InjectDb, MessagingService, OutboundMessage, tenants } from '@platform/core';
import type { CreateReviewRequestInput, RequestStatus } from '@platform/shared';
import { and, desc, eq, gte, inArray, ne, sql } from 'drizzle-orm';
import { PlanLimits } from '../../billing/plan-limits';
import { businesses, locations, reviewRequests, staff } from '../../db';

const DEDUPE_DAYS = 30;
const RANK: Record<RequestStatus, number> = {
  scheduled: 0,
  failed: 1,
  sent: 1,
  delivered: 2,
  opened: 3,
  rated: 4,
  reviewed: 5,
  feedback: 5,
};

export interface RequestActor {
  userId?: string;
  staffId?: string;
}

@Injectable()
export class RequestsService implements OnModuleInit {
  constructor(
    @InjectDb() private readonly db: Database,
    private readonly messaging: MessagingService,
    private readonly crypto: CryptoService,
    private readonly config: ConfigService,
    private readonly limits: PlanLimits,
  ) {}

  onModuleInit() {
    this.messaging.onStatusChange((msg) => this.onMessageStatus(msg));
  }

  async create(tenantId: string, input: CreateReviewRequestInput, actor: RequestActor) {
    const [loc] = await this.db
      .select({ id: locations.id, slug: locations.slug, tenantName: tenants.name })
      .from(locations)
      .innerJoin(tenants, eq(tenants.id, locations.tenantId))
      .where(and(eq(locations.tenantId, tenantId), eq(locations.id, input.locationId)))
      .limit(1);
    if (!loc) throw new NotFoundException('Branch not found');
    // Messages go out in the business's name, so only to businesses shown to be run by this account.
    const [biz] = await this.db.select({ verifiedAt: businesses.verifiedAt }).from(businesses).where(eq(businesses.tenantId, tenantId)).limit(1);
    if (!biz?.verifiedAt) {
      throw new ForbiddenException({
        statusCode: 403,
        code: 'NOT_VERIFIED',
        message:
          'Your business isn’t verified yet, so review requests can’t be sent in its name. Connect your Google Business Profile, or ask us to verify it (Settings → Verification).',
      });
    }
    await this.limits.assertCanSendRequest(tenantId);

    if (!input.force) {
      const since = new Date(Date.now() - DEDUPE_DAYS * 86_400_000);
      const [recent] = await this.db
        .select({ createdAt: reviewRequests.createdAt })
        .from(reviewRequests)
        .where(
          and(
            eq(reviewRequests.tenantId, tenantId),
            eq(reviewRequests.customerPhone, input.phone),
            ne(reviewRequests.status, 'failed'),
            gte(reviewRequests.createdAt, since),
          ),
        )
        .orderBy(desc(reviewRequests.createdAt))
        .limit(1);
      if (recent) {
        throw new ConflictException({
          message: `This customer already got a request on ${recent.createdAt.toLocaleDateString('en-IN')}. Send again anyway?`,
          code: 'DUPLICATE_RECENT',
        });
      }
    }

    const token = this.crypto.randomToken(6);
    const linkPath = `${loc.slug}?t=${token}`;
    const delayMs = input.delayMinutes * 60_000;

    const [request] = await this.db
      .insert(reviewRequests)
      .values({
        tenantId,
        locationId: loc.id,
        staffId: actor.staffId,
        sentByUserId: actor.userId,
        customerName: input.customerName,
        customerPhone: input.phone,
        route: input.channel,
        token,
        scheduledFor: new Date(Date.now() + delayMs),
      })
      .returning();

    const msg = await this.messaging.send({
      tenantId,
      to: input.phone,
      route: input.channel,
      template: 'review_request',
      vars: {
        customerName: input.customerName ?? '',
        businessName: loc.tenantName,
        linkPath,
        link: `${this.config.get('WEB_URL')}/r/${linkPath}`,
      },
      refType: 'review_request',
      refId: request!.id,
      delayMs,
    });
    await this.db.update(reviewRequests).set({ messageId: msg.id }).where(eq(reviewRequests.id, request!.id));
    return { ...request!, messageId: msg.id };
  }

  async list(tenantId: string, q: { page: number; pageSize: number; locationId?: string; status?: RequestStatus }) {
    const where = and(
      eq(reviewRequests.tenantId, tenantId),
      q.locationId ? eq(reviewRequests.locationId, q.locationId) : undefined,
      q.status ? eq(reviewRequests.status, q.status) : undefined,
    );
    const [rows, [{ total }]] = await Promise.all([
      this.db
        .select({
          id: reviewRequests.id,
          customerName: reviewRequests.customerName,
          customerPhone: reviewRequests.customerPhone,
          status: reviewRequests.status,
          rating: reviewRequests.rating,
          route: reviewRequests.route,
          error: reviewRequests.error,
          scheduledFor: reviewRequests.scheduledFor,
          createdAt: reviewRequests.createdAt,
          locationName: locations.name,
          staffName: staff.name,
        })
        .from(reviewRequests)
        .innerJoin(locations, eq(locations.id, reviewRequests.locationId))
        .leftJoin(staff, eq(staff.id, reviewRequests.staffId))
        .where(where)
        .orderBy(desc(reviewRequests.createdAt))
        .limit(q.pageSize)
        .offset((q.page - 1) * q.pageSize),
      this.db.select({ total: sql<number>`count(*)::int` }).from(reviewRequests).where(where),
    ]) as [unknown[], { total: number }[]];
    return { items: rows, total, page: q.page, pageSize: q.pageSize };
  }

  /** Cancels a request that is still waiting to be sent. */
  async cancel(tenantId: string, id: string) {
    const [req] = await this.db
      .select()
      .from(reviewRequests)
      .where(and(eq(reviewRequests.tenantId, tenantId), eq(reviewRequests.id, id)))
      .limit(1);
    if (!req) throw new NotFoundException('Request not found');
    if (req.status !== 'scheduled' || !req.messageId || !(await this.messaging.cancel(req.messageId))) {
      throw new ConflictException('This request has already been sent');
    }
    await this.db.update(reviewRequests).set({ status: 'failed', error: 'Cancelled' }).where(eq(reviewRequests.id, id));
  }

  /** Moves a request forward through the funnel; never backwards. */
  async advance(requestId: string, status: RequestStatus, patch: Partial<typeof reviewRequests.$inferInsert> = {}) {
    const allowedFrom = (Object.keys(RANK) as RequestStatus[]).filter((s) => RANK[s] < RANK[status]);
    await this.db
      .update(reviewRequests)
      .set({ status, ...patch })
      .where(and(eq(reviewRequests.id, requestId), inArray(reviewRequests.status, allowedFrom)));
  }

  findByToken(token: string) {
    return this.db
      .select()
      .from(reviewRequests)
      .where(eq(reviewRequests.token, token))
      .limit(1)
      .then((r) => r[0] ?? null);
  }

  private async onMessageStatus(msg: OutboundMessage) {
    if (msg.refType !== 'review_request' || !msg.refId) return;
    if (msg.status === 'sent') await this.advance(msg.refId, 'sent');
    if (msg.status === 'delivered' || msg.status === 'read') await this.advance(msg.refId, 'delivered');
    if (msg.status === 'failed') {
      await this.db
        .update(reviewRequests)
        .set({ status: 'failed', error: msg.error })
        .where(and(eq(reviewRequests.id, msg.refId), inArray(reviewRequests.status, ['scheduled', 'sent'])));
    }
  }
}
