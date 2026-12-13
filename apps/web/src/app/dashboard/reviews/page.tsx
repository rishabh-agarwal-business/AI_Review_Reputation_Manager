'use client';

import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import useSWR from 'swr';
import { Pager } from '@/components/Pager';
import { ReviewCard, ReviewItem } from '@/components/ReviewCard';
import { Select } from '@/components/Select';
import { Stars } from '@/components/Stars';
import { api, fetcher } from '@/lib/api';
import { timeAgo } from '@/lib/labels';
import { GoogleListingManual } from '@/components/GoogleListingManual';
import type { Location } from '@/lib/types';

export interface ReviewSummary {
  total: number;
  average: number | null;
  unreplied: number;
  unrepliedNegative: number;
  last30: number;
  replied: number;
  /** Reviews per star, index 0 = 1 star. */
  distribution: number[];
  locations: {
    id: string;
    name: string;
    googleRating: number | null;
    googleReviewCount: number | null;
    linked: boolean;
    syncedAt: string | null;
    syncError: string | null;
  }[];
}

type Status = 'todo' | 'replied' | 'all';
const STATUS: { key: Status; label: string }[] = [
  { key: 'todo', label: 'Needs a reply' },
  { key: 'replied', label: 'Replied' },
  { key: 'all', label: 'All' },
];

const RATING_OPTIONS = [
  { value: '', label: 'Any rating' },
  { value: 'low', label: '1–2 stars (unhappy)' },
  ...[5, 4, 3, 2, 1].map((n) => ({ value: String(n), label: `${n} star${n === 1 ? '' : 's'}`, icon: <Stars value={n} size={12} label="" /> })),
];

/** Debounces a fast-changing value (search box). */
function useDebounced<T>(value: T, ms = 300) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

