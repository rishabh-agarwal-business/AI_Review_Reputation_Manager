'use client';

import { useEffect, useRef, useState } from 'react';

const reduceMotion = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** A number that counts up to its value when it first appears or changes. */
export function CountUp({ value, format = (n) => Math.round(n).toLocaleString('en-IN'), duration = 700 }: { value: number; format?: (n: number) => string; duration?: number }) {
  const [shown, setShown] = useState(value);
  const from = useRef(0);
  useEffect(() => {
    if (reduceMotion()) {
      setShown(value);
      return;
    }
    const start = performance.now();
    const a = from.current;
    let raf = 0;
    const tick = (t: number) => {
      const p = Math.min(1, (t - start) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      setShown(a + (value - a) * eased);
      if (p < 1) raf = requestAnimationFrame(tick);
      else from.current = value;
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, duration]);
  return <>{format(shown)}</>;
}

/** Placeholder blocks shaped like a page while its data loads. */
export function PageSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div className="space-y-4" role="status" aria-label="Loading">
      <div className="skeleton h-9 w-56" />
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="skeleton h-28" />
        <div className="skeleton h-28" />
        <div className="skeleton h-28" />
      </div>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="skeleton h-40" />
      ))}
    </div>
  );
}

/** Pill-shaped choice between a few options (periods, filters). */
export function Segmented<T extends string | number>({
  value,
  onChange,
  options,
  label,
  size = 'md',
}: {
  value: T;
  onChange: (v: T) => void;
  options: readonly (readonly [T, string])[];
  label: string;
  size?: 'sm' | 'md';
}) {
  return (
    <div className="inline-flex max-w-full overflow-x-auto rounded-full border border-line bg-card p-1 shadow-[var(--shadow-card)]" role="group" aria-label={label}>
      {options.map(([v, l]) => (
        <button
          key={String(v)}
          type="button"
          onClick={() => onChange(v)}
          aria-pressed={value === v}
          className={`shrink-0 whitespace-nowrap rounded-full font-semibold transition-colors duration-200 ${size === 'sm' ? 'px-2.5 py-0.5 text-xs' : 'px-3 py-1 text-sm'} ${
            value === v ? 'bg-brand text-on-brand shadow-sm' : 'text-slate hover:text-brand-ink'
          }`}
        >
          {l}
        </button>
      ))}
    </div>
  );
}
