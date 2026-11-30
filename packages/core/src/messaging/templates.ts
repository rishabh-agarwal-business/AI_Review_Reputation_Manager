/** How one logical message renders on each channel. Products register these in MessagingModule.forRoot(). */
export interface MessageTemplate {
  whatsapp?: {
    /** Approved template name in WhatsApp Manager. */
    name: string;
    /** Template language code, e.g. "en" or "hi". */
    language: string;
    /** Values for {{1}}, {{2}}… in the template body. */
    body: (vars: Record<string, string>) => string[];
    /** Dynamic suffix for a URL button, if the template has one. */
    urlButtonSuffix?: (vars: Record<string, string>) => string;
  };
  sms?: {
    /** MSG91 Flow template id (DLT approved). */
    flowId: string;
    vars: (vars: Record<string, string>) => Record<string, string>;
  };
  /** Plain-text rendering, used in logs and when a provider is simulated. */
  preview: (vars: Record<string, string>) => string;
}

export type TemplateRegistry = Record<string, MessageTemplate>;

export const MESSAGE_TEMPLATES = Symbol('MESSAGE_TEMPLATES');
export const MESSAGES_QUEUE = 'messages';
