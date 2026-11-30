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

const REVIEW_BUBBLE =
  'M14 3C7.4 3 2 7.7 2 13.5c0 3.2 1.6 6 4.1 8L5 26.5l5.6-3c1.1.3 2.2.4 3.4.4 6.6 0 12-4.7 12-10.4S20.6 3 14 3z';
const REVIEW_STAR = 'M14 7.4l1.8 3.7 4.1.6-3 2.9.7 4.1-3.6-1.9-3.6 1.9.7-4.1-3-2.9 4.1-.6z';
const REPLY_BUBBLE =
  'M26 14.5c5.5 0 10 3.9 10 8.7 0 2.6-1.3 5-3.4 6.6l.9 4.2-4.6-2.5c-.9.2-1.9.3-2.9.3-5.5 0-10-3.9-10-8.6 0-.3 0-.6.1-.9 4.8-.4 8.6-3.5 9.6-7.7.1 0 .2-.1.3-.1z';

/** Logo: the customer's review (gold bubble with a star) and the business's reply (dark bubble). */
export function LogoIcon({ size = 32, inverted = false }: { size?: number; inverted?: boolean }) {
  const reply = inverted ? '#ffffff' : 'var(--color-ink)';
  const lines = inverted ? 'var(--color-ink)' : '#ffffff';
  return (
    <svg width={(size * 38) / 36} height={size} viewBox="0 0 38 36" aria-hidden="true">
      <path d={REVIEW_BUBBLE} fill="var(--color-marigold)" />
      <path d={REVIEW_STAR} fill="var(--color-ink)" />
      <path d={REPLY_BUBBLE} fill={reply} />
      <path d="M21.5 23h9M21.5 26.5h6" stroke={lines} strokeWidth={1.8} strokeLinecap="round" />
    </svg>
  );
}

export function Mark({ className = '', inverted = false }: { className?: string; inverted?: boolean }) {
  return (
    <span className={`inline-flex items-center gap-2.5 ${inverted ? 'text-white' : 'text-ink'} ${className}`} aria-label="Review Manager">
      <LogoIcon inverted={inverted} />
      <span className="text-xl leading-none tracking-tight" aria-hidden="true">
        <span className="font-bold">Review</span>
        <span className={`font-semibold ${inverted ? 'text-white/70' : 'text-slate'}`}>Manager</span>
      </span>
    </span>
  );
}
