/**
 * Sets a person's password from the command line, and signs them out everywhere.
 * For when the reset link can't reach them (local development, or no WhatsApp on file).
 *   npm run user:set-password -w @rrm/api -- someone@example.com 'new password'
 * In production: docker exec <api container> node dist/scripts/set-password.js someone@example.com 'new password'
 */
import './load-env';
import { databaseUrl } from '@platform/core';
import * as argon2 from 'argon2';
import { Pool } from 'pg';

async function main() {
  const email = process.argv[2]?.toLowerCase();
  const password = process.argv[3];
  if (!email || !password) throw new Error('Usage: set-password <email> <new password>');
  if (password.length < 8) throw new Error('Use at least 8 characters');
  const pool = new Pool({ connectionString: databaseUrl(process.env), ssl: process.env.DATABASE_SSL === 'true' ? { rejectUnauthorized: false } : undefined });
  const hash = await argon2.hash(password, { type: argon2.argon2id });
  const res = await pool.query('update users set password_hash = $1 where email = $2 returning id', [hash, email]);
  if (res.rowCount) {
    await pool.query(`update sessions set revoked_at = now(), revoked_reason = 'all' where user_id = $1 and revoked_at is null`, [res.rows[0].id]);
  }
  await pool.end();
  if (!res.rowCount) throw new Error(`No account with ${email} in this database. Sign up with it first.`);
  console.log(`Password changed for ${email}. Sign in with the new password.`);
}

main().catch((e) => {
  console.error((e as Error).message);
  process.exit(1);
});
