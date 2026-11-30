import { databaseUrl } from '@platform/core';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { join } from 'node:path';
import { Pool } from 'pg';

/** Advisory-lock key so two containers starting together never migrate at the same time. */
const LOCK_KEY = 728_301;

/** Runs pending SQL migrations from ./drizzle. Used locally and on API container start (RUN_MIGRATIONS=true). */
export async function runMigrations() {
  const pool = new Pool({
    connectionString: databaseUrl(process.env),
    ssl: process.env.DATABASE_SSL === 'true' ? { rejectUnauthorized: false } : undefined,
  });
  const client = await pool.connect();
  try {
    await client.query('select pg_advisory_lock($1)', [LOCK_KEY]);
    await migrate(drizzle(client), { migrationsFolder: join(__dirname, '..', '..', 'drizzle') });
    console.log('Migrations applied');
  } finally {
    await client.query('select pg_advisory_unlock($1)', [LOCK_KEY]).catch(() => undefined);
    client.release();
    await pool.end();
  }
}

if (require.main === module) {
  runMigrations().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
