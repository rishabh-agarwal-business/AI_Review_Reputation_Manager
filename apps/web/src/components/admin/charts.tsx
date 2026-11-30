'use client';

import { ReactNode, useState } from 'react';
import { CountUp } from '@/components/ui';
import { delta } from './format';

/** One KPI: label, big number that counts up, and change vs the previous period. */
export function Kpi({
  label,
  value,
  format,
  previous,
  note,
  invert = false,
  accent = false,
}: {
  label: string;
  value: number;
  format?: (n: number) => string;
  previous?: number;
  note?: ReactNode;
  /** For costs: going down is good. */
  invert?: boolean;
  accent?: boolean;
}) {
  const d = previous !== undefined ? delta(value, previous) : null;
  const good = d && (invert ? d.dir === 'down' : d.dir === 'up');
  const bad = d && (invert ? d.dir === 'up' : d.dir === 'down');
  return (
    <div className={`panel p-3.5 sm:p-4 ${accent ? 'border-brand/30 bg-[linear-gradient(160deg,var(--color-brand-soft),var(--color-card)_70%)]' : ''}`}>
      <p className="text-sm font-semibold text-slate">{label}</p>
      <p className="mt-1 text-[1.6rem] font-bold leading-tight tabular-nums sm:text-[1.85rem]">
        <CountUp value={value} format={format} />
      </p>
      <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-sm text-slate">
        {d && d.label !== '–' && (
          <span className={`rounded-full px-1.5 text-xs font-bold ${good ? 'bg-leaf-soft text-leaf' : bad ? 'bg-chilli-soft text-chilli' : 'bg-paper text-slate'}`}>{d.label}</span>
        )}
        {note}
      </p>
    </div>
  );
}

export function Card({ title, hint, children, action, className = '' }: { title: string; hint?: string; children: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <section className={`panel flex min-w-0 flex-col p-4 sm:p-5 ${className}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-lg">{title}</h2>
          {hint && <p className="text-sm text-slate">{hint}</p>}
        </div>
        {action}
      </div>
      <div className="mt-4 min-w-0 flex-1">{children}</div>
    </section>
  );
}

type Series = { key: string; label: string; color: string };

/** Daily line chart with soft area fill and a hover readout. Values may be in any unit; `format` labels them. */
export function TrendChart<T extends { day: string }>({
  data,
  series,
  format = (v) => v.toLocaleString('en-IN'),
  height = 220,
}: {
  data: T[];
  series: Series[];
  format?: (v: number) => string;
  height?: number;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 640;
  const H = height;
  const pad = { l: 52, r: 16, t: 12, b: 28 };
  const vals = data.flatMap((d) => series.map((s) => Number((d as Record<string, unknown>)[s.key]) || 0));
  const max = Math.max(1, ...vals);
  const nice = niceMax(max);
  const x = (i: number) => pad.l + ((W - pad.l - pad.r) * i) / Math.max(1, data.length - 1);
  const y = (v: number) => pad.t + (H - pad.t - pad.b) * (1 - v / nice);
  const ticks = [0, nice / 2, nice];
  const label = (day: string) => new Date(`${day}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
  const every = Math.ceil(data.length / 6);
  const empty = vals.every((v) => v === 0);

  return (
    <div className="relative">
      <div className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">
        {series.map((s) => (
          <span key={s.key} className="inline-flex items-center gap-1.5 text-slate">
            <span className="inline-block size-2.5 rounded-full" style={{ background: s.color }} aria-hidden="true" />
            {s.label}
          </span>
        ))}
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={`${series.map((s) => s.label).join(', ')} per day`}>
        <defs>
          {series.map((s) => (
            <linearGradient key={s.key} id={`g-${s.key}`} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor={s.color} stopOpacity={0.22} />
              <stop offset="100%" stopColor={s.color} stopOpacity={0} />
            </linearGradient>
          ))}
        </defs>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} stroke="var(--color-line)" strokeDasharray={t ? '3 4' : undefined} />
            <text x={pad.l - 8} y={y(t) + 4} textAnchor="end" fontSize={12.5} fill="var(--color-slate)">
              {format(t)}
            </text>
          </g>
        ))}
        {series.map((s) => {
          const pts = data.map((d, i) => `${x(i)},${y(Number((d as Record<string, unknown>)[s.key]) || 0)}`);
          return (
            <g key={s.key}>
              <path d={`M${pts[0]} L${pts.join(' L')} L${x(data.length - 1)},${y(0)} L${x(0)},${y(0)} Z`} fill={`url(#g-${s.key})`} className="animate-[fadein_0.8s_ease-out_both]" />
              <polyline className="line-draw" pathLength={2000} points={pts.join(' ')} fill="none" stroke={s.color} strokeWidth={2.2} strokeLinejoin="round" strokeLinecap="round" />
            </g>
          );
        })}
        {data.map((d, i) =>
          i % every === 0 || i === data.length - 1 ? (
            <text key={d.day} x={x(i)} y={H - 6} textAnchor="middle" fontSize={12.5} fill="var(--color-slate)">
              {label(d.day)}
            </text>
          ) : null,
        )}
        {hover != null && (
          <g>
            <line x1={x(hover)} x2={x(hover)} y1={pad.t} y2={H - pad.b} stroke="var(--color-slate)" strokeOpacity={0.35} />
            {series.map((s) => (
              <circle key={s.key} cx={x(hover)} cy={y(Number((data[hover] as Record<string, unknown>)[s.key]) || 0)} r={4} fill={s.color} stroke="var(--color-card)" strokeWidth={2} />
            ))}
          </g>
        )}
        {data.map((d, i) => (
          <rect
            key={`h-${d.day}`}
            x={x(i) - (W - pad.l - pad.r) / data.length / 2}
            y={pad.t}
            width={(W - pad.l - pad.r) / data.length}
            height={H - pad.t - pad.b}
            fill="transparent"
            onMouseEnter={() => setHover(i)}
            onMouseLeave={() => setHover(null)}
            onTouchStart={() => setHover(i)}
          />
        ))}
      </svg>
      {hover != null && (
        <div className="pointer-events-none absolute top-8 right-2 rounded-[var(--radius-field)] border border-line bg-card px-3 py-2 text-sm shadow-[var(--shadow-lift)]">
          <p className="font-semibold">{label(data[hover]!.day)}</p>
          {series.map((s) => (
            <p key={s.key} className="flex items-center gap-2 tabular-nums">
              <span className="inline-block size-2 rounded-full" style={{ background: s.color }} aria-hidden="true" />
              {s.label}: <span className="font-semibold">{format(Number((data[hover] as Record<string, unknown>)[s.key]) || 0)}</span>
            </p>
          ))}
        </div>
      )}
      {empty && <p className="absolute inset-0 grid place-items-center text-sm text-slate">Nothing in this period yet.</p>}
    </div>
  );
}

