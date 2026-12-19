import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export interface SendResult {
  providerMessageId: string;
  simulated: boolean;
}

/** A business's own WhatsApp number. */
export interface WhatsAppCredentials {
  phoneNumberId: string;
  accessToken: string;
}

/** Thrown for errors that won't succeed on retry (bad number, template rejected, not on WhatsApp). */
export class PermanentSendError extends Error {}

@Injectable()
export class WhatsAppClient {
  private readonly logger = new Logger('WhatsApp');
  constructor(private readonly config: ConfigService) {}

  get configured() {
    return !!(this.config.get('WHATSAPP_PHONE_NUMBER_ID') && this.config.get('WHATSAPP_ACCESS_TOKEN'));
  }

  async sendTemplate(
    to: string,
    t: { name: string; language: string; body: string[]; urlButtonSuffix?: string },
    preview: string,
  ): Promise<SendResult> {
    if (!this.configured) {
      this.logger.log(`[simulated] to ${to} (${t.name}): ${preview}`);
      return { providerMessageId: `sim-${Date.now()}`, simulated: true };
    }
    const components: unknown[] = [];
    if (t.body.length) components.push({ type: 'body', parameters: t.body.map((text) => ({ type: 'text', text })) });
    if (t.urlButtonSuffix) {
      components.push({ type: 'button', sub_type: 'url', index: '0', parameters: [{ type: 'text', text: t.urlButtonSuffix }] });
    }
    const res = await fetch(
      `https://graph.facebook.com/${this.config.get('WHATSAPP_API_VERSION')}/${this.config.get('WHATSAPP_PHONE_NUMBER_ID')}/messages`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${this.config.get('WHATSAPP_ACCESS_TOKEN')}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          to,
          type: 'template',
          template: { name: t.name, language: { code: t.language }, components },
        }),
      },
    );
    const body = (await res.json().catch(() => ({}))) as {
      messages?: { id: string }[];
      error?: { message?: string; code?: number };
    };
    if (!res.ok || !body.messages?.[0]) {
      const msg = `WhatsApp ${res.status}: ${body.error?.message ?? 'unknown error'} (code ${body.error?.code ?? '-'})`;
      // 429 / 5xx are transient; other 4xx (invalid number, template issues) are permanent.
      if (res.status === 429 || res.status >= 500) throw new Error(msg);
      throw new PermanentSendError(msg);
    }
    return { providerMessageId: body.messages[0].id, simulated: false };
  }

  /**
   * Free-form text from a business's own number. Allowed only within 24 hours of the customer's last
   * message; outside that window Meta rejects it and a template must be used.
   */
  async sendText(creds: WhatsAppCredentials | null, to: string, text: string): Promise<SendResult> {
    return this.sendSession(creds, to, { type: 'text', text: { body: text, preview_url: true } }, text);
  }

  /** Up to 3 quick-reply buttons under a message (titles max 20 characters). */
  async sendButtons(
    creds: WhatsAppCredentials | null,
    to: string,
    text: string,
    buttons: { id: string; title: string }[],
  ): Promise<SendResult> {
    return this.sendSession(
      creds,
      to,
      {
        type: 'interactive',
        interactive: {
          type: 'button',
          body: { text },
          action: { buttons: buttons.slice(0, 3).map((b) => ({ type: 'reply', reply: { id: b.id, title: b.title.slice(0, 20) } })) },
        },
      },
      `${text} [${buttons.map((b) => b.title).join(' | ')}]`,
    );
  }

  /** Checks a business's credentials work and returns the number as customers see it. */
  async verifyNumber(creds: WhatsAppCredentials): Promise<{ displayPhone: string; verifiedName: string | null }> {
    const res = await fetch(
      `https://graph.facebook.com/${this.config.get('WHATSAPP_API_VERSION')}/${creds.phoneNumberId}?fields=display_phone_number,verified_name`,
      { headers: { Authorization: `Bearer ${creds.accessToken}` } },
    );
    const body = (await res.json().catch(() => ({}))) as { display_phone_number?: string; verified_name?: string; error?: { message?: string } };
    if (!res.ok || !body.display_phone_number) {
      throw new PermanentSendError(`Meta didn’t accept these details: ${body.error?.message ?? `HTTP ${res.status}`}`);
    }
    return { displayPhone: body.display_phone_number, verifiedName: body.verified_name ?? null };
  }

  /** Downloads an image or document a customer sent. Media URLs from Meta expire after a few minutes. */
  async downloadMedia(creds: WhatsAppCredentials, mediaId: string): Promise<{ data: Buffer; mime: string }> {
    const version = this.config.get('WHATSAPP_API_VERSION');
    const auth = { Authorization: `Bearer ${creds.accessToken}` };
    const meta = await fetch(`https://graph.facebook.com/${version}/${mediaId}`, { headers: auth });
    const info = (await meta.json().catch(() => ({}))) as { url?: string; mime_type?: string; error?: { message?: string } };
    if (!meta.ok || !info.url) throw new Error(`WhatsApp media ${meta.status}: ${info.error?.message ?? 'no url'}`);
    const file = await fetch(info.url, { headers: auth });
    if (!file.ok) throw new Error(`WhatsApp media download ${file.status}`);
    return { data: Buffer.from(await file.arrayBuffer()), mime: info.mime_type ?? file.headers.get('content-type') ?? 'application/octet-stream' };
  }

  private async sendSession(creds: WhatsAppCredentials | null, to: string, payload: Record<string, unknown>, preview: string): Promise<SendResult> {
    if (!creds) {
      this.logger.log(`[simulated] session to ${to}: ${preview}`);
      return { providerMessageId: `sim-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, simulated: true };
    }
    const res = await fetch(`https://graph.facebook.com/${this.config.get('WHATSAPP_API_VERSION')}/${creds.phoneNumberId}/messages`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${creds.accessToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ messaging_product: 'whatsapp', recipient_type: 'individual', to, ...payload }),
    });
    const body = (await res.json().catch(() => ({}))) as { messages?: { id: string }[]; error?: { message?: string; code?: number } };
    if (!res.ok || !body.messages?.[0]) {
      const msg = `WhatsApp ${res.status}: ${body.error?.message ?? 'unknown error'} (code ${body.error?.code ?? '-'})`;
      if (res.status === 429 || res.status >= 500) throw new Error(msg);
      throw new PermanentSendError(msg);
    }
    return { providerMessageId: body.messages[0].id, simulated: false };
  }
}

@Injectable()
export class SmsClient {
  private readonly logger = new Logger('SMS');
  constructor(private readonly config: ConfigService) {}

  get configured() {
    return !!this.config.get('MSG91_AUTH_KEY');
  }

  async sendFlow(to: string, flowId: string, vars: Record<string, string>, preview: string): Promise<SendResult> {
    if (!this.configured) {
      this.logger.log(`[simulated] to ${to}: ${preview}`);
      return { providerMessageId: `sim-${Date.now()}`, simulated: true };
    }
    const res = await fetch('https://control.msg91.com/api/v5/flow', {
      method: 'POST',
      headers: { authkey: this.config.getOrThrow('MSG91_AUTH_KEY'), 'Content-Type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ template_id: flowId, short_url: '0', recipients: [{ mobiles: to, ...vars }] }),
    });
    const body = (await res.json().catch(() => ({}))) as { type?: string; message?: string };
    if (!res.ok || body.type !== 'success') {
      const msg = `MSG91 ${res.status}: ${body.message ?? 'unknown error'}`;
      if (res.status === 429 || res.status >= 500) throw new Error(msg);
      throw new PermanentSendError(msg);
    }
    return { providerMessageId: body.message ?? `msg91-${Date.now()}`, simulated: false };
  }
}
