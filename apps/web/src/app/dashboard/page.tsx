'use client';

import Link from 'next/link';
import { useState } from 'react';
import useSWR from 'swr';
import { Stars } from '@/components/Stars';
import { WeeklyChart } from '@/components/WeeklyChart';
import { fetcher } from '@/lib/api';
import type { Business, Location } from '@/lib/types';

interface Overview {
  days: number;
  rating: { current: number | null; totalReviews: number; periodAverage: number | null };
  reviews: { period: number; previous: number };
  replyRate: number | null;
  requests: { period: number };
  funnel: { visits: number; rated: number; google: number; feedback: number; qr: number };
  weekly: { week: string; requests: number; reviews: number }[];
  usage: { requests: { used: number; limit: number }; locations: { used: number; limit: number } };
  branches: { id: string; name: string; googleRating: number | null; reviews: number; requests: number }[] | null;
  staff: { id: string; name: string; requests: number; toGoogle: number }[] | null;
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
  if (!biz || !branches) return <p className="text-slate">Loading…</p>;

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
    <div className="max-w-5xl">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-3xl">Namaste, {biz.name}</h1>
        <div className="flex gap-1" role="group" aria-label="Period">
          {PERIODS.map(([d, l]) => (
            <button
              key={d}
              onClick={() => setDays(d)}
              aria-pressed={days === d}
              className={`rounded-full px-3 py-1 text-sm font-semibold ${days === d ? 'bg-ink text-white' : 'border border-line bg-card text-slate'}`}
            >
              {l}
            </button>
          ))}
        </div>
      </div>

      {/* The rating is the headline: one big number, everything else is supporting. */}
      <section className="mt-6 grid gap-4 lg:grid-cols-[1.2fr_2fr]">
        <div className="panel flex flex-col justify-center p-6">
          <p className="text-sm font-semibold text-slate">Average rating</p>
          {data?.rating.current != null ? (
            <>
              <p className="mt-1 text-6xl font-bold tabular-nums leading-none">{data.rating.current.toFixed(1)}</p>
              <div className="mt-2">
                <Stars value={data.rating.current} size={22} />
              </div>
              <p className="mt-2 text-slate">{data.rating.totalReviews} reviews in total</p>
            </>
          ) : (
            <p className="mt-2 text-slate">Connect Google to see your rating here.</p>
          )}
        </div>
        <dl className="grid grid-cols-2 gap-4">
          <Tile label="New reviews" value={data?.reviews.period} note={data ? `${change >= 0 ? '+' : ''}${change} vs previous ${days} days` : ''} />
          <Tile label="Replied to" value={data?.replyRate != null ? `${Math.round(data.replyRate * 100)}%` : '–'} note="of new reviews" />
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
                <Link href={c.href} className="flex items-center gap-3 p-4 hover:bg-paper">
                  <span className="size-5 shrink-0 rounded-full border-2 border-line" aria-hidden="true" />
                  {c.label}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="panel mt-8 p-5" aria-labelledby="weekly-h">
        <h2 id="weekly-h" className="text-xl">
          Requests sent vs reviews received
        </h2>
        <p className="text-sm text-slate">Last 12 weeks</p>
        <div className="mt-4">{data ? <WeeklyChart data={data.weekly} /> : <p className="text-slate">Loading…</p>}</div>
      </section>

      {data && (
        <section className="mt-8" aria-labelledby="funnel-h">
          <h2 id="funnel-h" className="text-xl">
            Review page, last {days} days
          </h2>
          <ol className="mt-3 grid gap-3 sm:grid-cols-4">
            {[
              ['Opened the page', data.funnel.visits, `${data.funnel.qr} from QR or NFC`],
              ['Gave a rating', data.funnel.rated, ''],
              ['Went to Google', data.funnel.google, ''],
              ['Sent private feedback', data.funnel.feedback, ''],
            ].map(([label, n, note], i) => (
              <li key={String(label)} className="panel p-4">
                <p className="text-sm text-slate">
                  {i + 1}. {label}
                </p>
                <p className="text-2xl font-bold tabular-nums">{n}</p>
                {note && <p className="text-sm text-slate">{note}</p>}
              </li>
            ))}
          </ol>
        </section>
      )}

      {data?.branches && data.branches.length > 1 && (
        <section className="mt-8" aria-labelledby="branches-h">
          <h2 id="branches-h" className="text-xl">
            Branches
          </h2>
          <table className="panel mt-3 w-full text-left">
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
        </section>
      )}

      {data?.staff && data.staff.length > 0 && (
        <section className="mt-8" aria-labelledby="staff-h">
          <h2 id="staff-h" className="text-xl">
            Staff leaderboard
          </h2>
          <ol className="panel mt-3 divide-y divide-line">
            {data.staff.map((s, i) => (
              <li key={s.id} className="flex items-center justify-between p-3">
                <span>
                  <span className="mr-3 tabular-nums text-slate">{i + 1}</span>
                  <span className="font-semibold">{s.name}</span>
                </span>
                <span className="text-sm text-slate">
                  {s.requests} requests, {s.toGoogle} to Google
                </span>
              </li>
            ))}
          </ol>
        </section>
      )}
    </div>
  );
}

function Tile({ label, value, note }: { label: string; value: number | string | undefined; note: string }) {
  return (
    <div className="panel p-4">
      <dt className="text-sm font-semibold text-slate">{label}</dt>
      <dd className="mt-1 text-3xl font-bold tabular-nums">{value ?? '–'}</dd>
      <dd className="text-sm text-slate">{note}</dd>
    </div>
  );
}
