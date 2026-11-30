import { z } from 'zod';
import { normalizePhone } from './phone';

export const customerPhoneSchema = z
  .string()
  .trim()
  .min(1, 'Enter the customer’s phone number')
  .transform((v, ctx) => {
    const n = normalizePhone(v);
    if (!n) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Enter a valid 10-digit mobile number' });
      return z.NEVER;
    }
    return n;
  });

export const REQUEST_CHANNELS = ['whatsapp', 'sms', 'whatsapp_then_sms'] as const;
export type RequestChannel = (typeof REQUEST_CHANNELS)[number];

export const createReviewRequestSchema = z.object({
  locationId: z.string().uuid(),
  customerName: z.string().trim().max(80).optional(),
  phone: customerPhoneSchema,
  channel: z.enum(REQUEST_CHANNELS).default('whatsapp_then_sms'),
  /** Send later, e.g. 120 = two hours after the visit. */
  delayMinutes: z.coerce.number().int().min(0).max(7 * 24 * 60).default(0),
  /** Send even if this number got a request in the last 30 days. */
  force: z.boolean().optional(),
});
export type CreateReviewRequestInput = z.infer<typeof createReviewRequestSchema>;

export const staffRequestSchema = createReviewRequestSchema.pick({ customerName: true, phone: true, force: true }).extend({
  locationId: z.string().uuid().optional(),
});
export type StaffRequestInput = z.infer<typeof staffRequestSchema>;

export const funnelRateSchema = z.object({ rating: z.number().int().min(1).max(5) });

export const feedbackSchema = z.object({
  message: z.string().trim().min(2, 'Tell us a little about what went wrong').max(2000),
  customerName: z.string().trim().max(80).optional(),
  customerPhone: z
    .string()
    .trim()
    .max(20)
    .optional()
    .transform((v) => (v ? (normalizePhone(v) ?? undefined) : undefined)),
});
export type FeedbackInput = z.infer<typeof feedbackSchema>;

export const REQUEST_STATUSES = ['scheduled', 'sent', 'delivered', 'opened', 'rated', 'reviewed', 'feedback', 'failed'] as const;
export type RequestStatus = (typeof REQUEST_STATUSES)[number];
