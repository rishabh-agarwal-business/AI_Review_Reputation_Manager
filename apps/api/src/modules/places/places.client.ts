import { BadGatewayException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

/** A business as Google Maps knows it, trimmed to what we use to check it is real. */
export interface PlaceMatch {
  placeId: string;
  name: string;
  address: string;
  status: 'OPERATIONAL' | 'CLOSED_TEMPORARILY' | 'CLOSED_PERMANENTLY' | null;
  rating: number | null;
  reviewCount: number;
  mapsUrl: string | null;
  website: string | null;
  /** The link that opens Google's "write a review" box for this place. */
  reviewUrl: string;
}

interface RawPlace {
  id: string;
  displayName?: { text?: string };
  formattedAddress?: string;
  businessStatus?: PlaceMatch['status'];
  rating?: number;
  userRatingCount?: number;
  googleMapsUri?: string;
  websiteUri?: string;
}

const FIELDS = ['id', 'displayName', 'formattedAddress', 'businessStatus', 'rating', 'userRatingCount', 'googleMapsUri', 'websiteUri'];

/**
 * Google Places API (New), used to look a business up on Google Maps by name and city. Unlike the
 * Business Profile API it needs no approval, only an API key with the Places API (New) enabled.
 */
@Injectable()
export class PlacesClient {
  private readonly logger = new Logger(PlacesClient.name);
  constructor(private readonly config: ConfigService) {}

  get configured() {
    return !!this.key;
  }

  private get key() {
    return this.config.get<string>('GOOGLE_PLACES_API_KEY') || '';
  }

  async search(query: string): Promise<PlaceMatch[]> {
    if (!this.configured) return [];
    const data = await this.call<{ places?: RawPlace[] }>('https://places.googleapis.com/v1/places:searchText', {
      method: 'POST',
      fieldMask: FIELDS.map((f) => `places.${f}`).join(','),
      body: { textQuery: query, regionCode: 'IN', languageCode: 'en', pageSize: 5 },
    });
    return (data.places ?? []).map(toMatch);
  }

  async get(placeId: string): Promise<PlaceMatch | null> {
    if (!this.configured || !/^[A-Za-z0-9_-]{10,300}$/.test(placeId)) return null;
    try {
      return toMatch(await this.call<RawPlace>(`https://places.googleapis.com/v1/places/${placeId}`, { method: 'GET', fieldMask: FIELDS.join(',') }));
    } catch {
      return null;
    }
  }

  /** Where a place is and what Google calls it, to find look-alikes around it. */
  async locate(placeId: string): Promise<{ lat: number; lng: number; type: string | null; types: string[] } | null> {
    if (!this.configured || !/^[A-Za-z0-9_-]{10,300}$/.test(placeId)) return null;
    const p = await this.call<{ location?: { latitude: number; longitude: number }; primaryType?: string; types?: string[] }>(
      `https://places.googleapis.com/v1/places/${placeId}`,
      { method: 'GET', fieldMask: 'location,primaryType,types' },
    );
    if (!p.location) return null;
    return { lat: p.location.latitude, lng: p.location.longitude, type: p.primaryType ?? null, types: p.types ?? [] };
  }

  /** The most popular businesses of one type within a radius (Nearby Search, up to 20). */
  async nearby(center: { lat: number; lng: number }, type: string, radiusM: number) {
    const data = await this.call<{ places?: (RawPlace & { location?: { latitude: number; longitude: number } })[] }>(
      'https://places.googleapis.com/v1/places:searchNearby',
      {
        method: 'POST',
        fieldMask: ['id', 'displayName', 'rating', 'userRatingCount', 'googleMapsUri', 'businessStatus', 'location'].map((f) => `places.${f}`).join(','),
        body: {
          includedTypes: [type],
          maxResultCount: 20,
          rankPreference: 'POPULARITY',
          languageCode: 'en',
          locationRestriction: { circle: { center: { latitude: center.lat, longitude: center.lng }, radius: radiusM } },
        },
      },
    );
    return (data.places ?? [])
      .filter((p) => p.businessStatus !== 'CLOSED_PERMANENTLY')
      .map((p) => ({
        placeId: p.id,
        name: p.displayName?.text ?? '',
        rating: p.rating ?? null,
        reviewCount: p.userRatingCount ?? 0,
        mapsUrl: p.googleMapsUri ?? null,
        lat: p.location?.latitude ?? center.lat,
        lng: p.location?.longitude ?? center.lng,
      }));
  }

  private async call<T>(url: string, opts: { method: 'GET' | 'POST'; fieldMask: string; body?: unknown }): Promise<T> {
    const res = await fetch(url, {
      method: opts.method,
      headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': this.key, 'X-Goog-FieldMask': opts.fieldMask },
      body: opts.body ? JSON.stringify(opts.body) : undefined,
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) {
      const body = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
      this.logger.warn(`Places API ${res.status}: ${body.error?.message ?? 'no message'}`);
      // Pass Google's own reason on (e.g. "API key not valid", "Places API (New) has not been used in project…").
      throw new BadGatewayException(`Google Maps search failed: ${body.error?.message ?? `Google answered ${res.status}`}`);
    }
    return (await res.json()) as T;
  }
}

function toMatch(p: RawPlace): PlaceMatch {
  return {
    placeId: p.id,
    name: p.displayName?.text ?? '',
    address: p.formattedAddress ?? '',
    status: p.businessStatus ?? null,
    rating: p.rating ?? null,
    reviewCount: p.userRatingCount ?? 0,
    mapsUrl: p.googleMapsUri ?? null,
    website: p.websiteUri ?? null,
    reviewUrl: `https://search.google.com/local/writereview?placeid=${encodeURIComponent(p.id)}`,
  };
}