function niceMax(v: number) {
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * p >= v) return m * p;
  return 10 * p;
}

/** Ranked horizontal bars (sources, pages, plans). */
export function BarList({ rows, format = (v) => v.toLocaleString('en-IN'), color = 'var(--chart-1)', empty = 'No data yet.' }: { rows: { label: ReactNode; value: number; sub?: ReactNode }[]; format?: (v: number) => string; color?: string; empty?: string }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  if (!rows.length) return <p className="text-sm text-slate">{empty}</p>;
  return (
    <ul className="space-y-2.5">
      {rows.map((r, i) => (
        <li key={i}>
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span className="min-w-0 truncate font-semibold">{r.label}</span>
            <span className="shrink-0 tabular-nums text-slate">
              {format(r.value)}
              {r.sub && <span className="ml-1.5">{r.sub}</span>}
            </span>
          </div>
          <div className="mt-1 h-2 overflow-hidden rounded-full bg-paper">
            <span className="bar-grow block h-full rounded-full" style={{ width: `${(r.value / max) * 100}%`, background: color, animationDelay: `${i * 40}ms` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

/** Funnel: each step's bar is relative to the first, with the step-to-step conversion. */
export function Funnel({ steps }: { steps: { label: string; value: number }[] }) {
  const first = Math.max(1, steps[0]?.value ?? 1);
  return (
    <ol className="space-y-3">
      {steps.map((s, i) => {
        const prev = i ? steps[i - 1]!.value : null;
        const rate = prev ? Math.round((s.value / prev) * 100) : null;
        return (
          <li key={s.label}>
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="font-semibold">{s.label}</span>
              <span className="tabular-nums">
                <span className="font-bold">{s.value.toLocaleString('en-IN')}</span>
                {rate != null && <span className="ml-2 text-slate">{rate}% of previous</span>}
              </span>
            </div>
            <div className="mt-1 h-3 overflow-hidden rounded-full bg-paper">
              <span
                className="bar-grow block h-full rounded-full"
                style={{ width: `${Math.max(2, (s.value / first) * 100)}%`, background: `color-mix(in srgb, var(--chart-1) ${100 - i * 14}%, var(--chart-2))`, animationDelay: `${i * 70}ms` }}
              />
            </div>
          </li>
        );
      })}
    </ol>
  );
}

/** Small 24-hour column chart (when visitors come). */
export function HourColumns({ data }: { data: { hour: number; views: number }[] }) {
  const max = Math.max(1, ...data.map((d) => d.views));
  return (
    <div>
      <div className="flex h-28 items-end gap-[3px]" role="img" aria-label="Page views by hour of day, India time">
        {data.map((d) => (
          <span
            key={d.hour}
            title={`${d.hour}:00 – ${d.views} views`}
            className="col-grow flex-1 rounded-t-[3px]"
            style={{ height: `${Math.max(3, (d.views / max) * 100)}%`, background: d.views ? 'var(--chart-1)' : 'var(--color-line)', animationDelay: `${d.hour * 15}ms` }}
          />
        ))}
      </div>
      <div className="mt-1 flex justify-between text-xs text-slate">
        <span>12am</span>
        <span>6am</span>
        <span>12pm</span>
        <span>6pm</span>
        <span>11pm</span>
      </div>
    </div>
  );
}
