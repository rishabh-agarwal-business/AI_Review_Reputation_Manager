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

export function Mark({ className = '' }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2 font-bold text-ink ${className}`}>
      <svg width="26" height="26" viewBox="0 0 24 24" aria-hidden="true">
        <rect width="24" height="24" rx="7" fill="var(--color-ink)" />
        <path d="M12 5.2l2 4.2 4.6.6-3.4 3.2.9 4.6L12 15.5l-4.1 2.3.9-4.6L5.4 10l4.6-.6z" fill="var(--color-marigold)" />
      </svg>
      <span className="text-lg tracking-tight">Review Manager</span>
    </span>
  );
}
