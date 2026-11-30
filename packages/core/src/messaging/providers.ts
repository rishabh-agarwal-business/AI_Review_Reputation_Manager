import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export interface SendResult {
  providerMessageId: string;
  simulated: boolean;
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
