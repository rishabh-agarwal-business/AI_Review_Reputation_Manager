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
    <div className="min-h-dvh bg-paper lg:grid lg:h-dvh lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)] lg:overflow-hidden">
      <aside className="relative hidden overflow-hidden bg-night text-white lg:flex lg:h-dvh lg:flex-col lg:p-12 xl:px-16 short:py-9" aria-label="Why Rating Badhao">
        <div className="hero-glow pointer-events-none absolute inset-0" aria-hidden="true" />
        <Link href="/" className="relative self-start">
          <Mark inverted />
        </Link>
        <div className="relative mt-14 max-w-lg short:mt-9">
          <p className="text-[clamp(1.75rem,2.6vw,2.5rem)] font-bold leading-tight short:text-[clamp(1.5rem,2.2vw,2rem)] tracking-[-0.02em]">
            Every review answered, in your voice, before the next customer walks in.
          </p>
          <ul className="mt-8 space-y-5 short:mt-6 short:space-y-3.5">
            {POINTS.map(([d, t, s]) => (
              <li key={t} className="flex gap-4">
                <span className="grid size-11 short:size-10 shrink-0 place-items-center rounded-xl bg-white/10 text-marigold" aria-hidden="true">
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                    <path d={d} />
                  </svg>
                </span>
                <span>
                  <span className="block font-semibold">{t}</span>
                  <span className="text-white/70 short:text-sm">{s}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
        {/* The example card follows the points; it only drops out on very short windows so the panel never scrolls. */}
        <figure className="relative mt-12 max-w-md rounded-[var(--radius-panel)] border border-transparent bg-card p-5 text-ink shadow-2xl shadow-black/30 dark:border-white/10 short:mt-8 short:p-4 [@media(max-height:620px)]:hidden">
          <div className="flex items-center justify-between">
            <span className="font-semibold">Neha Rawat</span>
            <Stars value={5} size={16} />
          </div>
          <blockquote className="mt-2 text-slate short:text-sm">Dr. Sharma ne bahut aaram se root canal kiya. Bilkul dard nahi hua!</blockquote>
          <figcaption className="mt-4 short:mt-3 border-l-2 border-brand pl-3">
            <span className="block text-sm font-semibold text-brand-ink">Reply drafted by Rating Badhao</span>
            <span className="block text-sm">Thank you Neha ji! Aapka bharosa hamare liye sab kuch hai. Next check-up pe milte hain.</span>
          </figcaption>
        </figure>
      </aside>

      {/* The form side fills the screen exactly; it only scrolls if the window is shorter than the form itself. */}
      <div className="relative flex min-h-dvh flex-col lg:h-dvh lg:overflow-y-auto">
        <div className="relative overflow-hidden bg-night px-5 pt-4 pb-10 text-white lg:hidden">
          <div className="hero-glow pointer-events-none absolute inset-0" aria-hidden="true" />
          <div className="relative flex items-center justify-between">
            <Link href="/">
              <Mark inverted />
            </Link>
            <ThemeToggle variant="inverted" />
          </div>
        </div>
        <div className="absolute top-5 right-5 hidden lg:block">
          <ThemeToggle />
        </div>
        <main id="main" className="flex flex-1 items-start justify-center px-4 lg:items-center lg:px-10 lg:py-3 short:py-1">
          <div className="page-enter relative z-[1] -mt-7 w-full max-w-[420px] rounded-[var(--radius-panel)] border border-line bg-card p-5 shadow-[var(--shadow-lift)] sm:p-7 lg:mt-0 lg:p-6 short:py-4">
            {children}
          </div>
        </main>
        <nav className="flex justify-center gap-6 px-4 py-1.5 text-sm short:py-0.5 text-slate" aria-label="Legal">
          <Link href="/privacy" className="py-1 hover:text-ink">
            Privacy
          </Link>
          <Link href="/terms" className="py-1 hover:text-ink">
            Terms
          </Link>
          <Link href="/contact" className="py-1 hover:text-ink">
            Help
          </Link>
        </nav>
      </div>
    </div>
  );
}
