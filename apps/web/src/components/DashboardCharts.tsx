'use client';

import { useState } from 'react';

// Same validated palette as WeeklyChart: blue = requests/volume, amber = ratings.
const BLUE = 'var(--chart-1)';
const AMBER = 'var(--chart-2)';
const fmtWeek = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });

/** Card wrapper: title, one line on how to read the chart, then the chart. */
export function ChartCard({ title, hint, children }: { title: string; hint: string; children: React.ReactNode }) {
  return (
    <section className="panel flex flex-col p-4 sm:p-5">
      <h2 className="text-lg">{title}</h2>
      <p className="text-sm text-slate">{hint}</p>
      <div className="mt-4 flex-1">{children}</div>
    </section>
  );
}

/** Average star rating of the reviews received each week. Weeks without reviews are left as gaps. */
export function RatingTrend({ data }: { data: { week: string; avgRating: number | null; reviews: number }[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 520;
  const H = 200;
  const pad = { l: 28, r: 24, t: 10, b: 26 };
  const x = (i: number) => pad.l + ((W - pad.l - pad.r) * i) / Math.max(1, data.length - 1);
  const y = (v: number) => pad.t + ((H - pad.t - pad.b) * (5 - v)) / 4; // 1★ bottom, 5★ top
  const points = data.map((d, i) => (d.avgRating == null ? null : { x: x(i), y: y(d.avgRating), i }));
  const segments: string[] = [];
  let cur: string[] = [];
  for (const p of points) {
    if (p) cur.push(`${p.x},${p.y}`);
    else if (cur.length) (segments.push(cur.join(' ')), (cur = []));
  }
  if (cur.length) segments.push(cur.join(' '));
  const hasData = points.some(Boolean);

  return (
    <div className="relative">
      {!hasData && <Overlay text="Your weekly average rating will appear here once reviews come in." />}
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Average star rating per week, last 12 weeks">
        {[1, 2, 3, 4, 5].map((v) => (
          <g key={v}>
            <line x1={pad.l} x2={W - pad.r} y1={y(v)} y2={y(v)} stroke="var(--color-line)" />
            <text x={pad.l - 8} y={y(v) + 4} textAnchor="end" fontSize={11} fill="var(--color-slate)">
              {v}★
            </text>
          </g>
        ))}
        {segments.map((pts) => (
          <polyline key={pts} className="line-draw" pathLength={2000} points={pts} fill="none" stroke={AMBER} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
        ))}
        {points.map((p) => p && <circle key={p.i} cx={p.x} cy={p.y} r={4} fill={AMBER} stroke="var(--color-card)" strokeWidth={2} />)}
        {data.map((d, i) => (
          <g key={d.week}>
            <rect
              x={x(i) - (W - pad.l - pad.r) / data.length / 2}
              y={pad.t}
              width={(W - pad.l - pad.r) / data.length}
              height={H - pad.t - pad.b}
              fill="transparent"
              onMouseEnter={() => setHover(i)}
              onMouseLeave={() => setHover(null)}
            />
            {i % 3 === (data.length - 1) % 3 && (
              <text x={x(i)} y={H - 6} textAnchor="middle" fontSize={11} fill="var(--color-slate)">
                {fmtWeek(d.week)}
              </text>
            )}
          </g>
        ))}
        {hover !== null && <line x1={x(hover)} x2={x(hover)} y1={pad.t} y2={H - pad.b} stroke="var(--color-slate)" strokeWidth={1} pointerEvents="none" />}
      </svg>
      {hover !== null && (
        <div
          className="pointer-events-none absolute top-0 rounded-[var(--radius-field)] border border-line bg-card px-3 py-2 text-sm shadow-lg"
          style={{ left: `clamp(0px, calc(${(x(hover) / W) * 100}% - 70px), calc(100% - 150px))` }}
        >
          <p className="font-semibold">Week of {fmtWeek(data[hover]!.week)}</p>
          <p>{data[hover]!.avgRating != null ? `Average ${data[hover]!.avgRating!.toFixed(1)}★ from ${data[hover]!.reviews} reviews` : 'No reviews'}</p>
        </div>
      )}
    </div>
  );
}

/** How many reviews got each star rating. Labelled bars, so no legend or axis is needed. */
export function StarBreakdown({ data }: { data: { stars: number; count: number }[] }) {
  const total = data.reduce((a, d) => a + d.count, 0);
  const max = Math.max(...data.map((d) => d.count));
  return (
    <>
    {!total && <p className="mb-3 text-sm text-slate">No reviews in this period yet.</p>}
    <ul className="space-y-2.5">
      {data.map((d) => (
        <li key={d.stars} className="grid grid-cols-[2.5rem_1fr_5.5rem] items-center gap-3 text-sm">
          <span className="font-semibold tabular-nums">{d.stars}★</span>
          <span className="h-3 overflow-hidden rounded-r bg-paper" aria-hidden="true">
            <span className="bar-grow block h-full rounded-r" style={{ width: `${max ? (d.count / max) * 100 : 0}%`, background: AMBER }} />
          </span>
          <span className="text-right tabular-nums text-slate">
            {d.count} {total > 0 && <span className="text-xs">({Math.round((d.count / total) * 100)}%)</span>}
          </span>
        </li>
      ))}
    </ul>
    </>
  );
}

/** Each step of the review page as a bar, with the share kept from the step before. */
export function FunnelBars({ steps }: { steps: { label: string; value: number }[] }) {
  const first = steps[0]?.value ?? 0;
  return (
    <>
    {!first && <p className="mb-3 text-sm text-slate">Nobody has opened your review page in this period yet. Send a request or put up the QR card.</p>}
    <ol className="space-y-3">
      {steps.map((s, i) => {
        const prev = i > 0 ? steps[i - 1]!.value : null;
        return (
          <li key={s.label} className="text-sm">
            <div className="flex justify-between">
              <span>{s.label}</span>
              <span className="tabular-nums">
                <strong>{s.value}</strong>
                {prev ? <span className="text-slate"> ({Math.round((s.value / prev) * 100)}% of previous)</span> : null}
              </span>
            </div>
            <span className="mt-1 block h-3 overflow-hidden rounded-r bg-paper" aria-hidden="true">
              <span className="bar-grow block h-full rounded-r" style={{ width: `${first ? (s.value / first) * 100 : 0}%`, background: BLUE }} />
            </span>
          </li>
        );
      })}
    </ol>
    </>
  );
}

/** Topics customers mention, split into mentions in negative reviews and the rest. */
export function TopicBars({ data }: { data: { topic: string; total: number; negative: number }[] }) {
  if (!data.length) {
    return (
      <div className="relative">
        <Overlay text="Topics like staff, wait time or price appear here once AI has read your reviews." />
        <ul className="space-y-2.5" aria-hidden="true">
          {[90, 70, 55, 40, 25].map((w) => (
            <li key={w} className="grid grid-cols-[6.5rem_1fr] items-center gap-3">
              <span className="h-3 w-16 rounded bg-paper" />
              <span className="h-3 rounded-r bg-paper" style={{ width: `${w}%` }} />
            </li>
          ))}
        </ul>
      </div>
    );
  }
  const max = Math.max(...data.map((d) => d.total));
  return (
    <>
      <ul className="mb-3 flex gap-4 text-xs text-slate" aria-label="Legend">
        <li className="flex items-center gap-1.5">
          <span className="inline-block size-2.5 rounded-sm" style={{ background: BLUE }} aria-hidden="true" />
          Positive or neutral
        </li>
        <li className="flex items-center gap-1.5">
          <span className="inline-block size-2.5 rounded-sm bg-chilli" aria-hidden="true" />
          Negative
        </li>
      </ul>
      <ul className="space-y-2.5">
        {data.map((d) => (
          <li key={d.topic} className="grid grid-cols-[6.5rem_1fr_4.5rem] items-center gap-3 text-sm">
            <span className="truncate capitalize">{d.topic.replace('_', ' ')}</span>
            <span className="flex h-3" style={{ width: `${(d.total / max) * 100}%` }} aria-hidden="true">
              <span className="h-full" style={{ flex: d.total - d.negative, background: BLUE }} />
              {d.negative > 0 && <span className="ml-0.5 h-full rounded-r bg-chilli" style={{ flex: d.negative }} />}
            </span>
            <span className="text-right tabular-nums text-slate">
              {d.total}
              {d.negative > 0 && <span className="text-chilli"> ({d.negative} bad)</span>}
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}

function Overlay({ text }: { text: string }) {
  return (
    <p className="absolute inset-0 z-10 grid place-items-center px-6 text-center text-sm text-slate">
      <span className="rounded-[var(--radius-field)] bg-card/90 px-3 py-2">{text}</span>
    </p>
  );
}
