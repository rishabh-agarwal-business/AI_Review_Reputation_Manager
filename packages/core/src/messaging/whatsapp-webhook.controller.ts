import { Controller, ForbiddenException, Get, HttpCode, Logger, Post, Query, Req } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SkipThrottle } from '@nestjs/throttler';
import type { RawBodyRequest } from '@nestjs/common';
import type { Request } from 'express';
import { Public } from '../common/decorators';
import { CryptoService } from '../crypto/crypto.service';
import { MessageStatus, MessagingService } from './messaging.service';

interface MetaWebhook {
  entry?: { changes?: { value?: { statuses?: { id: string; status: string; errors?: { title?: string; message?: string }[] }[] } }[] }[];
}

/** Delivery receipts from Meta. Configure the callback URL as {API_URL}/api/webhooks/whatsapp. */
@Public()
@SkipThrottle()
@Controller('webhooks/whatsapp')
export class WhatsAppWebhookController {
  private readonly logger = new Logger('WhatsAppWebhook');

  constructor(
    private readonly config: ConfigService,
    private readonly crypto: CryptoService,
    private readonly messaging: MessagingService,
  ) {}

  @Get()
  verify(@Query('hub.mode') mode: string, @Query('hub.verify_token') token: string, @Query('hub.challenge') challenge: string) {
    const expected = this.config.get<string>('WHATSAPP_VERIFY_TOKEN');
    if (mode === 'subscribe' && expected && token === expected) return challenge;
    throw new ForbiddenException();
  }

  @Post()
  @HttpCode(200)
  async receive(@Req() req: RawBodyRequest<Request>) {
    const secret = this.config.get<string>('WHATSAPP_APP_SECRET');
    const signature = String(req.headers['x-hub-signature-256'] ?? '').replace(/^sha256=/, '');
    if (!secret || !req.rawBody || !this.crypto.verifyHmacSha256(req.rawBody, secret, signature)) {
      throw new ForbiddenException('Invalid signature');
    }

    const body = req.body as MetaWebhook;
    for (const entry of body.entry ?? []) {
      for (const change of entry.changes ?? []) {
        for (const s of change.value?.statuses ?? []) {
          if (!['sent', 'delivered', 'read', 'failed'].includes(s.status)) continue;
          const error = s.errors?.map((e) => e.message ?? e.title).join('; ');
          const msg = await this.messaging.applyProviderStatus(s.id, s.status as MessageStatus, error);
          if (msg && s.status === 'failed' && msg.route === 'whatsapp_then_sms' && msg.channel === 'whatsapp') {
            this.logger.warn(`WhatsApp undeliverable for ${msg.id}; sending SMS instead`);
            await this.messaging.enqueueFallback(msg.id);
          }
        }
      }
    }
    return { ok: true };
  }
}
