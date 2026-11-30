'use client';

import { useState } from 'react';

interface Point {
  week: string;
  requests: number;
  reviews: number;
}

// Validated two-series palette (dataviz validator: lightness, chroma, CVD and contrast all pass on white).
const SERIES = [
  { key: 'requests', label: 'Requests sent', color: 'var(--chart-1)' },
  { key: 'reviews', label: 'Google reviews received', color: 'var(--chart-2)' },
] as const;

const fmtWeek = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });

/** Grouped weekly bars on one count axis, with legend, hover tooltip and a table view. */
export function WeeklyChart({ data }: { data: Point[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const [table, setTable] = useState(false);
  const W = 640;
  const H = 220;
  const pad = { l: 32, r: 8, t: 12, b: 28 };
  const max = Math.max(4, ...data.flatMap((d) => [d.requests, d.reviews]));
  const step = niceStep(max);
  const top = Math.ceil(max / step) * step;
  const band = (W - pad.l - pad.r) / data.length;
  const barW = Math.min(14, (band - 10) / 2);
  const y = (v: number) => pad.t + (H - pad.t - pad.b) * (1 - v / top);
  const ticks = Array.from({ length: Math.floor(top / step) + 1 }, (_, i) => i * step);

  return (
    <figure>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <ul className="flex flex-wrap gap-4 text-sm" aria-label="Legend">
          {SERIES.map((s) => (
            <li key={s.key} className="flex items-center gap-2">
              <span className="inline-block size-3 rounded-sm" style={{ background: s.color }} aria-hidden="true" />
              {s.label}
            </li>
          ))}
        </ul>
        <button className="btn-ghost text-sm" onClick={() => setTable((t) => !t)} aria-pressed={table}>
          {table ? 'Show chart' : 'Show table'}
        </button>
      </div>

      {table ? (
        <table className="mt-3 w-full text-sm">
          <thead>
            <tr className="text-left text-slate">
              <th className="py-1 font-semibold">Week of</th>
              <th className="py-1 text-right font-semibold">Requests sent</th>
              <th className="py-1 text-right font-semibold">Reviews received</th>
            </tr>
          </thead>
          <tbody>
            {data.map((d) => (
              <tr key={d.week} className="border-t border-line">
                <td className="py-1">{fmtWeek(d.week)}</td>
                <td className="py-1 text-right tabular-nums">{d.requests}</td>
                <td className="py-1 text-right tabular-nums">{d.reviews}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <div className="relative mt-3">
          <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Weekly review requests sent and Google reviews received, last 12 weeks">
            {ticks.map((t) => (
              <g key={t}>
                <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} stroke="var(--color-line)" strokeWidth={1} />
                <text x={pad.l - 6} y={y(t) + 4} textAnchor="end" fontSize={11} fill="var(--color-slate)">
                  {t}
                </text>
              </g>
            ))}
            {data.map((d, i) => {
              const cx = pad.l + band * i + band / 2;
              return (
                <g key={d.week} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
                  <rect x={pad.l + band * i} y={pad.t} width={band} height={H - pad.t - pad.b} fill={hover === i ? 'var(--color-paper)' : 'transparent'} />
                  {SERIES.map((s, j) => {
                    const v = d[s.key];
                    const x = cx + (j === 0 ? -barW - 1 : 1);
                    const h = y(0) - y(v);
                    return v > 0 ? <path key={s.key} className="col-grow" style={{ animationDelay: `${i * 25}ms` }} d={roundedTop(x, y(v), barW, h, Math.min(4, h))} fill={s.color} /> : null;
                  })}
                  {(i % 2 === data.length % 2 || data.length <= 6) && (
                    <text x={cx} y={H - 8} textAnchor="middle" fontSize={11} fill="var(--color-slate)">
                      {fmtWeek(d.week)}
                    </text>
                  )}
                </g>
              );
            })}
          </svg>
          {hover !== null && (
            <div
              className="pointer-events-none absolute top-0 rounded-[var(--radius-field)] border border-line bg-card px-3 py-2 text-sm shadow-lg"
              style={{ left: `clamp(0px, calc(${((pad.l + band * hover + band / 2) / W) * 100}% - 80px), calc(100% - 170px))` }}
              role="status"
            >
              <p className="font-semibold">Week of {fmtWeek(data[hover]!.week)}</p>
              {SERIES.map((s) => (
                <p key={s.key} className="flex items-center gap-2">
                  <span className="inline-block size-2.5 rounded-sm" style={{ background: s.color }} aria-hidden="true" />
                  {s.label}: <strong className="tabular-nums">{data[hover]![s.key]}</strong>
                </p>
              ))}
            </div>
          )}
        </div>
      )}
    </figure>
  );
}

function niceStep(max: number) {
  const raw = max / 4;
  const mag = 10 ** Math.floor(Math.log10(raw));
  return [1, 2, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw;
}

/** Bar with rounded data-end, square at the baseline. */
function roundedTop(x: number, y: number, w: number, h: number, r: number) {
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
}
