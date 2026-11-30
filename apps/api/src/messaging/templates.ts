import type { ConfigService } from '@nestjs/config';
import type { TemplateRegistry } from '@platform/core';

/**
 * Message templates for this product. WhatsApp templates must be created and approved in
 * WhatsApp Manager with exactly these names/variables (see docs/whatsapp-templates.md);
 * SMS flow ids come from MSG91 (DLT-approved). Set the ids in env.
 */
export function buildTemplates(config: ConfigService): TemplateRegistry {
  const env = (k: string) => config.get<string>(k) || undefined;
  return {
    review_request: {
      whatsapp: {
        name: env('WA_TEMPLATE_REVIEW_REQUEST') ?? 'review_request',
        language: env('WA_TEMPLATE_LANGUAGE') ?? 'en',
        // Body: "Hi {{1}}, thank you for visiting {{2}}! How was your experience? It takes 10 seconds to tell us."
        body: (v) => [v.customerName || 'there', v.businessName!],
        // URL button: https://<web>/r/{{1}}
        urlButtonSuffix: (v) => v.linkPath!,
      },
      // Without MSG91 configured, SMS is simulated, so a placeholder flow id is fine.
      sms:
        env('MSG91_FLOW_REVIEW_REQUEST') || !env('MSG91_AUTH_KEY')
          ? {
            flowId: env('MSG91_FLOW_REVIEW_REQUEST') ?? 'simulated',
            // DLT text: "Hi ##name##, thanks for visiting ##business##. Rate your visit: ##link## -<Brand>"
            vars: (v) => ({ name: v.customerName || 'there', business: v.businessName!, link: v.link! }),
          }
        : undefined,
      preview: (v) =>
        `Hi ${v.customerName || 'there'}, thank you for visiting ${v.businessName}! How was your experience? ${v.link}`,
    },
    bad_review_alert: {
      whatsapp: {
        name: env('WA_TEMPLATE_BAD_REVIEW_ALERT') ?? 'bad_review_alert',
        language: 'en',
        body: (v) => [v.rating!, v.place!, v.reviewer!, v.snippet!, v.link!],
      },
      preview: (v) => `New ${v.rating}-star review for ${v.place} from ${v.reviewer}: "${v.snippet}" Reply now: ${v.link}`,
    },
    feedback_alert: {
      whatsapp: {
        name: env('WA_TEMPLATE_FEEDBACK_ALERT') ?? 'feedback_alert',
        language: 'en',
        body: (v) => [v.rating!, v.place!, v.reviewer!, v.snippet!, v.link!],
      },
      preview: (v) => `Private feedback (${v.rating}★) for ${v.place} from ${v.reviewer}: "${v.snippet}" ${v.link}`,
    },
  };
}
