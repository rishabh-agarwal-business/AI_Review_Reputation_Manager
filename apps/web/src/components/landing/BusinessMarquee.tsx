/** Who it is for, as a slow endless strip. The second copy is hidden from screen readers. */
const BUSINESSES: [string, string][] = [
  ['Dental clinics', 'M7 3c2 0 3 1 5 1s3-1 5-1c2.5 0 4 2 4 5 0 4-2 6-2.5 10-.3 2-1 3-2 3-1.5 0-1.8-3-2.5-5-.3-1-1.2-1-1.5 0-.7 2-1 5-2.5 5-1 0-1.7-1-2-3C5 14 3 12 3 8c0-3 1.5-5 4-5z'],
  ['Salons', 'M6 6a3 3 0 106 0 3 3 0 00-6 0zm0 12a3 3 0 106 0 3 3 0 00-6 0zm4.5-9.5L20 18M10.5 15.5L20 6'],
  ['Restaurants', 'M7 3v8m-3-8v5a3 3 0 006 0V3M7 11v10m10-18c-2 2-3 5-3 8h3v10'],
  ['Gyms', 'M6.5 6.5v11m11-11v11M3 9v6m18-6v6M6.5 12h11'],
  ['Coaching centres', 'M3 9l9-5 9 5-9 5-9-5zm4 2.5V16c0 1.5 2.5 3 5 3s5-1.5 5-3v-4.5'],
  ['Pharmacies', 'M10.5 20.5l-7-7a4.95 4.95 0 117-7l7 7a4.95 4.95 0 11-7 7zM7 10l7 7'],
  ['Car service', 'M5 17h14M6 17v2m12-2v2M4 13l2-5h12l2 5v4H4zm3 1h.01M17 14h.01'],
  ['Hotels', 'M3 20V8m18 12v-6H3m4-3a2 2 0 100-4 2 2 0 000 4zm4 3V9h7a3 3 0 013 3v2'],
  ['Opticians', 'M3 14a3 3 0 106 0 3 3 0 00-6 0zm12 0a3 3 0 106 0 3 3 0 00-6 0zM9 14c1-1 5-1 6 0M3 14l2-7m16 7l-2-7'],
];

function Row({ hidden = false }: { hidden?: boolean }) {
  return (
    <ul className="flex shrink-0 items-center gap-3 pr-3" aria-hidden={hidden || undefined}>
      {BUSINESSES.map(([label, d]) => (
        <li key={label} className="flex shrink-0 items-center gap-2 rounded-full border border-line bg-paper px-4 py-2 font-semibold text-ink">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="text-brand" aria-hidden="true">
            <path d={d} />
          </svg>
          {label}
        </li>
      ))}
    </ul>
  );
}

export function BusinessMarquee() {
  return (
    <section className="border-b border-line bg-card py-5" aria-labelledby="for-h">
      <div className="mx-auto flex max-w-7xl flex-col gap-3 px-4 sm:px-6 md:flex-row md:items-center md:gap-6 lg:px-8">
        <h2 id="for-h" className="shrink-0 text-base font-semibold text-slate">
          Made for local businesses in India
        </h2>
        <div className="marquee relative min-w-0 flex-1 overflow-hidden">
          <div className="marquee-track flex w-max">
            <Row />
            <Row hidden />
          </div>
        </div>
      </div>
    </section>
  );
}
