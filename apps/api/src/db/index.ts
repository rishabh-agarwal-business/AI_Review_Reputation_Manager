import { coreSchema } from '@platform/core';
import { productSchema } from './schema';

export * from './schema';
export const dbSchema = { ...coreSchema, ...productSchema };
