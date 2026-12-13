import { z } from 'zod';
import { BUSINESS_CATEGORIES, REPLY_LANGUAGES, REPLY_TONES } from './enums';
import { phoneSchema } from './auth';

export const createBusinessSchema = z.object({
  name: z.string().trim().min(2).max(120),
  category: z.enum(BUSINESS_CATEGORIES),
  city: z.string().trim().min(2).max(80),
  ownerWhatsapp: phoneSchema,
  gstin: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/, 'Invalid GSTIN')
    .optional()
    .or(z.literal('').transform(() => undefined)),
  /** Picked from a Google Maps search during sign-up; the server looks it up again before using it. */
  googlePlaceId: z.string().trim().max(300).optional().or(z.literal('').transform(() => undefined)),
});
export type CreateBusinessInput = z.infer<typeof createBusinessSchema>;

export const updateBusinessSchema = createBusinessSchema.omit({ googlePlaceId: true }).partial().extend({
  replyTone: z.enum(REPLY_TONES).optional(),
  replyLanguage: z.enum(REPLY_LANGUAGES).optional(),
  replySignature: z.string().trim().max(80).optional(),
  logoUrl: z.string().url().optional(),
  autoReplyPositive: z.boolean().optional(),
});
export type UpdateBusinessInput = z.infer<typeof updateBusinessSchema>;

export const locationSchema = z.object({
  name: z.string().trim().min(2).max(120),
  address: z.string().trim().max(300).optional(),
  googleReviewUrl: z.string().url().optional(),
  /** Picked from a Google Maps search; the server looks it up and fills the review link and address from it. */
  googlePlaceId: z.string().trim().max(300).optional(),
});
export type LocationInput = z.infer<typeof locationSchema>;

export const staffSchema = z.object({
  name: z.string().trim().min(2).max(80),
  phone: phoneSchema.optional(),
  locationId: z.string().uuid().optional(),
});
export type StaffInput = z.infer<typeof staffSchema>;

export const linkGoogleLocationSchema = z.object({
  locationId: z.string().uuid(),
  googleLocationName: z.string().regex(/^locations\/\d+$/),
  googleAccountName: z.string().regex(/^accounts\/\d+$/),
});
export type LinkGoogleLocationInput = z.infer<typeof linkGoogleLocationSchema>;

/**
 * Google Maps links for a branch, built with the official Maps URLs API (no key needed).
 * The place id, when the branch is linked to Google, pins the exact listing; else the name and address are searched.
 */
export function mapsLinks(b: { name: string; address?: string | null; googlePlaceId?: string | null }) {
  const query = encodeURIComponent([b.name, b.address].filter(Boolean).join(', '));
  const place = b.googlePlaceId ? `&query_place_id=${encodeURIComponent(b.googlePlaceId)}` : '';
  const destPlace = b.googlePlaceId ? `&destination_place_id=${encodeURIComponent(b.googlePlaceId)}` : '';
  return {
    view: `https://www.google.com/maps/search/?api=1&query=${query}${place}`,
    directions: `https://www.google.com/maps/dir/?api=1&destination=${query}${destPlace}`,
  };
}
