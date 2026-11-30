import type { ReactNode } from 'react';
import Link from 'next/link';
import { Mark, Stars } from '@/components/Stars';
import { ThemeToggle } from '@/components/ThemeToggle';

const POINTS: [string, string, string][] = [
  ['M21 12a8 8 0 01-11.6 7.1L4 20l1-4.6A8 8 0 1121 12z', 'Review requests on WhatsApp', 'One tap for your customer, ten seconds for your front desk.'],
  ['M12 3l2.4 4.9 5.4.8-3.9 3.8.9 5.4L12 15.3l-4.8 2.6.9-5.4L4.2 8.7l5.4-.8z', 'Replies in your voice', 'English, Hindi or Hinglish, drafted for every review.'],
  ['M12 9v4m0 4h.01M10.3 3.9L2.4 18a2 2 0 001.7 3h15.8a2 2 0 001.7-3L13.7 3.9a2 2 0 00-3.4 0z', 'Bad-review alerts', 'On your WhatsApp within minutes, with a calm reply ready.'],
];

/** Sign in, sign up and password pages: brand story on the left (wide screens), the form in a card. */
export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-dvh bg-paper lg:grid lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]">
      <aside className="relative hidden overflow-hidden bg-night text-white lg:flex lg:flex-col lg:justify-between lg:p-12 xl:p-16" aria-label="Why Rating Badhao">
        <div className="hero-glow pointer-events-none absolute inset-0" aria-hidden="true" />
        <Link href="/" className="relative self-start">
          <Mark inverted />
        </Link>
        <div className="relative max-w-lg">
          <p className="text-[clamp(2rem,3vw,2.75rem)] font-bold leading-tight tracking-[-0.02em]">
            Every review answered, in your voice, before the next customer walks in.
          </p>
          <ul className="mt-10 space-y-6">
            {POINTS.map(([d, t, s]) => (
              <li key={t} className="flex gap-4">
                <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-white/10 text-marigold" aria-hidden="true">
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                    <path d={d} />
                  </svg>
                </span>
                <span>
                  <span className="block font-semibold">{t}</span>
                  <span className="text-white/70">{s}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
        <figure className="relative max-w-md rounded-[var(--radius-panel)] border border-transparent bg-card p-5 text-ink shadow-2xl shadow-black/30 dark:border-white/10">
          <div className="flex items-center justify-between">
            <span className="font-semibold">Neha Rawat</span>
            <Stars value={5} size={16} />
          </div>
          <blockquote className="mt-2 text-slate">Dr. Sharma ne bahut aaram se root canal kiya. Bilkul dard nahi hua!</blockquote>
          <figcaption className="mt-4 border-l-2 border-brand pl-3">
            <span className="block text-sm font-semibold text-brand-ink">Reply drafted by Rating Badhao</span>
            <span className="block text-sm">Thank you Neha ji! Aapka bharosa hamare liye sab kuch hai. Next check-up pe milte hain.</span>
          </figcaption>
        </figure>
      </aside>

      <div className="flex min-h-dvh flex-col">
        {/* Phones: a compact brand band instead of the side panel. */}
        <div className="relative overflow-hidden bg-night px-5 pt-5 pb-14 text-white lg:hidden">
          <div className="hero-glow pointer-events-none absolute inset-0" aria-hidden="true" />
          <div className="relative flex items-center justify-between">
            <Link href="/">
              <Mark inverted />
            </Link>
            <ThemeToggle variant="inverted" />
          </div>
          <p className="relative mt-5 max-w-xs text-lg font-semibold leading-snug">More Google reviews. Every one answered.</p>
        </div>
        <div className="hidden justify-end p-6 lg:flex">
          <ThemeToggle />
        </div>
        <main id="main" className="flex flex-1 items-start justify-center px-4 pb-10 lg:items-center lg:px-10">
          <div className="page-enter relative z-[1] -mt-9 w-full max-w-[440px] rounded-[var(--radius-panel)] border border-line bg-card p-6 shadow-[var(--shadow-lift)] sm:p-8 lg:mt-0">
            {children}
          </div>
        </main>
        <nav className="flex justify-center gap-6 px-4 pb-6 text-sm text-slate" aria-label="Legal">
          <Link href="/privacy" className="hover:text-ink">
            Privacy
          </Link>
          <Link href="/terms" className="hover:text-ink">
            Terms
          </Link>
          <Link href="/contact" className="hover:text-ink">
            Help
          </Link>
        </nav>
      </div>
    </div>
  );
}
