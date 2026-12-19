import { coreEnvSchema } from '@platform/core';
import { z } from 'zod';

/** Core platform env + this product's integrations. */
export const envSchema = coreEnvSchema.extend({
  APP_NAME: z.string().default('Rating Badhao'),
  GOOGLE_CLIENT_ID: z.string().optional(),
  GOOGLE_CLIENT_SECRET: z.string().optional(),
  WA_TEMPLATE_REVIEW_REQUEST: z.string().default('review_request'),
  WA_TEMPLATE_LANGUAGE: z.string().default('en'),
  MSG91_FLOW_REVIEW_REQUEST: z.string().optional(),
  WA_TEMPLATE_BAD_REVIEW_ALERT: z.string().default('bad_review_alert'),
  WA_TEMPLATE_FEEDBACK_ALERT: z.string().default('feedback_alert'),
  WA_TEMPLATE_MONTHLY_REPORT: z.string().default('monthly_report'),
  WA_TEMPLATE_PASSWORD_RESET: z.string().default('password_reset'),
  WA_TEMPLATE_ORDER_ALERT: z.string().default('order_alert'),
  WA_TEMPLATE_CHAT_HANDOVER: z.string().default('chat_handover'),
  WA_TEMPLATE_PAYMENT_REMINDER: z.string().default('payment_reminder'),
  WA_TEMPLATE_PAYMENT_REMINDER_LANGUAGE: z.string().default('en'),
  /** Minutes between Google review syncs. */
  REVIEW_SYNC_MINUTES: z.coerce.number().int().min(2).default(10),
});

export type Env = z.infer<typeof envSchema>;
