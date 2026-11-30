'use client';

import Link from 'next/link';
import { useState } from 'react';

interface Plan {
  key: string;
  name: string;
  monthly: number;
  yearly: number;
  perUnit?: boolean;
  summary: string;
  features: string[];
  featured?: boolean;
}

/** Mirrors apps/api/src/billing/plans.ts (prices in rupees, before GST). */
const PLANS: Plan[] = [
  {
    key: 'starter',
    name: 'Starter',
    monthly: 799,
    yearly: 7990,
    summary: 'For a single clinic, salon or shop getting started.',
    features: ['1 location', '200 review requests a month', 'AI reply drafts', 'Bad-review WhatsApp alerts'],
  },
  {
    key: 'growth',
    name: 'Growth',
    monthly: 1499,
    yearly: 14990,
    summary: 'For busy front desks that want replies on autopilot.',
    features: ['1 location', '1,000 review requests a month', 'Auto-replies to 4–5★ reviews', 'Monthly AI report', 'Everything in Starter'],
    featured: true,
  },
  {
    key: 'multi',
    name: 'Multi-branch',
    monthly: 1999,
    yearly: 19990,
    perUnit: true,
    summary: 'For chains that want to compare branches and staff.',
    features: ['1,000 requests a month per location', 'Branch comparison', 'Staff leaderboard', 'Everything in Growth'],
  },
];

const inr = (n: number) => `₹${n.toLocaleString('en-IN')}`;

function Check() {
  return (
    <svg className="mt-1 shrink-0 text-leaf" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5 12l5 5L20 7" />
    </svg>
  );
}

export function PricingTable() {
  const [yearly, setYearly] = useState(false);
  return (
    <>
      <div className="mt-8 inline-flex rounded-full border border-line bg-card p-1" role="radiogroup" aria-label="Billing period">
        {[
          [false, 'Monthly'],
          [true, 'Yearly, 2 months free'],
        ].map(([v, l]) => (
          <button
            key={String(l)}
            role="radio"
            aria-checked={yearly === v}
            onClick={() => setYearly(v as boolean)}
            className={`rounded-full px-4 py-1.5 text-sm font-semibold transition-colors ${yearly === v ? 'bg-brand text-on-brand shadow-sm' : 'text-slate hover:text-ink'}`}
          >
            {l as string}
          </button>
        ))}
      </div>
      <div className="mt-8 grid gap-5 lg:grid-cols-3 lg:items-stretch">
        {PLANS.map((p) => (
          <article
            key={p.key}
            className={`relative flex flex-col rounded-[var(--radius-panel)] p-4 sm:p-6 ${
              p.featured ? 'bg-night text-white ring-2 ring-marigold lg:-my-3 lg:py-9' : 'border border-line bg-card'
            }`}
          >
            <div className="flex items-baseline justify-between gap-2">
              <h3 className="text-xl">{p.name}</h3>
              {p.featured && <span className="rounded-full bg-marigold px-2.5 py-0.5 text-xs font-bold text-[#15173a]">Your free trial</span>}
            </div>
            <p className={`mt-1 text-sm ${p.featured ? 'text-white/70' : 'text-slate'}`}>{p.summary}</p>
            <p className="mt-6 flex items-baseline gap-1.5">
              <span className="text-4xl font-bold tracking-tight tabular-nums">{inr(yearly ? p.yearly : p.monthly)}</span>
              <span className={`text-sm ${p.featured ? 'text-white/70' : 'text-slate'}`}>
                {p.perUnit ? 'per location ' : ''}/{yearly ? 'year' : 'month'} + GST
              </span>
            </p>
            <ul className="mt-6 flex-1 space-y-2 text-sm">
              {p.features.map((f) => (
                <li key={f} className="flex gap-2">
                  <Check />
                  {f}
                </li>
              ))}
            </ul>
            <Link
              href="/signup"
              data-track={`pricing_trial_${p.key}`}
              className={`btn mt-8 w-full ${p.featured ? 'bg-marigold text-[#1a1206] hover:bg-[#fbbf24]' : 'border border-line bg-card text-ink hover:border-ink'}`}
            >
              Start free trial
            </Link>
          </article>
        ))}
      </div>
      <p className="mt-6 text-sm text-slate">
        Every plan starts with 14 days free on Growth, no card needed. Pay by UPI AutoPay, card or net banking, with a GST invoice every month.
      </p>
    </>
  );
}
