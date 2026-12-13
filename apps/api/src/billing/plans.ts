import type { BillingOptions } from '@platform/core';

/**
 * Pricing from the roadmap (prices exclude GST; Cashfree is charged the price with GST included).
 * Limits are read with `entitlements.limits.<key>`; per-unit plans multiply by subscription quantity.
 */
export const BILLING: BillingOptions = {
  trialDays: 14,
  trialPlan: 'growth',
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
};
