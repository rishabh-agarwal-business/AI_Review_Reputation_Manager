import { Injectable } from '@nestjs/common';
import { AiService } from '@platform/core';
import type { ReplyLanguage } from '@platform/shared';
import { z } from 'zod';

export interface ReplyContext {
  tenantId: string;
  reviewId: string;
  business: { name: string; category: string; city: string; tone: string; signature: string | null };
  review: { rating: number; reviewerName: string | null; comment: string | null };
  language: ReplyLanguage;
  pastReplies: string[];
  instructions?: string;
}

const LANGUAGE_RULES: Record<ReplyLanguage, string> = {
  en: 'Write in simple Indian English.',
  hi: 'Write in Hindi using Devanagari script. Keep the business name as written.',
  hinglish: 'Write in Hinglish: Hindi in Roman script mixed naturally with English, the way people text in North India.',
};

const MEDICAL_CATEGORIES = new Set(['clinic', 'dentist']);
const PROMO_WORDS = /\b(discount|coupon|cashback|free|offer|% ?off|voucher)\b/i;
const MEDICAL_CLAIMS = /\b(cure[sd]?|guarantee[sd]?|100 ?%|painless|permanent(ly)? (fix|solution)|no side effects?)\b/i;

/** Writes review replies with the business's voice and the product's guardrails. */
@Injectable()
export class ReplyWriter {
  constructor(private readonly ai: AiService) {}

  async draft(ctx: ReplyContext) {
    const firstName = realFirstName(ctx.review.reviewerName);
    const signature = ctx.business.signature || `Team ${ctx.business.name}`;
    const medical = MEDICAL_CATEGORIES.has(ctx.business.category);

    const system = [
      `You write public replies to Google reviews for "${ctx.business.name}", a ${ctx.business.category.replace('_', ' ')} in ${ctx.business.city}, India.`,
      'Rules:',
      '- Reply as the business ("we"). 2 to 4 short sentences, under 80 words.',
      `- ${LANGUAGE_RULES[ctx.language]}`,
      `- Tone: ${ctx.business.tone}. Sound like a real owner, not a template. No hashtags, at most one emoji.`,
      firstName ? `- Address the reviewer as ${firstName} (use "ji" if it fits the tone).` : '- The reviewer name is not a real first name; do not use it.',
      '- Mention one specific thing from the review when there is one.',
      '- Never invent facts: no names, prices, timings, offers, discounts, phone numbers, emails, links or promises.',
      '- Never ask the reviewer to change or remove the review, and never mention rewards for reviews.',
      '- For 1–3 star reviews: apologise sincerely without blaming the customer or admitting legal fault, say the team will look into it, and invite them to speak to the team directly (do not invent contact details).',
      medical
        ? '- This is a healthcare business: make no medical claims, diagnoses, treatment promises or outcome guarantees, and never confirm that the reviewer is a patient or mention any health details.'
        : '',
      `- End with a new line: "— ${signature}"`,
      '- Output only the reply text.',
    ]
      .filter(Boolean)
      .join('\n');

    const prompt = [
      `Rating: ${ctx.review.rating} out of 5`,
      `Reviewer: ${ctx.review.reviewerName ?? 'Anonymous'}`,
      `Review: ${ctx.review.comment?.trim() ? `"""${ctx.review.comment.slice(0, 3000)}"""` : '(no text, rating only)'}`,
      ctx.pastReplies.length
        ? `\nPast replies by this business, for voice only (do not copy):\n${ctx.pastReplies.map((r) => `- ${r.replace(/\s+/g, ' ').slice(0, 400)}`).join('\n')}`
        : '',
      ctx.instructions ? `\nOwner's note for this reply: ${ctx.instructions.slice(0, 300)}` : '',
    ].join('\n');

    const result = await this.ai.complete({
      tenantId: ctx.tenantId,
      feature: 'review_reply',
      tier: 'write',
      system,
      prompt,
      maxTokens: 400,
      temperature: 0.7,
      refType: 'review',
      refId: ctx.reviewId,
      validate: (text) => this.check(text, ctx.review.comment ?? '', medical),
      simulate: () => simulatedReply(ctx.review.rating, firstName, signature, ctx.language),
    });
    return { text: result.value, generationId: result.generationId, simulated: result.simulated };
  }

