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

const LOGO_STAR = 'M12 2.5l2.9 6.1 6.6.8-4.9 4.6 1.3 6.6L12 17.3l-5.9 3.3 1.3-6.6-4.9-4.6 6.6-.8z';

/**
 * Logo: a saffron star on an indigo tile, with a rising arrow badge ("badhao" = make it grow).
 * Solid fills only, so it stays crisp at favicon size and needs no ids (safe to render many times).
 */
export function LogoIcon({ size = 32, inverted = false }: { size?: number; inverted?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden="true">
      <rect width="40" height="40" rx="11" fill="#4f46e5" />
      <path d="M0 11C0 4.9 4.9 0 11 0h18c4 0 7.4 2.1 9.3 5.2C25 4 11 9 0 24z" fill="#6366f1" />
      {inverted && <rect x="0.5" y="0.5" width="39" height="39" rx="10.5" fill="none" stroke="#ffffff" strokeOpacity="0.25" />}
      <path d={LOGO_STAR} transform="translate(3.6 4.2) scale(1.18)" fill="#f59e0b" />
      <circle cx="30.5" cy="30.5" r="7.5" fill="#ffffff" stroke="#4f46e5" strokeWidth="2.5" />
      <path d="M27.4 33.6l6-6M29 27.4h4.4v4.4" fill="none" stroke="#4338ca" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function Mark({ className = '', inverted = false }: { className?: string; inverted?: boolean }) {
  return (
    <span role="img" className={`inline-flex items-center gap-2.5 ${inverted ? 'text-white' : 'text-ink'} ${className}`} aria-label="Rating Badhao">
      <LogoIcon inverted={inverted} />
      <span className="text-xl leading-none tracking-tight" aria-hidden="true">
        <span className="font-bold">Rating</span>
        <span className={`font-semibold ${inverted ? 'text-white/70' : 'text-brand-ink'}`}>Badhao</span>
      </span>
    </span>
  );
}
