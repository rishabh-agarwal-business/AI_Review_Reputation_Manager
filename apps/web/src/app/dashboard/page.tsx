'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import useSWR from 'swr';
import { Stars } from '@/components/Stars';
import { WeeklyChart } from '@/components/WeeklyChart';
import { StandingCard } from '@/components/Competitors';
import { CountUp, PageSkeleton, Segmented, StarLoader } from '@/components/ui';
import { fetcher } from '@/lib/api';
import type { Business, Location } from '@/lib/types';

interface Overview {
  days: number;
  rating: { current: number | null; totalReviews: number; periodAverage: number | null };
  reviews: { period: number; previous: number };
  replyRate: number | null;
  requests: { period: number };
  funnel: { visits: number; rated: number; google: number; feedback: number; qr: number };
  weekly: { week: string; requests: number; reviews: number; avgRating: number | null }[];
  distribution: { stars: number; count: number }[];
  topics: { topic: string; total: number; negative: number }[];
  usage: { requests: { used: number; limit: number }; locations: { used: number; limit: number } };
  branches: { id: string; name: string; googleRating: number | null; reviews: number; requests: number }[] | null;
  staff: { id: string; name: string; requests: number; opened: number }[] | null;
  attention?: { unreplied: number; unrepliedNegative: number; newFeedback: number };
}

const PERIODS = [
  [7, '7 days'],
  [30, '30 days'],
  [90, '90 days'],
  [365, '12 months'],
] as const;