  /** Guardrails applied to every AI reply before anyone sees it. */
  check(text: string, review: string, medical: boolean): string | null {
    if (!text.trim()) return 'the reply was empty';
    if (text.length > 1200) return 'the reply was too long; keep it under 80 words';
    if (/https?:\/\/|www\.|\S+@\S+\.\S+/i.test(text)) return 'the reply contained a link or email address';
    if (/(\+?\d[\d\s-]{8,}\d)/.test(text)) return 'the reply contained a phone number';
    const promo = text.match(PROMO_WORDS)?.[0];
    if (promo && !new RegExp(`\\b${promo.trim()}\\b`, 'i').test(review)) return `the reply mentioned an offer ("${promo}") that the business never made`;
    if (medical && MEDICAL_CLAIMS.test(text)) return 'the reply made a medical claim or guarantee';
    return null;
  }
}

const labelSchema = z.object({
  sentiment: z.enum(['positive', 'neutral', 'negative']),
  topics: z.array(z.string()).max(3),
  staffNames: z.array(z.string()).max(5),
});
const TOPICS = ['service', 'staff', 'wait_time', 'price', 'cleanliness', 'quality', 'ambience', 'location', 'booking', 'other'];

@Injectable()
export class ReviewLabeler {
  constructor(private readonly ai: AiService) {}

  async label(tenantId: string, reviewId: string, rating: number, comment: string | null) {
    if (!comment?.trim()) {
      return { sentiment: rating >= 4 ? 'positive' : rating === 3 ? 'neutral' : 'negative', topics: [], staffNames: [] } as const;
    }
    const res = await this.ai.completeJson(
      {
        tenantId,
        feature: 'review_label',
        tier: 'fast',
        system: `Classify a customer review of an Indian local business. Return JSON: {"sentiment": "positive"|"neutral"|"negative", "topics": up to 3 of ${JSON.stringify(TOPICS)}, "staffNames": first names of staff members mentioned, or []}.`,
        prompt: `Rating: ${rating}/5\nReview: """${comment.slice(0, 3000)}"""`,
        maxTokens: 150,
        temperature: 0,
        refType: 'review',
        refId: reviewId,
        simulate: () =>
          JSON.stringify({ sentiment: rating >= 4 ? 'positive' : rating === 3 ? 'neutral' : 'negative', topics: ['service'], staffNames: [] }),
      },
      labelSchema,
    );
    return { ...res.value, topics: res.value.topics.filter((t) => TOPICS.includes(t)) };
  }
}

function realFirstName(name: string | null): string | null {
  const first = name?.trim().split(/\s+/)[0];
  if (!first || first.length < 2 || /\d|^a google user$/i.test(name ?? '') || /^(a|an|the)$/i.test(first)) return null;
  return first[0]!.toUpperCase() + first.slice(1);
}

function simulatedReply(rating: number, name: string | null, signature: string, lang: ReplyLanguage) {
  const n = name ? ` ${name}` : '';
  if (lang === 'hinglish') {
    return rating >= 4
      ? `Thank you${n} ji! Aapke kind words hamare liye bahut maayne rakhte hain. Jaldi phir milte hain.\n— ${signature}`
      : `${name ? `${name} ji, ` : ''}aapko jo pareshani hui uske liye hum maafi chahte hain. Hamari team ise dekhegi, please hamse seedha baat kijiye.\n— ${signature}`;
  }
  if (lang === 'hi') {
    return rating >= 4
      ? `धन्यवाद${n} जी! आपके शब्द हमारे लिए बहुत मायने रखते हैं। जल्द फिर मिलेंगे।\n— ${signature}`
      : `${name ? `${name} जी, ` : ''}आपको हुई असुविधा के लिए हमें खेद है। हमारी टीम इसे देखेगी, कृपया हमसे सीधे बात करें।\n— ${signature}`;
  }
  return rating >= 4
    ? `Thank you${n}! We're really glad you had a good experience, and we look forward to seeing you again.\n— ${signature}`
    : `${name ? `${name}, w` : 'W'}e're sorry about your experience. Our team is looking into it, and we'd like to talk to you directly to make it right.\n— ${signature}`;
}
