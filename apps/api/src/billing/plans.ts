import type { BillingOptions } from '@platform/core';

/** Paid add-ons on top of any plan. */
export const ADDONS = { salesAgent: 'sales_agent', accounts: 'accounts', voice: 'voice' } as const;
export type AddonKey = (typeof ADDONS)[keyof typeof ADDONS];
/** Call minutes included in the voice receptionist add-on each month. */
export const VOICE_MINUTES_PER_MONTH = 300;

/**
 * Pricing from the roadmap (prices exclude GST; Cashfree is charged the price with GST included).
 * Limits are read with `entitlements.limits.<key>`; per-unit plans multiply by subscription quantity.
 */
export const BILLING: BillingOptions = {
  trialDays: 14,
  trialPlan: 'growth',
  trialIncludesAddons: true,
  trialLimits: { locations: 3, requestsPerMonth: 100, autoReplies: true, monthlyReport: true, branchComparison: true },
  plans: {
    starter: {
      name: 'Starter',
      monthlyPaise: 79_900,
      yearlyPaise: 7_99_000, // 2 months free
      summary: '1 location, 200 requests a month',
      features: ['1 location', '200 review requests a month', 'AI reply drafts', 'Bad-review WhatsApp alerts'],
      limits: { locations: 1, requestsPerMonth: 200, autoReplies: false, monthlyReport: false, branchComparison: false },
    },
    growth: {
      name: 'Growth',
      monthlyPaise: 1_49_900,
      yearlyPaise: 14_99_000,
      summary: '1 location, 1,000 requests a month, auto-replies',
      features: ['1 location', '1,000 review requests a month', 'Auto-replies to 4–5★ reviews', 'Monthly AI report', 'Everything in Starter'],
      limits: { locations: 1, requestsPerMonth: 1000, autoReplies: true, monthlyReport: true, branchComparison: false },
    },
    multi: {
      name: 'Multi-branch',
      monthlyPaise: 1_99_900,
      yearlyPaise: 19_99_000,
      perUnit: true,
      summary: 'Per location, branch comparison and staff leaderboard',
      features: ['Priced per location', '1,000 requests a month per location', 'Branch comparison', 'Staff leaderboard', 'Everything in Growth'],
      limits: { locations: 1, requestsPerMonth: 1000, autoReplies: true, monthlyReport: true, branchComparison: true },
    },
  },
  addons: {
    [ADDONS.salesAgent]: {
      name: 'WhatsApp sales agent',
      monthlyPaise: 99_900,
      yearlyPaise: 9_99_000,
      summary: 'AI answers customer chats on your WhatsApp number in Hinglish and takes orders',
      features: ['Replies 24×7 from your catalogue and prices', 'Takes orders and bookings', 'Hands over to you when needed', 'Shared inbox for your staff'],
    },
    [ADDONS.accounts]: {
      name: 'Accounts & payment recovery',
      monthlyPaise: 69_900,
      yearlyPaise: 6_99_000,
      summary: 'Send a bill photo on WhatsApp; AI keeps the ledger and chases payments',
      features: ['Bill photo becomes a ledger entry', 'Who owes you what, at a glance', 'Polite automatic WhatsApp reminders', 'Mark paid in one tap'],
    },
    [ADDONS.voice]: {
      name: 'AI voice receptionist',
      monthlyPaise: 2_49_900,
      yearlyPaise: 24_99_000,
      summary: 'Answers your calls in Hindi and English, books appointments, sends a WhatsApp follow-up',
      features: ['Your own business number', `${VOICE_MINUTES_PER_MONTH} call minutes a month included`, 'Books appointments and takes messages', 'Call log with summaries'],
    },
  },
};
