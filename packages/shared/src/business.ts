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
});
export type CreateBusinessInput = z.infer<typeof createBusinessSchema>;

export const updateBusinessSchema = createBusinessSchema.partial().extend({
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
