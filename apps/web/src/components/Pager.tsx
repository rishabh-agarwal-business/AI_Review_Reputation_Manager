/** Page numbers to show: first, last, and a window around the current page, with gaps as null. */
export function pageWindow(page: number, pages: number, around = 1): (number | null)[] {
  const keep = new Set([1, pages]);
  for (let p = page - around; p <= page + around; p++) if (p >= 1 && p <= pages) keep.add(p);
  const sorted = [...keep].sort((a, b) => a - b);
  const out: (number | null)[] = [];
  sorted.forEach((p, i) => {
    if (i > 0) {
      const gap = p - sorted[i - 1]!;
      if (gap === 2) out.push(p - 1);
      else if (gap > 2) out.push(null);
    }
    out.push(p);
  });
  return out;
}

const ARROW_L = 'M15 18l-6-6 6-6';
const ARROW_R = 'M9 6l6 6-6 6';

function Arrow({ d }: { d: string }) {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

/**
 * Pagination bar: "Showing 26–50 of 132", numbered pages with gaps, previous/next.
 * Renders nothing when everything fits on one page.
 */
export function Pager({
  page,
  pageSize,
  total,
  onPage,
  noun = 'items',
}: {
  page: number;
  pageSize: number;
  total: number;
  onPage: (p: number) => void;
  noun?: string;
}) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (pages <= 1) return null;
  const current = Math.min(page, pages);
  const from = (current - 1) * pageSize + 1;
  const to = Math.min(total, current * pageSize);
  const go = (p: number) => {
    onPage(p);
    if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  const cell =
    'inline-flex h-9 min-w-9 items-center justify-center rounded-[var(--radius-field)] px-2 text-sm font-semibold transition-colors';

  return (
    <nav className="mt-5 flex flex-wrap items-center justify-between gap-3 text-sm" aria-label="Pagination">
      <p className="text-slate tabular-nums">
        Showing <span className="font-semibold text-ink">{from}</span>–<span className="font-semibold text-ink">{to}</span> of{' '}
        <span className="font-semibold text-ink">{total.toLocaleString('en-IN')}</span> {noun}
      </p>
      <div className="flex items-center gap-1">
        <button
          className={`${cell} border border-line bg-card text-ink hover:border-brand/50 disabled:opacity-50`}
          disabled={current <= 1}
          onClick={() => go(current - 1)}
          aria-label="Previous page"
        >
          <Arrow d={ARROW_L} />
          <span className="hidden sm:inline">Prev</span>
        </button>
        <ol className="hidden items-center gap-1 sm:flex">
          {pageWindow(current, pages).map((p, i) =>
            p === null ? (
              <li key={`gap-${i}`} className="px-1 text-slate" aria-hidden="true">
                …
              </li>
            ) : (
              <li key={p}>
                <button
                  className={`${cell} ${p === current ? 'bg-brand text-on-brand shadow-sm' : 'text-slate hover:bg-paper hover:text-ink'}`}
                  aria-current={p === current ? 'page' : undefined}
                  aria-label={`Page ${p}`}
                  onClick={() => p !== current && go(p)}
                >
                  {p}
                </button>
              </li>
            ),
          )}
        </ol>
        <span className="px-2 text-slate tabular-nums sm:hidden">
          {current} / {pages}
        </span>
        <button
          className={`${cell} border border-line bg-card text-ink hover:border-brand/50 disabled:opacity-50`}
          disabled={current >= pages}
          onClick={() => go(current + 1)}
          aria-label="Next page"
        >
          <span className="hidden sm:inline">Next</span>
          <Arrow d={ARROW_R} />
        </button>
      </div>
    </nav>
  );
}

/** Slices an in-memory list for client-side pagination. */
export function paginate<T>(items: T[], page: number, pageSize: number): T[] {
  const pages = Math.max(1, Math.ceil(items.length / pageSize));
  const p = Math.min(Math.max(1, page), pages);
  return items.slice((p - 1) * pageSize, p * pageSize);
}
