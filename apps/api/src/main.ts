import { ConsoleLogger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { StorageService } from '@platform/core';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { AppModule } from './app.module';

async function bootstrap() {
  const json = process.env.NODE_ENV === 'production';
  // In development, apply new migrations on every start so a pulled schema change never breaks local pages.
  if (process.env.NODE_ENV !== 'production' && process.env.RUN_MIGRATIONS !== 'false') {
    const { runMigrations } = await import('./db/migrate');
    await runMigrations();
  }
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    // rawBody is needed to verify webhook signatures (Razorpay, Meta).
    rawBody: true,
    logger: new ConsoleLogger({ json, colors: !json }),
  });
  const config = app.get(ConfigService);

  // Proxies in front of the API: 1 = AWS ALB only, 2 = Cloudflare (proxied) + ALB. Wrong values break per-IP rate limits.
  app.set('trust proxy', Number(process.env.TRUST_PROXY_HOPS ?? 1));
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  app.use(cookieParser());
  app.setGlobalPrefix('api');
  app.enableCors({ origin: config.get<string>('WEB_URL'), credentials: true });
  app.enableShutdownHooks();

  if (config.get('STORAGE_DRIVER') !== 's3') {
    app.useStaticAssets(app.get(StorageService).localDir, { prefix: '/api/uploads' });
  }

  await app.listen(config.get<number>('PORT') ?? 4000);
}

void bootstrap();
