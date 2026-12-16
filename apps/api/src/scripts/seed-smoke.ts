/**
 * Builds (or rebuilds) the smoke-test business with six months of realistic data, and prints its login.
 * Safe on production: it only touches the smoke@ratingbadhao.in account and its test business, which is
 * left out of every admin metric. Same as Admin → Settings → "Rebuild smoke-test account".
 *
 *   node dist/scripts/seed-smoke.js [--whatsapp +9198XXXXXXXX]
 */
import './load-env';
import { NestFactory } from '@nestjs/core';

async function main() {
  process.env.WORKERS_ENABLED = 'false';
  const i = process.argv.indexOf('--whatsapp');
  const ownerWhatsapp = i > -1 ? process.argv[i + 1] : undefined;
  const { AppModule } = await import('../app.module');
  const { SmokeSeedService } = await import('../modules/admin/smoke-seed.service');
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error', 'warn', 'log'] });
  try {
    const result = await app.get(SmokeSeedService).run(null, { ownerWhatsapp });
    console.log('\nSmoke-test account ready');
    console.log(`  Email:    ${result.email}`);
    console.log(`  Password: ${result.password}`);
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
