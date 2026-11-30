/** Five-star rating display. The marigold star is the product's signature mark. */
export function Stars({ value, size = 18, label }: { value: number; size?: number; label?: string }) {
  return (
    <span className="inline-flex items-center gap-0.5" role="img" aria-label={label ?? `${value} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Star key={i} size={size} fill={Math.max(0, Math.min(1, value - i + 1))} />
      ))}
    </span>
  );
}

function Star({ size, fill }: { size: number; fill: number }) {
  const id = `s${Math.round(fill * 100)}`;
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <defs>
        <linearGradient id={id}>
          <stop offset={`${fill * 100}%`} stopColor="var(--color-marigold)" />
          <stop offset={`${fill * 100}%`} stopColor="var(--color-line)" />
        </linearGradient>
      </defs>
      <path
        d="M12 2.5l2.9 6.1 6.6.8-4.9 4.6 1.3 6.6L12 17.3l-5.9 3.3 1.3-6.6-4.9-4.6 6.6-.8z"
        fill={`url(#${id})`}
      />
    </svg>
  );
}

const BUBBLE = 'M9 3h14a7 7 0 0 1 7 7v8a7 7 0 0 1-7 7h-7.5l-6.2 4.6c-.7.5-1.6 0-1.6-.8V25A7 7 0 0 1 2 18v-8a7 7 0 0 1 7-7z';
const STAR = 'M16 7.6l2.3 4.7 5.1.7-3.7 3.6.9 5.1-4.6-2.4-4.6 2.4.9-5.1-3.7-3.6 5.1-.7z';

/** Logo: a review (speech bubble) carrying a rating (star). */
export function LogoIcon({ size = 30, inverted = false }: { size?: number; inverted?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <path d={BUBBLE} fill={inverted ? '#ffffff' : 'var(--color-ink)'} />
      <path d={STAR} fill="var(--color-marigold)" stroke="var(--color-marigold)" strokeWidth={1.2} strokeLinejoin="round" />
    </svg>
  );
}

export function Mark({ className = '', inverted = false }: { className?: string; inverted?: boolean }) {
  return (
    <span className={`inline-flex items-center gap-2.5 ${inverted ? 'text-white' : 'text-ink'} ${className}`} aria-label="Review Manager">
      <LogoIcon inverted={inverted} />
      <span className="text-xl leading-none tracking-tight" aria-hidden="true">
        <span className="font-bold">Review</span> <span className={inverted ? 'text-white/70' : 'text-slate'}>Manager</span>
      </span>
    </span>
  );
}
