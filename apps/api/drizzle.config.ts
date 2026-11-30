import { defineConfig } from 'drizzle-kit';

export default defineConfig({
  dialect: 'postgresql',
  // Core tables come from the compiled @platform/core package; product tables from this app.
  schema: ['../../packages/core/dist/database/core-schema.js', './src/db/schema.ts'],
  out: './drizzle',
  casing: 'snake_case',
  dbCredentials: { url: process.env.DATABASE_URL ?? 'postgres://postgres:postgres@localhost:5432/rrm' },
});
