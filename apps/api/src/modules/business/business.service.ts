import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { BillingService, Database, InjectDb, StorageService, TenancyService, uniqueSlug } from '@platform/core';
import { PlanLimits } from '../../billing/plan-limits';
import { PlacesClient } from '../places/places.client';
import type { CreateBusinessInput, UpdateBusinessInput } from '@platform/shared';
import { count, eq } from 'drizzle-orm';
import { randomBytes } from 'node:crypto';
import { businesses, googleConnections, locations, staff } from '../../db';

const LOGO_TYPES: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };
const MAX_LOGO_BYTES = 2 * 1024 * 1024;

@Injectable()
export class BusinessService {
  constructor(
    @InjectDb() private readonly db: Database,
    private readonly tenancy: TenancyService,
    private readonly storage: StorageService,
    private readonly billing: BillingService,
    private readonly limits: PlanLimits,
    private readonly places: PlacesClient,
  ) {}

  /** Creates tenant + owner membership + business profile + first branch in one transaction. */
  async create(userId: string, input: CreateBusinessInput) {
    // A listing picked from Google Maps fills in the address and the review link for the first branch.
    const place = input.googlePlaceId ? await this.places.get(input.googlePlaceId) : null;
    const { googlePlaceId: _ignored, ...profile } = input;
    return this.db.transaction(async (tx) => {
      const tenant = await this.tenancy.createTenant(input.name, userId, tx);
      await tx.insert(businesses).values({
        tenantId: tenant.id,
        category: profile.category,
        city: profile.city,
        ownerWhatsapp: profile.ownerWhatsapp,
        gstin: profile.gstin,
      });
      await tx.insert(locations).values({
        tenantId: tenant.id,
        name: input.name,
        address: place?.address || input.city,
        googlePlaceId: place?.placeId,
        googleReviewUrl: place?.reviewUrl,
        slug: uniqueSlug(input.name),
      });
      await this.billing.startTrial(tenant.id, tx);
      return tenant;
    });
  }

  async get(tenantId: string) {
    const tenant = await this.tenancy.getTenant(tenantId);
    const [biz] = await this.db.select().from(businesses).where(eq(businesses.tenantId, tenantId)).limit(1);
    if (!tenant || !biz) throw new NotFoundException('Business not found');

    const [[loc], [stf], [google]] = await Promise.all([
      this.db.select({ n: count() }).from(locations).where(eq(locations.tenantId, tenantId)),
      this.db.select({ n: count() }).from(staff).where(eq(staff.tenantId, tenantId)),
      this.db
        .select({ email: googleConnections.googleEmail, status: googleConnections.status })
        .from(googleConnections)
        .where(eq(googleConnections.tenantId, tenantId))
        .limit(1),
    ]);

    return {
      id: tenant.id,
      name: tenant.name,
      ...biz,
      google: google ? { connected: google.status === 'active', email: google.email, status: google.status } : { connected: false },
      counts: { locations: loc?.n ?? 0, staff: stf?.n ?? 0 },
    };
  }

  /** The owner asks platform staff to verify the business, saying how they run it. */
  async requestVerification(tenantId: string, note: string) {
    const [biz] = await this.db.select({ verifiedAt: businesses.verifiedAt }).from(businesses).where(eq(businesses.tenantId, tenantId)).limit(1);
    if (!biz) throw new NotFoundException('Business not found');
    if (biz.verifiedAt) throw new BadRequestException('Your business is already verified.');
    await this.db
      .update(businesses)
      .set({ verificationRequestedAt: new Date(), verificationRequestNote: note.trim() })
      .where(eq(businesses.tenantId, tenantId));
    return this.get(tenantId);
  }

  async update(tenantId: string, input: UpdateBusinessInput) {
    const { name, ...profile } = input;
    if (profile.autoReplyPositive) await this.limits.assertFeature(tenantId, 'autoReplies', 'Auto-replies');
    if (name) await this.tenancy.rename(tenantId, name);
    if (Object.keys(profile).length) {
      await this.db.update(businesses).set(profile).where(eq(businesses.tenantId, tenantId));
    }
    return this.get(tenantId);
  }

  async uploadLogo(tenantId: string, file: Express.Multer.File | undefined) {
    if (!file) throw new BadRequestException('Attach an image as "file"');
    const ext = LOGO_TYPES[file.mimetype];
    if (!ext) throw new BadRequestException('Logo must be PNG, JPG or WebP');
    if (file.size > MAX_LOGO_BYTES) throw new BadRequestException('Logo must be under 2 MB');
    const key = `tenants/${tenantId}/logo-${randomBytes(4).toString('hex')}.${ext}`;
    const logoUrl = await this.storage.put(key, file.buffer, file.mimetype);
    await this.db.update(businesses).set({ logoUrl }).where(eq(businesses.tenantId, tenantId));
    return { logoUrl };
  }

  async completeOnboarding(tenantId: string) {
    await this.db.update(businesses).set({ onboardingCompletedAt: new Date() }).where(eq(businesses.tenantId, tenantId));
    return this.get(tenantId);
  }
}
