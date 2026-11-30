import Link from 'next/link';
import type { ReactNode } from 'react';
import { Mark } from '@/components/Stars';
import { ThemeToggle } from '@/components/ThemeToggle';
import { COMPANY } from '@/lib/company';

export const LEGAL_LINKS = [
  ['/privacy', 'Privacy policy'],
  ['/terms', 'Terms of service'],
  ['/refund-policy', 'Refund & cancellation'],
  ['/contact', 'Contact us'],
] as const;

/** Shared frame for the legal and contact pages: readable column, last-updated line, links to the others. */
export function LegalLayout({ title, intro, children, updated = true }: { title: string; intro?: string; children: ReactNode; updated?: boolean }) {
  return (
    <div className="min-h-dvh">
      <header className="border-b border-line bg-card">
        <div className="mx-auto flex max-w-3xl items-center justify-between px-4 sm:px-6 py-3.5">
          <Link href="/" aria-label={`${COMPANY.brand} home`}>
            <Mark />
          </Link>
          <ThemeToggle />
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-4 sm:px-6 py-12">
        <h1 className="text-[clamp(2rem,4vw,2.75rem)] tracking-[-0.02em]">{title}</h1>
        {updated && <p className="mt-2 text-sm text-slate">Last updated {COMPANY.lastUpdated}</p>}
        {intro && <p className="mt-6 max-w-[65ch] text-lg text-slate">{intro}</p>}
        <div className="legal mt-8 max-w-[68ch]">{children}</div>
      </main>
      <footer className="border-t border-line">
        <nav className="mx-auto flex max-w-3xl flex-wrap gap-x-6 gap-y-2 px-4 sm:px-6 py-8 text-sm text-slate" aria-label="Legal">
          <Link href="/" className="hover:text-ink">
            Home
          </Link>
          {LEGAL_LINKS.map(([href, label]) => (
            <Link key={href} href={href} className="hover:text-ink">
              {label}
            </Link>
          ))}
          <span className="ml-auto">
            © {new Date().getFullYear()} {COMPANY.brand}
          </span>
        </nav>
      </footer>
    </div>
  );
}
