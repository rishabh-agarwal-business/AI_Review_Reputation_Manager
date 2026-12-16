import { BadGatewayException, BadRequestException, ConflictException, Injectable, Logger } from '@nestjs/common';
import { Database, InjectDb } from '@platform/core';
import type { LinkGoogleLocationInput } from '@platform/shared';
import { and, eq, ne } from 'drizzle-orm';
import { businesses, locations } from '../../db';
import { isNull, sql } from 'drizzle-orm';
import { GbpApiError, GbpClient } from './gbp.client';
import { GoogleAuthError } from './google-oauth.service';

@Injectable()
export class GoogleService {
  private readonly logger = new Logger(GoogleService.name);

  constructor(
    @InjectDb() private readonly db: Database,
    private readonly gbp: GbpClient,
  ) {}

  /** All Business Profile locations the connected Google account manages, with link status. */
  async listGoogleLocations(tenantId: string) {
    return this.wrap(async () => {
      const accounts = await this.gbp.listAccounts(tenantId);
      const linked = await this.db
        .select({ id: locations.id, googleLocationName: locations.googleLocationName })
        .from(locations)
        .where(eq(locations.tenantId, tenantId));
      const byGoogle = new Map(linked.filter((l) => l.googleLocationName).map((l) => [l.googleLocationName, l.id]));

      const result = [];
      for (const account of accounts) {
        for (const loc of await this.gbp.listLocations(tenantId, account.name)) {
          result.push({
            googleAccountName: account.name,
            googleLocationName: loc.name,
            title: loc.title,
            address: [...(loc.storefrontAddress?.addressLines ?? []), loc.storefrontAddress?.locality].filter(Boolean).join(', '),
            reviewUrl: loc.metadata?.newReviewUri ?? null,
            linkedLocationId: byGoogle.get(loc.name) ?? null,
          });
        }
      }
      return result;
    });
  }

  /** Links one of our branches to a Google location and stores its review link. */
  async link(tenantId: string, input: LinkGoogleLocationInput) {
    const [own] = await this.db
      .select({ id: locations.id })
      .from(locations)
      .where(and(eq(locations.tenantId, tenantId), eq(locations.id, input.locationId)))
      .limit(1);
    if (!own) throw new BadRequestException('Branch not found');

    const [taken] = await this.db
      .select({ id: locations.id })
      .from(locations)
      .where(and(eq(locations.googleLocationName, input.googleLocationName), ne(locations.id, input.locationId)))
      .limit(1);
    if (taken) throw new ConflictException('This Google location is already linked to another branch');

    const loc = await this.wrap(() => this.gbp.getLocation(tenantId, input.googleLocationName));
    const placeId = loc.metadata?.placeId ?? null;
    const a = loc.storefrontAddress;
    const googleAddress = a ? [...(a.addressLines ?? []), a.locality, a.postalCode].filter(Boolean).join(', ') || null : null;
    const reviewUrl =
      loc.metadata?.newReviewUri ?? (placeId ? `https://search.google.com/local/writereview?placeid=${placeId}` : null);

    const [row] = await this.db
      .update(locations)
      .set({
        googleAccountName: input.googleAccountName,
        googleLocationName: input.googleLocationName,
        googlePlaceId: placeId,
        googleReviewUrl: reviewUrl,
        // Fill the branch address from Google when the owner hasn't typed one, for the Directions button.
        ...(googleAddress ? { address: sql`coalesce(nullif(trim(${locations.address}), ''), ${googleAddress})` } : {}),
      })
      .where(and(eq(locations.tenantId, tenantId), eq(locations.id, input.locationId)))
      .returning();
    // Google only lets owners and managers of a listing link it, which proves who runs the business.
    await this.db
      .update(businesses)
      .set({ verifiedAt: new Date(), verifiedBy: 'google', verificationNote: `Linked Google listing ${input.googleLocationName}` })
      .where(and(eq(businesses.tenantId, tenantId), isNull(businesses.verifiedAt)));
    return row!;
  }

  async unlink(tenantId: string, locationId: string) {
    await this.db
      .update(locations)
      .set({ googleAccountName: null, googleLocationName: null, googlePlaceId: null })
      .where(and(eq(locations.tenantId, tenantId), eq(locations.id, locationId)));
  }

  private async wrap<T>(fn: () => Promise<T>): Promise<T> {
    try {
      return await fn();
    } catch (err) {
      if (err instanceof GoogleAuthError) {
        this.logger.warn(`Google auth failed: ${err.message}`);
        throw new BadRequestException(err.message);
      }
      if (err instanceof GbpApiError) {
        this.logger.warn(`Business Profile API ${err.status}: ${err.message}`);
        if (err.status === 403 || err.status === 429) {
          throw new BadGatewayException(
            `Google refused the request (${err.message}). Business Profile API access may still be pending approval.`,
          );
        }
        throw new BadGatewayException(err.message);
      }
      throw err;
    }
  }
}
