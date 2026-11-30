import { Injectable } from '@nestjs/common';
import { GoogleOAuthService } from './google-oauth.service';

export interface GbpAccount {
  name: string; // accounts/123
  accountName: string;
  type: string;
}

export interface GbpLocation {
  name: string; // locations/456
  title: string;
  storefrontAddress?: { addressLines?: string[]; locality?: string; postalCode?: string };
  metadata?: { placeId?: string; newReviewUri?: string; mapsUri?: string };
}

export interface GbpReview {
  name: string;
  reviewId: string;
  reviewer?: { displayName?: string; profilePhotoUrl?: string; isAnonymous?: boolean };
  starRating: 'ONE' | 'TWO' | 'THREE' | 'FOUR' | 'FIVE' | 'STAR_RATING_UNSPECIFIED';
  comment?: string;
  createTime: string;
  updateTime: string;
  reviewReply?: { comment: string; updateTime: string };
}

export interface GbpReviewPage {
  reviews?: GbpReview[];
  averageRating?: number;
  totalReviewCount?: number;
  nextPageToken?: string;
}

export const STAR_VALUES: Record<GbpReview['starRating'], number> = {
  ONE: 1,
  TWO: 2,
  THREE: 3,
  FOUR: 4,
  FIVE: 5,
  STAR_RATING_UNSPECIFIED: 0,
};

export class GbpApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

/** Thin client for the Google Business Profile APIs used by this product. */
@Injectable()
export class GbpClient {
  constructor(private readonly oauth: GoogleOAuthService) {}

  async listAccounts(tenantId: string): Promise<GbpAccount[]> {
    const out: GbpAccount[] = [];
    let pageToken: string | undefined;
    do {
      const qs = new URLSearchParams({ pageSize: '20', ...(pageToken ? { pageToken } : {}) });
      const res = await this.get<{ accounts?: GbpAccount[]; nextPageToken?: string }>(
        tenantId,
        `https://mybusinessaccountmanagement.googleapis.com/v1/accounts?${qs}`,
      );
      out.push(...(res.accounts ?? []));
      pageToken = res.nextPageToken;
    } while (pageToken);
    return out;
  }

  async listLocations(tenantId: string, accountName: string): Promise<GbpLocation[]> {
    const out: GbpLocation[] = [];
    let pageToken: string | undefined;
    do {
      const qs = new URLSearchParams({
        readMask: 'name,title,storefrontAddress,metadata',
        pageSize: '100',
        ...(pageToken ? { pageToken } : {}),
      });
      const res = await this.get<{ locations?: GbpLocation[]; nextPageToken?: string }>(
        tenantId,
        `https://mybusinessbusinessinformation.googleapis.com/v1/${accountName}/locations?${qs}`,
      );
      out.push(...(res.locations ?? []));
      pageToken = res.nextPageToken;
    } while (pageToken);
    return out;
  }

  getLocation(tenantId: string, locationName: string): Promise<GbpLocation> {
    return this.get(
      tenantId,
      `https://mybusinessbusinessinformation.googleapis.com/v1/${locationName}?readMask=name,title,storefrontAddress,metadata`,
    );
  }

  /** Reviews for one location, newest first. Uses the v4 API (reviews were not migrated to v1). */
  listReviews(tenantId: string, accountName: string, locationName: string, pageToken?: string) {
    const qs = new URLSearchParams({ pageSize: '50', orderBy: 'updateTime desc', ...(pageToken ? { pageToken } : {}) });
    return this.get<GbpReviewPage>(tenantId, `https://mybusiness.googleapis.com/v4/${accountName}/${locationName}/reviews?${qs}`);
  }

  replyToReview(tenantId: string, reviewName: string, comment: string) {
    return this.request<{ comment: string; updateTime: string }>(tenantId, `https://mybusiness.googleapis.com/v4/${reviewName}/reply`, {
      method: 'PUT',
      body: JSON.stringify({ comment }),
    });
  }

  protected async request<T>(tenantId: string, url: string, init: RequestInit = {}): Promise<T> {
    const token = await this.oauth.accessToken(tenantId);
    const res = await fetch(url, {
      ...init,
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...(init.headers ?? {}) },
    });
    if (!res.ok) {
      const body = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
      throw new GbpApiError(body.error?.message ?? `Google API error ${res.status}`, res.status);
    }
    return (res.status === 204 ? undefined : await res.json()) as T;
  }

  protected get<T>(tenantId: string, url: string) {
    return this.request<T>(tenantId, url);
  }
}
