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
    password_reset: {
      whatsapp: {
        name: env('WA_TEMPLATE_PASSWORD_RESET') ?? 'password_reset',
        language: 'en',
        body: (v) => [v.name!, v.link!],
      },
      preview: (v) => `Hi ${v.name}, tap this link to set a new Rating Badhao password: ${v.link} It works for 30 minutes.`,
    },
    monthly_report: {
      whatsapp: {
        name: env('WA_TEMPLATE_MONTHLY_REPORT') ?? 'monthly_report',
        language: 'en',
        body: (v) => [v.business!, v.month!, v.reviews!, v.rating!, v.headline!, v.link!],
      },
      preview: (v) => `${v.business}: your ${v.month} review report. ${v.reviews} new reviews, ${v.rating}★ average. ${v.headline} ${v.link}`,
    },
    feedback_alert: {
      whatsapp: {
        name: env('WA_TEMPLATE_FEEDBACK_ALERT') ?? 'feedback_alert',
        language: 'en',
        body: (v) => [v.rating!, v.place!, v.reviewer!, v.snippet!, v.link!],
      },
      preview: (v) => `Private feedback (${v.rating}★) for ${v.place} from ${v.reviewer}: "${v.snippet}" ${v.link}`,
    },
    order_alert: {
      whatsapp: {
        name: env('WA_TEMPLATE_ORDER_ALERT') ?? 'order_alert',
        language: 'en',
        // "🛒 New {{1}} #{{2}} on WhatsApp from {{3}}: {{4}}. See it: {{5}}"
        body: (v) => [v.kind!, v.number!, v.customer!, v.summary!, v.link!],
      },
      preview: (v) => `🛒 New ${v.kind} #${v.number} on WhatsApp from ${v.customer}: ${v.summary}. See it: ${v.link}`,
    },
    chat_handover: {
      whatsapp: {
        name: env('WA_TEMPLATE_CHAT_HANDOVER') ?? 'chat_handover',
        language: 'en',
        // "🙋 {{1}} needs a person on WhatsApp: {{2}}. Reply here: {{3}}"
        body: (v) => [v.customer!, v.reason!, v.link!],
      },
      preview: (v) => `🙋 ${v.customer} needs a person on WhatsApp: ${v.reason}. Reply here: ${v.link}`,
    },
    payment_reminder: {
      whatsapp: {
        name: env('WA_TEMPLATE_PAYMENT_REMINDER') ?? 'payment_reminder',
        language: env('WA_TEMPLATE_PAYMENT_REMINDER_LANGUAGE') ?? 'en',
        // "Namaste {{1}}, this is a reminder from {{2}}: {{3}} is due on your account (oldest bill {{4}}).
        //  {{5}} Thank you! Reply STOP to stop these reminders."
        body: (v) => [v.party!, v.business!, v.amount!, v.since!, v.pay!],
      },
      preview: (v) =>
        `Namaste ${v.party}, this is a reminder from ${v.business}: ${v.amount} is due on your account (oldest bill ${v.since}). ${v.pay} Thank you! Reply STOP to stop these reminders.`,
    },
    call_message: {
      whatsapp: {
        name: env('WA_TEMPLATE_CALL_MESSAGE') ?? 'call_message',
        language: 'en',
        // "📞 {{1}} called {{2}} and left a message: {{3}} Call back: {{4}}"
        body: (v) => [v.caller!, v.business!, v.message!, v.phone!],
      },
      preview: (v) => `📞 ${v.caller} called ${v.business} and left a message: ${v.message} Call back: ${v.phone}`,
    },
    call_followup: {
      whatsapp: {
        name: env('WA_TEMPLATE_CALL_FOLLOWUP') ?? 'call_followup',
        language: env('WA_TEMPLATE_CALL_FOLLOWUP_LANGUAGE') ?? 'en',
        // "Namaste {{1}}, thank you for calling {{2}}. {{3}}"
        body: (v) => [v.name!, v.business!, v.summary!],
      },
      preview: (v) => `Namaste ${v.name}, thank you for calling ${v.business}. ${v.summary}`,
    },
  };
}