function Inbox() {
  const params = useSearchParams();
  const focusId = params.get('id');
  const [status, setStatus] = useState<Status>(focusId ? 'all' : 'todo');
  const [rating, setRating] = useState('');
  const [branch, setBranch] = useState('');
  const [search, setSearch] = useState('');
  const q = useDebounced(search.trim());
  const [page, setPage] = useState(1);
  const [syncing, setSyncing] = useState(false);
  const { data: summary, mutate: reloadSummary } = useSWR<ReviewSummary>('/reviews/summary', fetcher);

  const qs = new URLSearchParams();
  if (status === 'todo') qs.set('replied', 'false');
  if (status === 'replied') qs.set('replied', 'true');
  if (rating === 'low') qs.set('maxRating', '2');
  else if (rating) qs.set('rating', rating);
  if (branch) qs.set('locationId', branch);
  if (q) qs.set('q', q);
  if (focusId) qs.set('id', focusId);
  qs.set('page', String(page));
  const { data, mutate, isLoading } = useSWR<{ items: ReviewItem[]; total: number; pageSize: number }>(`/reviews?${qs}`, fetcher, {
    keepPreviousData: true,
  });

  useEffect(() => setPage(1), [status, rating, branch, q]);

  async function syncNow() {
    setSyncing(true);
    await api('/reviews/sync', { method: 'POST' }).catch(() => undefined);
    setTimeout(async () => {
      await Promise.all([mutate(), reloadSummary()]);
      setSyncing(false);
    }, 4000);
  }

  const linked = summary?.locations.filter((l) => l.linked) ?? [];
  const lastSync = linked.map((l) => l.syncedAt).filter(Boolean).sort().at(-1);
  const syncError = linked.find((l) => l.syncError)?.syncError;
  const multiBranch = (summary?.locations.length ?? 0) > 1;
  const filtered = !!(rating || branch || q);

  function clearFilters() {
    setRating('');
    setBranch('');
    setSearch('');
  }

  return (
    <div className="max-w-4xl">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl">Reviews</h1>
          <p className="mt-1 text-slate">Every Google review across your branches, with a reply ready to go.</p>
        </div>
        {linked.length > 0 && (
          <div className="flex items-center gap-3 text-sm">
            <span className="text-slate">{lastSync ? `Updated ${timeAgo(lastSync)}` : 'First sync pending'}</span>
            <button className="btn-secondary py-1.5 text-sm" onClick={syncNow} disabled={syncing}>
              <svg
                className={syncing ? 'animate-spin' : ''}
                width="15"
                height="15"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                aria-hidden="true"
              >
                <path d="M21 12a9 9 0 11-2.6-6.4M21 4v5h-5" />
              </svg>
              {syncing ? 'Checking Google…' : 'Check for new reviews'}
            </button>
          </div>
        )}
      </div>

      {summary && linked.length === 0 && <GoogleSetupBanner />}
      {syncError && (
        <p role="alert" className="mt-4 rounded-[var(--radius-field)] bg-chilli-soft px-4 py-3 text-chilli">
          Google sync problem: {syncError}
        </p>
      )}

      {summary && summary.total > 0 && <Overview s={summary} active={rating} onRating={(r) => setRating(r === rating ? '' : r)} />}

      {/* Toolbar */}
      <div className="mt-8 flex flex-wrap items-center gap-3">
        <div className="inline-flex rounded-full border border-line bg-card p-1" role="tablist" aria-label="Reply status">
          {STATUS.map((s) => {
            const n = s.key === 'todo' ? summary?.unreplied : s.key === 'replied' ? summary?.replied : summary?.total;
            return (
              <button
                key={s.key}
                role="tab"
                aria-selected={status === s.key}
                onClick={() => setStatus(s.key)}
                className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-sm font-semibold transition-colors ${
                  status === s.key ? 'bg-brand text-on-brand shadow-sm' : 'text-slate hover:text-ink'
                }`}
              >
                {s.label}
                {n !== undefined && (
                  <span
                    className={`rounded-full px-1.5 text-xs tabular-nums ${
                      status === s.key ? 'bg-on-ink/20' : s.key === 'todo' && n > 0 ? 'bg-chilli-soft text-chilli' : 'bg-paper'
                    }`}
                  >
                    {n}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div className="relative min-w-48 flex-1">
          <svg className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-slate" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <path d="M11 18a7 7 0 100-14 7 7 0 000 14zM20 20l-3.5-3.5" />
          </svg>
          <input
            type="search"
            className="field py-1.5 pl-9 text-sm"
            placeholder="Search reviews"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Search reviews"
          />
        </div>
        <Select size="sm" className="w-44" aria-label="Rating" value={rating} onChange={setRating} options={RATING_OPTIONS} />
        {multiBranch && (
          <Select
            size="sm"
            className="w-44"
            align="right"
            aria-label="Branch"
            value={branch}
            onChange={setBranch}
            options={[{ value: '', label: 'All branches' }, ...summary!.locations.map((l) => ({ value: l.id, label: l.name }))]}
          />
        )}
      </div>
      {filtered && (
        <p className="mt-3 text-sm text-slate">
          {data ? `${data.total} matching review${data.total === 1 ? '' : 's'}. ` : ''}
          <button className="font-semibold text-ink underline underline-offset-4" onClick={clearFilters}>
            Clear filters
          </button>
        </p>
      )}

      <div className={`mt-5 space-y-4 transition-opacity ${isLoading && data ? 'opacity-60' : ''}`} aria-busy={isLoading}>
        {!data ? (
          [0, 1, 2].map((i) => <div key={i} className="skeleton h-36" />)
        ) : data.items.length === 0 ? (
          <Empty status={status} filtered={filtered} hasAny={(summary?.total ?? 0) > 0} onClear={clearFilters} />
        ) : (
          data.items.map((r) => (
            <ReviewCard
              key={r.id}
              review={r}
              showBranch={multiBranch}
              highlight={r.id === focusId}
              onChange={() => {
                void mutate();
                void reloadSummary();
              }}
            />
          ))
        )}
      </div>
      {data && <Pager page={page} pageSize={data.pageSize} total={data.total} onPage={setPage} noun="reviews" />}
    </div>
  );
}

/** Average, star breakdown (click a bar to filter), and the two numbers owners check first. */
function Overview({ s, active, onRating }: { s: ReviewSummary; active: string; onRating: (r: string) => void }) {
  const max = Math.max(1, ...s.distribution);
  const replyRate = s.total ? Math.round((s.replied / s.total) * 100) : 0;
  return (
    <section className="panel mt-6 grid gap-6 p-5 sm:p-6 md:grid-cols-[auto_1fr_auto] md:items-center md:gap-10" aria-label="Rating overview">
      <div>
        <p className="text-5xl font-bold tracking-tight tabular-nums">{s.average?.toFixed(1) ?? '–'}</p>
        <Stars value={s.average ?? 0} size={20} />
        <p className="mt-1 text-sm text-slate">{s.total.toLocaleString('en-IN')} reviews</p>
      </div>
      <ul className="space-y-1.5">
        {[5, 4, 3, 2, 1].map((n) => {
          const c = s.distribution[n - 1] ?? 0;
          const on = active === String(n);
          return (
            <li key={n}>
              <button
                onClick={() => onRating(String(n))}
                aria-pressed={on}
                className={`group grid w-full grid-cols-[2.2rem_1fr_2.5rem] items-center gap-3 rounded-md px-1 py-0.5 text-sm ${on ? 'bg-paper' : 'hover:bg-paper'}`}
                title={`Show ${n}-star reviews`}
              >
                <span className="flex items-center gap-1 font-semibold tabular-nums">
                  {n}
                  <svg width="12" height="12" viewBox="0 0 24 24" aria-hidden="true">
                    <path fill="var(--color-marigold)" d="M12 2.5l2.9 6.1 6.6.8-4.9 4.6 1.3 6.6L12 17.3l-5.9 3.3 1.3-6.6-4.9-4.6 6.6-.8z" />
                  </svg>
                </span>
                <span className="h-2 overflow-hidden rounded-full bg-line">
                  <span
                    className={`block h-full rounded-full transition-[width] duration-500 ${n <= 2 ? 'bg-chilli' : n === 3 ? 'bg-slate' : 'bg-marigold'}`}
                    style={{ width: `${(c / max) * 100}%` }}
                  />
                </span>
                <span className="text-right text-slate tabular-nums">{c}</span>
              </button>
            </li>
          );
        })}
      </ul>
      <dl className="grid grid-cols-3 gap-4 md:grid-cols-1 md:gap-3 md:border-l md:border-line md:pl-8">
        <div>
          <dt className="text-sm text-slate">Waiting for a reply</dt>
          <dd className={`text-2xl font-bold tabular-nums ${s.unreplied ? 'text-chilli' : 'text-leaf'}`}>
            {s.unreplied}
            {s.unrepliedNegative > 0 && <span className="ml-1.5 text-sm font-semibold">({s.unrepliedNegative} unhappy)</span>}
          </dd>
        </div>
        <div>
          <dt className="text-sm text-slate">Replied to</dt>
          <dd className="text-2xl font-bold tabular-nums">{replyRate}%</dd>
        </div>
        <div>
          <dt className="text-sm text-slate">Last 30 days</dt>
          <dd className="text-2xl font-bold tabular-nums">{s.last30}</dd>
        </div>
      </dl>
    </section>
  );
}

function Empty({ status, filtered, hasAny, onClear }: { status: Status; filtered: boolean; hasAny: boolean; onClear: () => void }) {
  const [title, body] = filtered
    ? ['No reviews match these filters', 'Try a different rating, branch or search.']
    : status === 'todo' && hasAny
      ? ['You’re all caught up', 'Every review has a reply. New ones show up here as soon as Google has them.']
      : status === 'replied'
        ? ['No replies yet', 'Reviews you reply to, from here or on Google, show up here.']
        : ['No reviews yet', 'Send a few review requests and new Google reviews will land here within minutes.'];
  return (
    <div className="panel grid place-items-center px-6 py-14 text-center">
      <div className="grid size-12 place-items-center rounded-full bg-marigold-soft">
        <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
          <path fill="var(--color-marigold)" d="M12 2.5l2.9 6.1 6.6.8-4.9 4.6 1.3 6.6L12 17.3l-5.9 3.3 1.3-6.6-4.9-4.6 6.6-.8z" />
        </svg>
      </div>
      <p className="mt-4 text-lg font-semibold">{title}</p>
      <p className="mt-1 max-w-sm text-slate">{body}</p>
      {filtered ? (
        <button className="btn-secondary mt-5 py-2 text-sm" onClick={onClear}>
          Clear filters
        </button>
      ) : (
        !hasAny && (
          <a href="/dashboard/requests" className="btn-primary mt-5 py-2 text-sm">
            Send a review request
          </a>
        )
      )}
    </div>
  );
}

export default function ReviewsPage() {
  return (
    <Suspense>
      <Inbox />
    </Suspense>
  );
}

/**
 * Two ways in: connect the Google account that manages the listing (to read and reply here), or add
 * the listing yourself so requests and the QR card lead to the right Google review page.
 */
function GoogleSetupBanner() {
  const [manual, setManual] = useState(false);
  const { data: branches, mutate } = useSWR<Location[]>(manual ? '/locations' : null, fetcher);
  return (
    <div className="mt-6 rounded-[var(--radius-panel)] border border-marigold/40 bg-marigold-soft px-5 py-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="max-w-prose">
          <p className="font-semibold">See and reply to your Google reviews here</p>
          <p className="mt-1 text-sm text-slate">
            Connect the Google account (Gmail) that manages your business on Google Maps. It works however you signed in to Rating
            Badhao. Google asks you to allow access on its own page; we never ask for your Google password.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <a href="/onboarding/google" className="btn-primary py-2 text-sm">
            Connect Google
          </a>
          <button type="button" className="btn-secondary py-2 text-sm" aria-expanded={manual} onClick={() => setManual((m) => !m)}>
            Add listing without signing in
          </button>
        </div>
      </div>
      {manual && (
        <div className="mt-4 border-t border-marigold/30 pt-4">
          <p className="mb-3 text-sm text-slate">
            Pick your business on Google Maps or paste your review link. Review requests and your QR card will open your Google review
            page. To see the reviews themselves in this list, connect Google above.
          </p>
          {branches ? <GoogleListingManual branches={branches} onSaved={() => mutate()} /> : <p className="text-sm text-slate">Loading your branches…</p>}
        </div>
      )}
    </div>
  );
}
