import { Controller, ForbiddenException, Get, HttpCode, Logger, Post, Query, Req } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SkipThrottle } from '@nestjs/throttler';
import type { RawBodyRequest } from '@nestjs/common';
import type { Request } from 'express';
import { Public } from '../common/decorators';
import { CryptoService } from '../crypto/crypto.service';
import { InboundMessage, InboxService } from './inbox.service';
import { MessageStatus, MessagingService } from './messaging.service';

interface MetaInbound {
  from: string;
  id: string;
  type: string;
  text?: { body?: string };
  image?: { id: string; mime_type?: string; caption?: string };
  document?: { id: string; mime_type?: string; caption?: string; filename?: string };
  audio?: { id: string; mime_type?: string };
  location?: { latitude: number; longitude: number; name?: string; address?: string };
  interactive?: { button_reply?: { id: string; title: string }; list_reply?: { id: string; title: string } };
  button?: { text?: string; payload?: string };
}

interface MetaWebhook {
  entry?: {
    changes?: {
      value?: {
        metadata?: { phone_number_id?: string };
        contacts?: { wa_id: string; profile?: { name?: string } }[];
        messages?: MetaInbound[];
        statuses?: { id: string; status: string; errors?: { title?: string; message?: string }[] }[];
      };
    }[];
  }[];
}

/** Flattens Meta's message shapes into what the inbox stores. */
export function parseInbound(m: MetaInbound): InboundMessage {
  const media = m.image ?? m.document ?? m.audio;
  let text: string | null = m.text?.body ?? m.image?.caption ?? m.document?.caption ?? null;
  if (m.interactive) text = m.interactive.button_reply?.title ?? m.interactive.list_reply?.title ?? null;
  if (m.button) text = m.button.text ?? m.button.payload ?? null;
  if (m.location) text = [m.location.name, m.location.address, `${m.location.latitude},${m.location.longitude}`].filter(Boolean).join(', ');
  const known = ['text', 'image', 'document', 'audio', 'location', 'interactive', 'button'];
  return {
    type: m.type === 'button' ? 'interactive' : known.includes(m.type) ? m.type : 'unsupported',
    text,
    mediaId: media?.id ?? null,
    mediaMime: media?.mime_type ?? null,
    providerMessageId: m.id,
  };
}

/** Delivery receipts and inbound customer messages from Meta. Configure the callback URL as {API_URL}/api/webhooks/whatsapp. */
@Public()
@SkipThrottle()
@Controller('webhooks/whatsapp')
export class WhatsAppWebhookController {
  private readonly logger = new Logger('WhatsAppWebhook');

  constructor(
    private readonly config: ConfigService,
    private readonly crypto: CryptoService,
    private readonly messaging: MessagingService,
    private readonly inbox: InboxService,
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
        const value = change.value;
        const phoneNumberId = value?.metadata?.phone_number_id;
        for (const m of value?.messages ?? []) {
          if (!phoneNumberId) continue;
          const name = value?.contacts?.find((c) => c.wa_id === m.from)?.profile?.name ?? null;
          try {
            await this.inbox.receiveFromWebhook(phoneNumberId, m.from, name, parseInbound(m));
          } catch (err) {
            // Never fail the whole batch: Meta would redeliver everything, including messages already stored.
            this.logger.error(`Inbound message ${m.id} not stored: ${(err as Error).message}`);
          }
        }
        for (const s of value?.statuses ?? []) {
          if (!['sent', 'delivered', 'read', 'failed'].includes(s.status)) continue;
          const error = s.errors?.map((e) => e.message ?? e.title).join('; ');
          if (await this.inbox.applyStatus(s.id, s.status as 'sent', error)) continue;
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
