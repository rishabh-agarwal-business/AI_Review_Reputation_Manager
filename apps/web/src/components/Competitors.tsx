'use client';

import Link from 'next/link';
import useSWR from 'swr';
import { Stars } from '@/components/Stars';
import { fetcher } from '@/lib/api';

interface Row {
  placeId: string;
  name: string;
  rating: number | null;
  reviewCount: number;
  distanceM: number;
  mapsUrl: string | null;
  isYou: boolean;
  rank: number;
  reviewsGained: number | null;
}
export type CompetitorData =
  | { state: 'no_key' }
  | { state: 'no_listing'; branch: { id: string; name: string } | null }
  | { state: 'error'; message: string }
  | {
      state: 'ok';
      branch: { id: string; name: string };
      placeType: string | null;
      radiusKm: number;
      takenAt: string;
      comparedTo: string | null;
      rows: Row[];
      you: { rank: number; of: number; rival: { name: string; reviewCount: number } | null; gap: number } | null;
      branches: { id: string; name: string }[];
    };

/** "dental_clinic" → "dental clinics"; unknown types fall back to "businesses like yours". */
export function kindLabel(type: string | null) {
  if (!type) return 'businesses like yours';
  const words = type.replace(/_/g, ' ');
  return words.endsWith('s') ? words : `${words}s`;
}

const km = (m: number) => (m < 950 ? `${Math.max(100, Math.round(m / 100) * 100)} m` : `${(m / 1000).toFixed(1)} km`);
const n = (v: number) => v.toLocaleString('en-IN');
const days = (from: string) => Math.max(1, Math.round((Date.now() - new Date(from).getTime()) / 86_400_000));

/** One line saying where the business stands, the way an owner would say it. */
export function standingLine(d: Extract<CompetitorData, { state: 'ok' }>) {
  const y = d.you;
  if (!y) return null;
  const kind = kindLabel(d.placeType);
  if (y.rank === 1) {
    return y.rival
      ? `You have the most Google reviews of ${y.of} ${kind} within ${d.radiusKm} km, ${n(-y.gap)} ahead of ${y.rival.name}.`
      : `No other ${kind} found within ${d.radiusKm} km.`;
  }
  return `You are #${y.rank} of ${y.of} ${kind} within ${d.radiusKm} km by Google reviews. ${y.rival!.name} has ${n(y.gap)} more than you.`;
}

/** Why there is nothing to compare yet, with the step that fixes it. */
function NotReady({ d }: { d: Exclude<CompetitorData, { state: 'ok' }> }) {
  if (d.state === 'no_listing') {
    return (
      <p className="text-slate">
        Add your Google listing{d.branch ? ` for ${d.branch.name}` : ''} first, so we know where you are on Google Maps.{' '}
        <Link href="/dashboard/branches" className="font-semibold text-brand-ink underline underline-offset-4">
          Add Google listing
        </Link>
      </p>
    );
  }
  if (d.state === 'no_key') return <p className="text-slate">Competitor comparison isn’t switched on for Rating Badhao yet. It will appear here soon.</p>;
  return (
    <p className="text-slate" role="alert">
      Couldn’t load competitors from Google Maps right now: {d.message}
    </p>
  );
}

/** Home page card: rank, the gap, and the top three. */
export function StandingCard() {
  const { data } = useSWR<CompetitorData>('/competitors', fetcher, { revalidateOnFocus: false });
  if (!data || data.state === 'no_key') return null;
  return (
    <section aria-labelledby="stand-h" className="panel p-4 sm:p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="stand-h" className="text-lg">
          Where you stand nearby
        </h2>
        {data.state === 'ok' && (
          <Link href="/dashboard/competitors" className="text-sm font-semibold text-brand-ink underline-offset-4 hover:underline">
            See all {data.rows.length} ›
          </Link>
        )}
      </div>
      {data.state !== 'ok' ? (
        <div className="mt-2 text-sm">
          <NotReady d={data} />
        </div>
      ) : (
        <>
          <p className="mt-1 text-sm text-slate">{standingLine(data)}</p>
          <ol className="mt-4 space-y-2">
            {data.rows.slice(0, 3).concat(data.rows.slice(0, 3).some((r) => r.isYou) ? [] : data.rows.filter((r) => r.isYou)).map((r) => (
              <li key={r.placeId} className={`flex items-center gap-3 rounded-[var(--radius-field)] px-3 py-2 ${r.isYou ? 'bg-brand-soft font-semibold' : 'bg-paper'}`}>
                <span className="w-6 text-sm tabular-nums text-slate">#{r.rank}</span>
                <span className="min-w-0 flex-1 truncate">{r.isYou ? `${r.name} (you)` : r.name}</span>
                <span className="text-sm tabular-nums">{r.rating?.toFixed(1) ?? '–'} ★</span>
                <span className="w-24 text-right text-sm tabular-nums">{n(r.reviewCount)} reviews</span>
              </li>
            ))}
          </ol>
        </>
      )}
    </section>
  );
}

