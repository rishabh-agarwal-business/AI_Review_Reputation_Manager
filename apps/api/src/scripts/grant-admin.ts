/**
 * Usage: npm run admin:grant -w @rrm/api -- someone@example.com
 * In production (ECS one-off task): node dist/scripts/grant-admin.js someone@example.com
 */
import './load-env';
import { databaseUrl } from '@platform/core';
import { Pool } from 'pg';

async function main() {
  const email = process.argv[2]?.toLowerCase();
  if (!email) throw new Error('Pass the user’s email');
  const pool = new Pool({ connectionString: databaseUrl(process.env), ssl: process.env.DATABASE_SSL === 'true' ? { rejectUnauthorized: false } : undefined });
  const res = await pool.query('update users set is_platform_admin = true where email = $1 returning id', [email]);
  await pool.end();
  if (!res.rowCount) throw new Error(`No user with email ${email}. They must sign up first.`);
  console.log(`${email} is now a platform admin. They need to sign out and in again.`);
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
