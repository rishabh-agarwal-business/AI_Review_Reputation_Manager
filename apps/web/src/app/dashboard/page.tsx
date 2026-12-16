'use client';

import Link from 'next/link';
import { useState } from 'react';
import useSWR from 'swr';
import { Stars } from '@/components/Stars';
import { ChartCard, FunnelBars, RatingTrend, StarBreakdown, TopicBars } from '@/components/DashboardCharts';
import { WeeklyChart } from '@/components/WeeklyChart';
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
  const remaining = checklist.filter((c) => !c.done);
  const change = data ? data.reviews.period - data.reviews.previous : 0;
  const conversion = data && data.requests.period ? data.funnel.google / data.requests.period : null;

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-slate">Namaste,</p>
          <h1 className="text-[clamp(1.6rem,4vw,2.1rem)] leading-tight">{biz.name}</h1>
        </div>
        <Segmented label="Period" value={days} onChange={setDays} options={PERIODS} />
      </div>

      {/* The rating is the headline: one big number, everything else is supporting. */}
      <section className="mt-5 grid gap-3 sm:gap-4 lg:grid-cols-[1.15fr_2fr]">
        <div className="relative flex flex-col justify-center overflow-hidden rounded-[var(--radius-panel)] bg-[linear-gradient(135deg,#4f46e5_0%,#3730a3_55%,#1e1b4b_100%)] p-5 text-white shadow-[var(--shadow-lift)] sm:p-6">
          <svg className="pointer-events-none absolute -top-6 -right-8 size-44 text-white/[0.07]" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d="M12 2.5l2.9 6.1 6.6.8-4.9 4.6 1.3 6.6L12 17.3l-5.9 3.3 1.3-6.6-4.9-4.6 6.6-.8z" />
          </svg>
          <p className="text-sm font-semibold text-white/75">Average Google rating</p>
          {data?.rating.current != null ? (
            <>
              <p className="mt-1 text-6xl font-bold tabular-nums leading-none">
                <CountUp value={data.rating.current} format={(n) => n.toFixed(1)} />
              </p>
              <div className="mt-2">
                <Stars value={data.rating.current} size={22} />
              </div>
              <p className="mt-2 text-white/75">{data.rating.totalReviews.toLocaleString('en-IN')} reviews in total</p>
            </>
          ) : (
            <p className="mt-2 text-white/80">{data ? 'Connect Google to see your rating here.' : <StarLoader />}</p>
          )}
        </div>
        <dl className="stagger grid grid-cols-2 gap-3 sm:gap-4">
          <Tile label="New reviews" value={data?.reviews.period} note={data ? `${change >= 0 ? '+' : ''}${change} vs previous ${days} days` : ''} tone={change > 0 ? 'up' : change < 0 ? 'down' : undefined} />
          <Tile label="Replied to" value={data?.replyRate != null ? Math.round(data.replyRate * 100) : undefined} suffix="%" note="of new reviews" />
          <Tile label="Requests sent" value={data?.requests.period} note={data ? `${data.usage.requests.used} of ${data.usage.requests.limit} used this month` : ''} />
          <Tile label="Went to Google" value={data?.funnel.google} note={conversion != null ? `${Math.round(conversion * 100)}% of requests` : 'from review page'} />
        </dl>
      </section>

      {remaining.length > 0 && (
        <section className="mt-8" aria-labelledby="setup-h">
          <h2 id="setup-h" className="text-xl">
            Finish setting up ({checklist.length - remaining.length} of {checklist.length} done)
          </h2>
          <ul className="panel mt-3 divide-y divide-line">
            {remaining.map((c) => (
              <li key={c.label}>
                <Link href={c.href} className="group flex items-center gap-3 p-4 transition-colors hover:bg-paper">
                  <span className="size-5 shrink-0 rounded-full border-2 border-line transition-colors group-hover:border-brand" aria-hidden="true" />
                  <span className="flex-1">{c.label}</span>
                  <span className="text-brand-ink transition-transform group-hover:translate-x-0.5" aria-hidden="true">›</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {data && (
        <div className="mt-8 grid gap-4 lg:grid-cols-2">
          <ChartCard title="Rating over time" hint="Average stars of the reviews you got each week. Going up means customers are happier.">
            <RatingTrend data={data.weekly} />
          </ChartCard>
          <ChartCard title="Star breakdown" hint={`How many new reviews got each rating in the last ${days} days.`}>
            <StarBreakdown data={data.distribution} />
          </ChartCard>
        </div>
      )}

      <section className="panel mt-4 p-4 sm:p-5" aria-labelledby="weekly-h">
        <h2 id="weekly-h" className="text-lg">
          Requests sent vs reviews received
        </h2>
        <p className="text-sm text-slate">Each week: indigo is how many customers you asked, saffron is how many new Google reviews arrived. Saffron should rise when indigo does.</p>
        <div className="mt-4">{data ? <WeeklyChart data={data.weekly} /> : <div className="skeleton h-52" />}</div>
      </section>

      {data && (
        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          <ChartCard
            title="Review page funnel"
            hint={`What customers did after opening your review page (last ${days} days). ${data.funnel.qr} came from the QR or NFC card.`}
          >
            <FunnelBars
              steps={[
                { label: 'Opened the page', value: data.funnel.visits },
                { label: 'Gave a rating', value: data.funnel.rated },
                { label: 'Went to Google', value: data.funnel.google },
              ]}
            />
            {data.funnel.feedback > 0 && (
              <p className="mt-4 text-sm text-slate">
                {data.funnel.feedback} unhappy customer{data.funnel.feedback === 1 ? '' : 's'} sent private feedback instead.{' '}
                <Link href="/dashboard/feedback" className="font-semibold text-ink underline underline-offset-4">
                  Read feedback
                </Link>
              </p>
            )}
          </ChartCard>
          <ChartCard title="What customers talk about" hint="Topics AI found in your reviews. Red shows how often a topic came up in a bad review.">
            <TopicBars data={data.topics} />
          </ChartCard>
        </div>
      )}

      {data?.branches && data.branches.length > 1 && (
        <section className="mt-8" aria-labelledby="branches-h">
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

      {data?.staff && data.staff.length > 0 && (
        <section className="mt-8" aria-labelledby="staff-h">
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
    </div>
  );
}

function Tile({ label, value, note, suffix = '', tone }: { label: string; value: number | undefined; note: string; suffix?: string; tone?: 'up' | 'down' }) {
  return (
    <div className="panel p-3.5 sm:p-4">
      <dt className="text-sm font-semibold text-slate">{label}</dt>
      <dd className="mt-1 text-[1.75rem] font-bold tabular-nums leading-tight sm:text-3xl">
        {value == null ? '–' : <CountUp value={value} format={(n) => `${Math.round(n).toLocaleString('en-IN')}${suffix}`} />}
      </dd>
      <dd className={`text-sm ${tone === 'up' ? 'text-leaf' : tone === 'down' ? 'text-chilli' : 'text-slate'}`}>{note}</dd>
    </div>
  );
}
