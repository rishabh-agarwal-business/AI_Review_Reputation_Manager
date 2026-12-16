'use client';

import { useState } from 'react';
import useSWR from 'swr';
import { Chip } from '@/components/Chip';
import { Pager } from '@/components/Pager';
import { Stars } from '@/components/Stars';
import { api, fetcher } from '@/lib/api';
import { formatPhone, timeAgo } from '@/lib/labels';
import { StarLoader } from '@/components/ui';

interface FeedbackRow {
  id: string;
  rating: number;
  message: string;
  customerName: string | null;
  customerPhone: string | null;
  status: 'new' | 'resolved';
  resolvedNote: string | null;
  createdAt: string;
  locationName: string;
}

export default function FeedbackPage() {
  const [status, setStatus] = useState<'new' | 'resolved' | ''>('new');
  const [page, setPage] = useState(1);
  const { data, mutate } = useSWR<{ items: FeedbackRow[]; total: number; pageSize: number }>(
    `/feedback?page=${page}${status ? `&status=${status}` : ''}`,
    fetcher,
  );

  async function setResolved(f: FeedbackRow, resolved: boolean) {
    const note = resolved ? (window.prompt('What did you do? (optional)') ?? undefined) : undefined;
    await api(`/feedback/${f.id}`, { method: 'PATCH', body: { status: resolved ? 'resolved' : 'new', ...(note ? { resolvedNote: note } : {}) } });
    await mutate();
  }

  return (
    <div className="max-w-3xl">
      <h1 className="text-3xl">Private feedback</h1>
      <p className="mt-1 text-slate">Messages customers sent you directly from your review page. Anyone can also post on Google; call them back while it’s fresh.</p>

      <div className="mt-6 flex gap-2" role="tablist" aria-label="Filter">
        {(
          [
            ['new', 'Needs action'],
            ['resolved', 'Resolved'],
            ['', 'All'],
          ] as const
        ).map(([v, l]) => (
          <button
            key={v}
            role="tab"
            aria-selected={status === v}
            onClick={() => {
              setStatus(v);
              setPage(1);
            }}
            className={`rounded-full px-3 py-1 text-sm font-semibold ${status === v ? 'bg-brand text-on-brand shadow-sm' : 'border border-line bg-card text-slate'}`}
          >
            {l}
          </button>
        ))}
      </div>

      {!data ? (
        <div className="mt-6"><StarLoader /></div>
      ) : data.items.length === 0 ? (
        <p className="mt-4 text-slate">{status === 'new' ? 'Nothing waiting. Good going.' : 'No feedback here yet.'}</p>
      ) : (
        <ul className="mt-4 space-y-3">
          {data.items.map((f) => (
            <li key={f.id} className="panel p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-3">
                  <Stars value={f.rating} size={16} />
                  <span className="font-semibold">{f.customerName ?? 'Anonymous'}</span>
                </div>
                <span className="text-sm text-slate">
                  {f.locationName}, {timeAgo(f.createdAt)}
                </span>
              </div>
              <p className="mt-2 whitespace-pre-line">{f.message}</p>
              {f.resolvedNote && <p className="mt-2 border-l-2 border-leaf pl-3 text-sm text-slate">{f.resolvedNote}</p>}
              <div className="mt-3 flex flex-wrap items-center gap-2">
                {f.customerPhone && (
                  <>
                    <a className="btn-secondary py-1.5 text-sm" href={`tel:+${f.customerPhone}`}>
                      Call {formatPhone(f.customerPhone)}
                    </a>
                    <a className="btn-secondary py-1.5 text-sm" href={`https://wa.me/${f.customerPhone}`} target="_blank" rel="noreferrer">
                      WhatsApp
                    </a>
                  </>
                )}
                {f.status === 'new' ? (
                  <button className="btn-ghost text-sm" onClick={() => setResolved(f, true)}>
                    Mark resolved
                  </button>
                ) : (
                  <>
                    <Chip tone="good">Resolved</Chip>
                    <button className="btn-ghost text-sm" onClick={() => setResolved(f, false)}>
                      Reopen
                    </button>
                  </>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {data && <Pager page={page} pageSize={data.pageSize} total={data.total} onPage={setPage} noun="messages" />}
    </div>
  );
}