export default function DashboardHome() {
  const [days, setDays] = useState(30);
  const { data: biz } = useSWR<Business>('/business', fetcher);
  const { data: branches } = useSWR<Location[]>('/locations', fetcher);
  const { data } = useSWR<Overview>(`/dashboard?days=${days}`, fetcher);
  if (!biz || !branches) return <PageSkeleton />;

  const checklist = [
    { done: biz.google.connected, label: 'Connect your Google Business Profile', href: '/onboarding/google' },
    { done: branches.every((b) => b.googleReviewUrl), label: 'Add a Google review link for every branch', href: '/dashboard/branches' },
    { done: biz.counts.staff > 0, label: 'Add front-desk staff who will ask for reviews', href: '/dashboard/staff' },
    { done: !!biz.logoUrl, label: 'Upload your logo for the review page', href: '/dashboard/settings' },
  ];
  const doneCount = checklist.filter((c) => c.done).length;
  const next = checklist.find((c) => !c.done);
  const change = data ? data.reviews.period - data.reviews.previous : 0;
  const conversion = data && data.requests.period ? data.funnel.google / data.requests.period : null;
  const hasWeekly = !!data?.weekly.some((w) => w.requests > 0 || w.reviews > 0);

  return (
    <div className="space-y-6">
      <header>
        <p className="text-sm font-semibold text-slate">Namaste,</p>
        <h1 className="text-[clamp(1.6rem,4vw,2.1rem)] leading-tight">{biz.name}</h1>
      </header>

      <Attention a={data?.attention} />

      {next && (
        <section aria-labelledby="setup-h" className="panel flex flex-wrap items-center gap-x-6 gap-y-3 p-4 sm:p-5">
          <div className="min-w-[12rem] flex-1">
            <h2 id="setup-h" className="text-lg">
              Setup: {doneCount} of {checklist.length} done
            </h2>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-paper" aria-hidden="true">
              <div className="h-full rounded-full bg-leaf transition-[width] duration-500" style={{ width: `${(doneCount / checklist.length) * 100}%` }} />
            </div>
            <p className="mt-2 text-sm text-slate">Next: {next.label}</p>
          </div>
          <Link href={next.href} className="btn-secondary">
            Do this now
          </Link>
        </section>
      )}


      <GetReviews branch={branches[0]} businessName={biz.name} />

      {/* The rating is the headline: one big number, everything else is supporting. */}
      <section aria-labelledby="numbers-h" className="grid gap-3 sm:gap-4 xl:grid-cols-[1fr_2fr]">
        <div className="relative flex flex-col justify-center overflow-hidden rounded-[var(--radius-panel)] bg-[linear-gradient(135deg,#2a2a42_0%,#17172b_55%,#0e0e18_100%)] p-5 text-white shadow-[var(--shadow-lift)] sm:p-6">
          <p className="text-sm font-semibold text-white/75">Google rating</p>
          {data?.rating.current != null ? (
            <>
              <p className="mt-1 text-6xl font-bold tabular-nums leading-none">
                <CountUp value={data.rating.current} format={(n) => n.toFixed(1)} />
              </p>
              <div className="mt-2">
                <Stars value={data.rating.current} size={22} />
              </div>
              <p className="mt-2 text-white/75">{data.rating.totalReviews.toLocaleString('en-IN')} reviews on Google</p>
            </>
          ) : (
            <p className="mt-2 text-white/80">{data ? 'Connect Google to see your rating here.' : <StarLoader />}</p>
          )}
        </div>
        <div className="panel p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id="numbers-h" className="text-lg">
              Last {PERIODS.find(([d]) => d === days)?.[1]}
            </h2>
            <Segmented label="Period" value={days} onChange={setDays} options={PERIODS} />
          </div>
          <dl className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3 sm:gap-0 sm:divide-x sm:divide-line">
            <Stat
              label="New reviews"
              value={data?.reviews.period}
              note={data ? `${change >= 0 ? '+' : ''}${change} vs before` : ''}
              tone={change > 0 ? 'up' : change < 0 ? 'down' : undefined}
            />
            <Stat label="Asked" value={data?.requests.period} note={data ? `${data.usage.requests.used}/${data.usage.requests.limit} this month` : ''} />
            <Stat label="Went to Google" value={data?.funnel.google} note={conversion != null ? `${Math.round(conversion * 100)}% of asked` : 'from review page'} />
          </dl>
        </div>
      </section>

      <StandingCard />

      {hasWeekly && data && (
        <section className="panel p-4 sm:p-5" aria-labelledby="weekly-h">
          <h2 id="weekly-h" className="text-lg">
            Customers asked vs reviews received
          </h2>
          <p className="text-sm text-slate">Each week. When you ask more customers, more reviews should follow.</p>
          <div className="mt-4">
            <WeeklyChart data={data.weekly} />
          </div>
        </section>
      )}

      {data?.staff && data.staff.length > 0 && (
        <section aria-labelledby="staff-h">
          <h2 id="staff-h" className="text-xl">
            Staff activity
          </h2>
          <p className="mt-1 text-sm text-slate">Who is asking customers. Counts requests sent, not reviews, so no one is pushed to chase ratings.</p>
          <ol className="panel mt-3 divide-y divide-line">
            {data.staff.map((s, i) => (
              <li key={s.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 p-3">
                <span className="flex items-center">
                  <span className={`mr-3 grid size-7 place-items-center rounded-full text-sm font-bold tabular-nums ${i === 0 ? 'bg-marigold text-[#1a1206]' : 'bg-paper text-slate'}`}>{i + 1}</span>
                  <span className="font-semibold">{s.name}</span>
                </span>
                <span className="text-sm text-slate">
                  {s.requests} requests sent, {s.opened} opened by customers
                </span>
              </li>
            ))}
          </ol>
        </section>
      )}

      {data?.branches && data.branches.length > 1 && (
        <section aria-labelledby="branches-h">
          <h2 id="branches-h" className="text-xl">
            Branches
          </h2>
          <div className="panel mt-3 overflow-x-auto">
            <table className="w-full min-w-[420px] text-left text-sm sm:text-base">
              <thead className="text-sm text-slate">
                <tr>
                  <th className="p-3 font-semibold">Branch</th>
                  <th className="p-3 font-semibold">Rating</th>
                  <th className="p-3 text-right font-semibold">Requests</th>
                  <th className="p-3 text-right font-semibold">New reviews</th>
                </tr>
              </thead>
              <tbody>
                {data.branches.map((b) => (
                  <tr key={b.id} className="border-t border-line">
                    <td className="p-3 font-semibold">{b.name}</td>
                    <td className="p-3">{b.googleRating != null ? b.googleRating.toFixed(1) : '–'}</td>
                    <td className="p-3 text-right tabular-nums">{b.requests}</td>
                    <td className="p-3 text-right tabular-nums">{b.reviews}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <p className="text-sm text-slate">
        Rating trend, star breakdown and what customers talk about are in{' '}
        <Link href="/dashboard/reports" className="font-semibold text-brand-ink underline underline-offset-4">
          Reports
        </Link>
        .
      </p>
    </div>
  );
}

/** The few things that need the owner today. Says so plainly when there is nothing. */
function Attention({ a }: { a?: Overview['attention'] }) {
  if (!a) return null;
  const items = [
    a.unrepliedNegative > 0 && {
      href: '/dashboard/reviews',
      urgent: true,
      text: `${a.unrepliedNegative} unhappy review${a.unrepliedNegative === 1 ? '' : 's'} on Google without a reply`,
      action: 'Reply',
    },
    a.unreplied - a.unrepliedNegative > 0 && {
      href: '/dashboard/reviews',
      urgent: false,
      text: `${a.unreplied - a.unrepliedNegative} good review${a.unreplied - a.unrepliedNegative === 1 ? '' : 's'} waiting for a thank-you`,
      action: 'Reply',
    },
    a.newFeedback > 0 && {
      href: '/dashboard/feedback',
      urgent: true,
      text: `${a.newFeedback} new private complaint${a.newFeedback === 1 ? '' : 's'} from customers`,
      action: 'Read',
    },
  ].filter(Boolean) as { href: string; urgent: boolean; text: string; action: string }[];

  if (items.length === 0) {
    return (
      <p className="flex items-center gap-2 rounded-[var(--radius-field)] bg-leaf-soft px-4 py-3 font-semibold text-leaf">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M5 12.5l4.5 4.5L19 7.5" />
        </svg>
        All caught up. No reviews or complaints are waiting for you.
      </p>
    );
  }
  return (
    <section aria-labelledby="today-h">
      <h2 id="today-h" className="text-xl">
        Needs you today
      </h2>
      <ul className="panel mt-3 divide-y divide-line">
        {items.map((i) => (
          <li key={i.text}>
            <Link href={i.href} className="group flex items-center gap-3 p-4 transition-colors hover:bg-paper">
              <span className={`size-2.5 shrink-0 rounded-full ${i.urgent ? 'bg-chilli' : 'bg-marigold'}`} aria-hidden="true" />
              <span className="flex-1 font-semibold">{i.text}</span>
              <span className="text-sm font-semibold text-brand-ink">{i.action} ›</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The everyday job, one tap away: ask on WhatsApp, share the link, or print the QR. */
function GetReviews({ branch, businessName }: { branch?: Location; businessName: string }) {
  const [origin, setOrigin] = useState('');
  const [copied, setCopied] = useState(false);
  useEffect(() => setOrigin(window.location.origin), []);
  if (!branch) return null;
  const link = `${origin}/r/${branch.slug}?src=link`;
  const share = `${businessName}: how was your visit? Tell us in 10 seconds: ${link}`;

  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt('Copy your review link', link);
    }
  }

  return (
    <section aria-labelledby="ask-h" className="panel border-2 border-brand/20 p-4 sm:p-5">
      <h2 id="ask-h" className="text-lg">
        Get more reviews
      </h2>
      <p className="text-sm text-slate">Ask every happy customer. It takes them under a minute.</p>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <Link href="/dashboard/requests" className="btn-primary">
          Ask a customer on WhatsApp
        </Link>
        <a className="btn-secondary" href={`https://wa.me/?text=${encodeURIComponent(share)}`} target="_blank" rel="noreferrer">
          Share your review link
        </a>
        <button type="button" className="px-3 py-2 font-semibold text-brand-ink underline-offset-4 hover:underline" onClick={copy}>
          <span aria-live="polite">{copied ? 'Link copied' : 'Copy link'}</span>
        </button>
        <Link href={`/dashboard/branches/${branch.id}/print`} className="px-3 py-2 font-semibold text-brand-ink underline-offset-4 hover:underline">
          Print QR card
        </Link>
      </div>
    </section>
  );
}

function Stat({ label, value, note, tone }: { label: string; value: number | undefined; note: string; tone?: 'up' | 'down' }) {
  return (
    <div className="sm:px-5 sm:first:pl-0 sm:last:pr-0">
      <dt className="text-sm font-semibold text-slate">{label}</dt>
      <dd className="mt-1 text-3xl font-bold tabular-nums leading-tight">{value == null ? '–' : value.toLocaleString('en-IN')}</dd>
      <dd className={`text-sm ${tone === 'up' ? 'text-leaf' : tone === 'down' ? 'text-chilli' : 'text-slate'}`}>{note}</dd>
    </div>
  );
}
