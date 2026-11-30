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

/**
 * Loading indicator: five stars filling in one after another, like a rating being given.
 * Announced to screen readers through role="status"; with reduced motion the stars just show.
 */
export function StarLoader({ label = 'Loading', size = 22, className = '' }: { label?: string; size?: number; className?: string }) {
  return (
    <span role="status" aria-label={label} className={`inline-flex items-center gap-1 ${className}`}>
      {[0, 1, 2, 3, 4].map((i) => (
        <svg key={i} width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" className="star-load" style={{ animationDelay: `${i * 120}ms` }}>
          <path d="M12 2.5l2.9 6.1 6.6.8-4.9 4.6 1.3 6.6L12 17.3l-5.9 3.3 1.3-6.6-4.9-4.6 6.6-.8z" />
        </svg>
      ))}
    </span>
  );
}

/** Full-screen loading state (page shell, public pages). */
export function FullPageLoader({ label = 'Loading' }: { label?: string }) {
  return (
    <div className="grid min-h-dvh place-items-center">
      <StarLoader label={label} size={28} />
    </div>
  );
}

/** Loading state inside a page. */
export function PageLoader({ label = 'Loading' }: { label?: string }) {
  return (
    <div className="grid place-items-center py-20">
      <StarLoader label={label} />
    </div>
  );
}