/** The full comparison, for the Competitors page. */
export function CompetitorsTable({ location, onLocation }: { location?: string; onLocation: (id: string) => void }) {
  const { data } = useSWR<CompetitorData>(`/competitors${location ? `?location=${location}` : ''}`, fetcher, { revalidateOnFocus: false });
  if (!data) return <div className="skeleton h-80" />;
  if (data.state !== 'ok') {
    return (
      <div className="panel p-5">
        <NotReady d={data} />
      </div>
    );
  }
  const max = Math.max(...data.rows.map((r) => r.reviewCount), 1);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-2xl text-lg font-semibold">{standingLine(data)}</p>
        {data.branches.length > 1 && (
          <label className="flex items-center gap-2 text-sm">
            <span className="text-slate">Branch</span>
            <select className="field py-1.5" value={data.branch.id} onChange={(e) => onLocation(e.target.value)}>
              {data.branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      <div className="panel overflow-x-auto">
        <table className="w-full min-w-[640px] text-left">
          <thead className="text-sm text-slate">
            <tr>
              <th className="p-3 font-semibold">#</th>
              <th className="p-3 font-semibold">Business</th>
              <th className="p-3 font-semibold">Rating</th>
              <th className="w-[30%] p-3 font-semibold">Google reviews</th>
              <th className="p-3 text-right font-semibold">{data.comparedTo ? `Gained in ${days(data.comparedTo)} days` : 'Gained'}</th>
              <th className="p-3 text-right font-semibold">Distance</th>
            </tr>
          </thead>
          <tbody>
            {data.rows.map((r) => (
              <tr key={r.placeId} className={`border-t border-line ${r.isYou ? 'bg-brand-soft' : ''}`}>
                <td className="p-3 tabular-nums text-slate">{r.rank}</td>
                <td className="p-3">
                  {r.mapsUrl ? (
                    <a href={r.mapsUrl} target="_blank" rel="noreferrer" className={`hover:underline ${r.isYou ? 'font-bold' : 'font-semibold'}`}>
                      {r.name}
                    </a>
                  ) : (
                    <span className="font-semibold">{r.name}</span>
                  )}
                  {r.isYou && <span className="ml-2 rounded-full bg-brand px-2 py-0.5 text-xs font-bold text-on-brand">You</span>}
                </td>
                <td className="p-3">
                  {r.rating != null ? (
                    <span className="flex items-center gap-1.5 tabular-nums">
                      {r.rating.toFixed(1)} <Stars value={r.rating} size={14} />
                    </span>
                  ) : (
                    '–'
                  )}
                </td>
                <td className="p-3">
                  <div className="flex items-center gap-2">
                    <div className="h-2 flex-1 overflow-hidden rounded-full bg-paper" aria-hidden="true">
                      <div className={`h-full rounded-full ${r.isYou ? 'bg-brand' : 'bg-slate/40'}`} style={{ width: `${(r.reviewCount / max) * 100}%` }} />
                    </div>
                    <span className="w-14 text-right tabular-nums">{n(r.reviewCount)}</span>
                  </div>
                </td>
                <td className={`p-3 text-right tabular-nums ${r.reviewsGained && r.reviewsGained > 0 ? 'text-leaf' : 'text-slate'}`}>
                  {r.reviewsGained == null ? '–' : r.reviewsGained > 0 ? `+${n(r.reviewsGained)}` : n(r.reviewsGained)}
                </td>
                <td className="p-3 text-right text-sm tabular-nums text-slate">{r.isYou ? '–' : km(r.distanceM)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-sm text-slate">
        From Google Maps, updated once a day (last on{' '}
        {new Date(data.takenAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}).{' '}
        {data.comparedTo ? 'Gained shows new reviews since the earlier check.' : '“Gained” starts filling in after a few days of checks.'}
      </p>
    </div>
  );
}
