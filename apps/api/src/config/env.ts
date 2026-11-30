import { coreEnvSchema } from '@platform/core';
import { z } from 'zod';

/** Core platform env + this product's integrations. */
export const envSchema = coreEnvSchema.extend({
  APP_NAME: z.string().default('Review Manager'),
  GOOGLE_CLIENT_ID: z.string().optional(),
  GOOGLE_CLIENT_SECRET: z.string().optional(),
});

export type Env = z.infer<typeof envSchema>;
