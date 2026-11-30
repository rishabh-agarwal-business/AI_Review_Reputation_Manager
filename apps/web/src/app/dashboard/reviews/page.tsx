'use client';

import { useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import useSWR from 'swr';
import { Pager } from '@/components/Pager';
import { ReviewCard, ReviewItem } from '@/components/ReviewCard';
import { Stars } from '@/components/Stars';
import { api, fetcher } from '@/lib/api';
import { timeAgo } from '@/lib/labels';

export interface ReviewSummary {
  total: number;
  average: number | null;
  unreplied: number;
  unrepliedNegative: number;
  last30: number;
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

const FILTERS = [
  { key: 'todo', label: 'Needs a reply', qs: 'replied=false' },
  { key: 'bad', label: '1–2 stars', qs: 'maxRating=2' },
  { key: 'all', label: 'All reviews', qs: '' },
] as const;

function Inbox() {
  const params = useSearchParams();
  const focusId = params.get('id');
  const [filter, setFilter] = useState<(typeof FILTERS)[number]['key']>(focusId ? 'all' : 'todo');
  const [branch, setBranch] = useState('');
  const [page, setPage] = useState(1);
  const [syncing, setSyncing] = useState(false);
  const { data: summary, mutate: reloadSummary } = useSWR<ReviewSummary>('/reviews/summary', fetcher);
  const qs = [
    FILTERS.find((f) => f.key === filter)!.qs,
    branch && `locationId=${branch}`,
    focusId && `id=${focusId}`,
    `page=${page}`,
  ]
    .filter(Boolean)
    .join('&');
  const { data, mutate } = useSWR<{ items: ReviewItem[]; total: number; pageSize: number }>(`/reviews?${qs}`, fetcher);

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

  return (
    <div className="max-w-3xl">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl">Reviews</h1>
          {summary?.average != null && (
            <p className="mt-1 flex items-center gap-2 text-slate">
              <Stars value={summary.average} size={18} />
              <span>
                <strong className="text-ink">{summary.average.toFixed(1)}</strong> from {summary.total} reviews, {summary.last30} in the last 30 days
              </span>
            </p>
          )}
        </div>
        {linked.length > 0 && (
          <div className="text-right text-sm">
            <button className="btn-secondary py-1.5 text-sm" onClick={syncNow} disabled={syncing}>
              {syncing ? 'Checking Google…' : 'Check for new reviews'}
            </button>
            <p className="mt-1 text-slate">{lastSync ? `Updated ${timeAgo(lastSync)}` : 'First sync pending'}</p>
          </div>
        )}
      </div>

      {summary && linked.length === 0 && (
        <p className="mt-6 rounded-[var(--radius-field)] bg-marigold-soft px-4 py-3">
          Connect your Google Business Profile and link a branch to see and reply to your Google reviews here.{' '}
          <a href="/onboarding/google" className="font-semibold underline underline-offset-4">
            Connect Google
          </a>
        </p>
      )}
      {syncError && (
        <p role="alert" className="mt-4 rounded-[var(--radius-field)] bg-chilli-soft px-4 py-3 text-chilli">
          Google sync problem: {syncError}
        </p>
      )}

      <div className="mt-6 flex flex-wrap items-center gap-2">
        <div className="flex gap-2" role="tablist" aria-label="Filter reviews">
          {FILTERS.map((f) => (
            <button
              key={f.key}
              role="tab"
              aria-selected={filter === f.key}
              onClick={() => {
                setFilter(f.key);
                setPage(1);
              }}
              className={`rounded-full px-3 py-1 text-sm font-semibold ${filter === f.key ? 'bg-ink text-white' : 'border border-line bg-card text-slate'}`}
            >
              {f.label}
              {f.key === 'todo' && summary ? ` (${summary.unreplied})` : ''}
            </button>
          ))}
        </div>
        {(summary?.locations.length ?? 0) > 1 && (
          <select className="field ml-auto w-auto py-1.5 text-sm" value={branch} onChange={(e) => setBranch(e.target.value)} aria-label="Branch">
            <option value="">All branches</option>
            {summary!.locations.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </select>
        )}
      </div>

      <div className="mt-4 space-y-3">
        {!data ? (
          <p className="text-slate">Loading…</p>
        ) : data.items.length === 0 ? (
          <p className="text-slate">{filter === 'todo' ? 'Every review has a reply. Nice work.' : 'No reviews here yet.'}</p>
        ) : (
          data.items.map((r) => (
            <ReviewCard
              key={r.id}
              review={r}
              showBranch={(summary?.locations.length ?? 0) > 1}
              onChange={() => {
                void mutate();
                void reloadSummary();
              }}
            />
          ))
        )}
      </div>
      {data && <Pager page={page} pageSize={data.pageSize} total={data.total} onPage={setPage} />}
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
