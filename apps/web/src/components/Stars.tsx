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
/**
 * The Rising star: a growth line that climbs into a star, gold on near-black. The faint edge keeps
 * the tile visible on dark backgrounds; the line thickens at small sizes so it survives as a favicon.
 */
export function LogoIcon({ size = 32, inverted = false }: { size?: number; inverted?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <rect width="64" height="64" rx="16" fill="#17172b" />
      <rect x="1" y="1" width="62" height="62" rx="15" fill="none" stroke="#ffffff" strokeOpacity={inverted ? 0.3 : 0.12} strokeWidth="2" />
      <path d="M13 47c9-1 16-6 22-15" fill="none" stroke="#f5b82e" strokeWidth={size < 28 ? 6 : 5} strokeLinecap="round" />
      <path d={LOGO_STAR} transform="translate(30.6 6.6) scale(1.2)" fill="#f5b82e" />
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
