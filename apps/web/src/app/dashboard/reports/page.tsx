'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import useSWR from 'swr';
import { Pager } from '@/components/Pager';
import { Trends } from '@/components/Trends';
import { api, ApiError, fetcher } from '@/lib/api';

interface ReportStats {
  reviews: number;
  average: number | null;
  distribution: number[];
  replied: number;
  medianReplyHours: number | null;
  previous: { reviews: number; average: number | null };
  requestsSent: number;
  wentToGoogle: number;
  privateFeedback: number;
  topics: { topic: string; positive: number; negative: number }[];
  staff: { name: string; mentions: number }[];
  branches: { name: string; reviews: number; average: number | null }[];
}
interface Report {
  month: string;
  label: string;
  stats: ReportStats;
  summary: { headline: string; wins: string[]; fixes: string[]; staffShoutout: string | null };
  sentAt: string | null;
  updatedAt: string;
}
interface ListRow {
  month: string;
  headline: string;
  reviews: number;
  average: number | null;
}

const label = (m: string) => {
  const [y, mo] = m.split('-').map(Number) as [number, number];
  return new Date(Date.UTC(y, mo - 1, 15)).toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' });
};

/** "YYYY-MM" in India time, offset by `delta` months. */
function istMonth(delta = 0) {
  const ist = new Date(Date.now() + 330 * 60_000);
  const d = new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth() + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

function Reports() {
  const router = useRouter();
  const params = useSearchParams();
  const [page, setPage] = useState(1);
  const { data: list, mutate: reloadList, error: listError } = useSWR<{ items: ListRow[]; total: number; pageSize: number; enabled: boolean }>(
    `/reports?page=${page}`,
    fetcher,
  );
  const month = params.get('month') ?? list?.items[0]?.month ?? null;
  const { data: report, mutate: reloadReport, error } = useSWR<Report>(month ? `/reports/${month}` : null, fetcher, {
    shouldRetryOnError: false,
  });
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  async function build(m: string) {
    setBusy(m);
    setMsg(null);
    try {
      await api('/reports/generate', { body: { month: m } });
      await reloadList();
      router.replace(`/dashboard/reports?month=${m}`);
      await reloadReport();
    } catch (e) {
      setMsg(e instanceof ApiError ? e.message : 'Couldn’t build the report. Try again.');
    } finally {
      setBusy(null);
    }
  }

  const last = istMonth(-1);
  const current = istMonth(0);

  return (
    <div className="max-w-5xl">
      <div className="flex flex-wrap items-end justify-between gap-4 print:hidden">
        <div>
          <h1 className="text-3xl">Monthly reports</h1>
          <p className="mt-1 max-w-prose text-slate">
            On the 1st of every month you get last month’s numbers and a short AI summary on WhatsApp: what customers liked and what to fix.
          </p>
        </div>
        {list?.enabled && (
          <div className="flex flex-wrap gap-2">
            <button className="btn-secondary py-2 text-sm" onClick={() => build(current)} disabled={!!busy}>
              {busy === current ? 'Building…' : 'This month so far'}
            </button>
            <button className="btn-primary py-2 text-sm" onClick={() => build(last)} disabled={!!busy}>
              {busy === last ? 'Building…' : `Build ${label(last)}`}
            </button>
          </div>
        )}
      </div>
      {msg && (
        <p role="alert" className="mt-4 rounded-[var(--radius-field)] bg-chilli-soft px-4 py-3 text-chilli">
          {msg}
        </p>
      )}

      {list && !list.enabled && (
        <div className="mt-6 flex flex-wrap items-center justify-between gap-4 rounded-[var(--radius-panel)] border border-marigold/40 bg-marigold-soft px-5 py-4">
          <p className="max-w-prose">Monthly AI reports come with the Growth and Multi-branch plans. Past reports stay readable here.</p>
          <Link href="/dashboard/billing" className="btn-primary py-2 text-sm">
            See plans
          </Link>
        </div>
      )}

      <div className="mt-8 grid gap-8 lg:grid-cols-[15rem_1fr]">
        <aside className="print:hidden" aria-label="Report months">
          {listError && !list ? (
            <p className="text-chilli">Couldn’t load your reports. Refresh the page to try again.</p>
          ) : !list ? (
            <div className="skeleton h-40" />
          ) : list.items.length === 0 ? (
            <p className="text-slate">No reports yet. {list.enabled ? 'Build one above, or wait for the 1st.' : ''}</p>
          ) : (
            <>
              <ul className="panel divide-y divide-line overflow-hidden">
                {list.items.map((r) => (
                  <li key={r.month}>
                    <Link
                      href={`/dashboard/reports?month=${r.month}`}
                      aria-current={r.month === month ? 'page' : undefined}
                      className={`block px-4 py-3 ${r.month === month ? 'bg-paper' : 'hover:bg-paper'}`}
                    >
                      <span className="flex items-center justify-between gap-2">
                        <span className="font-semibold">{label(r.month)}</span>
                        {r.month === current && <span className="text-xs text-slate">so far</span>}
                      </span>
                      <span className="text-sm text-slate">
                        {r.reviews} reviews{r.average != null ? `, ${r.average.toFixed(1)}★` : ''}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
              <Pager page={page} pageSize={list.pageSize} total={list.total} onPage={setPage} noun="months" />
            </>
          )}
        </aside>

        <section aria-live="polite">
          {error ? <p className="text-slate">There’s no report for this month yet.</p> : report ? <ReportView r={report} /> : month ? <div className="skeleton h-96" /> : null}
        </section>
      </div>
    </div>
  );
}

function Delta({ now, before, unit = '' }: { now: number | null; before: number | null; unit?: string }) {
  if (now == null || before == null || before === 0) return null;
  const d = Math.round((now - before) * 10) / 10;
  if (d === 0) return <span className="text-sm text-slate">same as last month</span>;
  return (
    <span className={`text-sm font-semibold ${d > 0 ? 'text-leaf' : 'text-chilli'}`}>
      {d > 0 ? '▲' : '▼'} {Math.abs(d)}
      {unit} vs last month
    </span>
  );
}

function ReportView({ r }: { r: Report }) {
  const s = r.stats;
  const replyRate = s.reviews ? Math.round((s.replied / s.reviews) * 100) : null;
  const conv = s.requestsSent ? Math.round((s.wentToGoogle / s.requestsSent) * 100) : null;
  const maxTopic = Math.max(1, ...s.topics.map((t) => t.positive + t.negative));

  return (
    <article className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-sm text-slate">{r.label}</p>
          <h2 className="mt-1 max-w-[30ch] text-2xl leading-snug sm:text-3xl">{r.summary.headline}</h2>
        </div>
        <button className="btn-secondary py-1.5 text-sm print:hidden" onClick={() => window.print()}>
          Print or save PDF
        </button>
      </header>

      <dl className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <div className="panel p-4">
          <dt className="text-sm text-slate">New reviews</dt>
          <dd className="text-3xl font-bold tabular-nums">{s.reviews}</dd>
          <Delta now={s.reviews} before={s.previous.reviews} />
        </div>
        <div className="panel p-4">
          <dt className="text-sm text-slate">Average rating</dt>
          <dd className="text-3xl font-bold tabular-nums">
            {s.average?.toFixed(1) ?? '–'}
            <span className="ml-1 text-xl text-marigold">★</span>
          </dd>
          <Delta now={s.average} before={s.previous.average} unit="★" />
        </div>
        <div className="panel p-4">
          <dt className="text-sm text-slate">Replied to</dt>
          <dd className="text-3xl font-bold tabular-nums">{replyRate == null ? '–' : `${replyRate}%`}</dd>
          {s.medianReplyHours != null && (
            <span className="text-sm text-slate">
              usually within {s.medianReplyHours < 1 ? 'an hour' : s.medianReplyHours < 48 ? `${Math.round(s.medianReplyHours)} h` : `${Math.round(s.medianReplyHours / 24)} days`}
            </span>
          )}
        </div>
        <div className="panel p-4">
          <dt className="text-sm text-slate">Requests sent</dt>
          <dd className="text-3xl font-bold tabular-nums">{s.requestsSent}</dd>
          <span className="text-sm text-slate">
            {conv != null ? `${conv}% went to Google` : 'none this month'}
            {s.privateFeedback ? `, ${s.privateFeedback} private` : ''}
          </span>
        </div>
      </dl>

      <div className="grid gap-4 xl:grid-cols-2">
        <div className="panel p-4 sm:p-5">
          <h3 className="flex items-center gap-2 text-lg">
            <span className="size-2 rounded-full bg-leaf" aria-hidden="true" />
            What customers liked
          </h3>
          {r.summary.wins.length ? (
            <ul className="mt-3 space-y-2">
              {r.summary.wins.map((w) => (
                <li key={w}>{w}</li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-slate">Not enough written reviews to tell yet.</p>
          )}
          {r.summary.staffShoutout && <p className="mt-4 rounded-[var(--radius-field)] bg-leaf-soft px-3 py-2 text-sm">{r.summary.staffShoutout}</p>}
        </div>
        <div className="panel p-4 sm:p-5">
          <h3 className="flex items-center gap-2 text-lg">
            <span className="size-2 rounded-full bg-chilli" aria-hidden="true" />
            What to fix
          </h3>
          {r.summary.fixes.length ? (
            <ul className="mt-3 space-y-2">
              {r.summary.fixes.map((f) => (
                <li key={f}>{f}</li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-slate">No repeated complaints this month.</p>
          )}
        </div>
      </div>

      {s.topics.length > 0 && (
        <div className="panel p-4 sm:p-5">
          <h3 className="text-lg">What reviews talked about</h3>
          <p className="text-sm text-slate">
            <span className="mr-3 inline-flex items-center gap-1.5">
              <span className="size-2.5 rounded-sm bg-leaf" aria-hidden="true" /> praised
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2.5 rounded-sm bg-chilli" aria-hidden="true" /> complained about
            </span>
          </p>
          <ul className="mt-4 space-y-2.5">
            {s.topics.map((t) => (
              <li key={t.topic} className="grid grid-cols-[7.5rem_1fr_4.5rem] items-center gap-3 text-sm">
                <span className="truncate capitalize">{t.topic}</span>
                <span className="flex h-2.5 overflow-hidden rounded-full bg-line">
                  <span className="bg-leaf" style={{ width: `${(t.positive / maxTopic) * 100}%` }} />
                  <span className="bg-chilli" style={{ width: `${(t.negative / maxTopic) * 100}%` }} />
                </span>
                <span className="text-right text-slate tabular-nums">
                  {t.positive} / {t.negative}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {s.branches.length > 1 && (
        <div className="panel overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-slate">
              <tr>
                <th className="p-3 font-semibold">Branch</th>
                <th className="p-3 text-right font-semibold">Reviews</th>
                <th className="p-3 text-right font-semibold">Average</th>
              </tr>
            </thead>
            <tbody>
              {[...s.branches]
                .sort((a, b) => b.reviews - a.reviews)
                .map((b) => (
                  <tr key={b.name} className="border-t border-line">
                    <td className="p-3 font-semibold">{b.name}</td>
                    <td className="p-3 text-right tabular-nums">{b.reviews}</td>
                    <td className="p-3 text-right tabular-nums">{b.average?.toFixed(1) ?? '–'}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      )}

      <p className="text-sm text-slate">
        Summary written by AI from your reviews and numbers.{' '}
        {r.sentAt ? `Sent on WhatsApp ${new Date(r.sentAt).toLocaleDateString('en-IN')}.` : ''}
      </p>
    </article>
  );
}

export default function ReportsPage() {
  return (
    <div className="max-w-5xl space-y-12">
      <Suspense>
        <Reports />
      </Suspense>
      <Trends />
    </div>
  );
}
