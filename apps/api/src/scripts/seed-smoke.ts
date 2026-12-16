/**
 * Builds (or rebuilds) the smoke-test business with six months of realistic data, and prints its login.
 * Safe on production: it only touches the smoke@ratingbadhao.in account and its test business, which is
 * left out of every admin metric. Same as Admin → Settings → "Rebuild smoke-test account".
 *
 *   node dist/scripts/seed-smoke.js [--whatsapp +9198XXXXXXXX] [--owner you@example.com]
 * --owner (repeatable) also makes an existing account an owner of the test business, to test with your own login.
 */
import './load-env';
import { NestFactory } from '@nestjs/core';

async function main() {
  process.env.WORKERS_ENABLED = 'false';
  const i = process.argv.indexOf('--whatsapp');
  const ownerWhatsapp = i > -1 ? process.argv[i + 1] : undefined;
  const alsoOwners = process.argv.flatMap((a, k) => (a === '--owner' && process.argv[k + 1] ? [process.argv[k + 1]!] : []));
  const { AppModule } = await import('../app.module');
  const { SmokeSeedService } = await import('../modules/admin/smoke-seed.service');
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error', 'warn', 'log'] });
  try {
    const result = await app.get(SmokeSeedService).run(null, { ownerWhatsapp, alsoOwners });
    console.log('\nSmoke-test account ready');
    console.log(`  Email:    ${result.email}`);
    console.log(`  Password: ${result.password}`);
    if (alsoOwners.length) console.log(`  Also owners (their own passwords): ${alsoOwners.join(', ')}`);
    console.log(`  Data:     ${JSON.stringify(result.counts)}`);
    console.log(`  Review page: ${result.reviewPage}   Staff link: ${result.staffLink}\n`);
  } finally {
    await app.close();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
