'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Mark } from '@/components/Stars';
import { ThemeToggle } from '@/components/ThemeToggle';

const LINKS = [
  ['#how', 'How it works'],
  ['#features', 'Features'],
  ['#pricing', 'Pricing'],
  ['#faq', 'FAQ'],
] as const;

/** Sticky top bar. Turns solid once the page scrolls past the hero's top edge. */
export function LandingNav() {
  const [solid, setSolid] = useState(false);
  const [signedIn, setSignedIn] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => setSolid(window.scrollY > 24);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    // Signed-in visitors get a shortcut to their dashboard instead of "Sign in".
    fetch('/api/auth/session', { credentials: 'include' })
      .then((r) => (r.ok ? r.json() : { signedIn: false }))
      .then((d: { signedIn?: boolean }) => setSignedIn(!!d.signedIn))
      .catch(() => undefined);
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  return (
    <header
      className={`fixed inset-x-0 top-0 z-30 transition-colors duration-300 ${
        solid || open ? 'border-b border-white/10 bg-night/95 backdrop-blur' : 'bg-transparent'
      }`}
    >
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8 py-3.5">
        <Link href="/">
          <Mark inverted />
        </Link>
        <nav className="hidden items-center gap-7 text-white/75 md:flex" aria-label="Sections">
          {LINKS.map(([href, label]) => (
            <a key={href} href={href} className="inline-block py-2 hover:text-white">
              {label}
            </a>
          ))}
        </nav>
        <div className="flex items-center gap-2">
          <div className="hidden sm:block">
            <ThemeToggle variant="inverted" />
          </div>
          {signedIn ? (
            <Link href="/dashboard" className="btn bg-marigold py-2 text-[#1a1206] hover:bg-[#fbbf24]">
              Dashboard
            </Link>
          ) : (
            <>
              <Link href="/login" data-track="nav_sign_in" className="btn hidden px-3 py-2 text-white/85 hover:text-white sm:inline-flex">
                Sign in
              </Link>
              <Link href="/signup" data-track="nav_trial" className="btn bg-marigold px-3 py-2 text-[#1a1206] hover:bg-[#fbbf24] sm:px-4">
                <span className="sm:hidden">Free trial</span>
                <span className="hidden sm:inline">Start free trial</span>
              </Link>
            </>
          )}
          <button
            className="inline-flex size-10 items-center justify-center rounded-full text-white md:hidden"
            aria-expanded={open}
            aria-controls="mobile-sections"
            aria-label={open ? 'Close menu' : 'Open menu'}
            onClick={() => setOpen((o) => !o)}
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <path d={open ? 'M6 6l12 12M18 6L6 18' : 'M4 7h16M4 12h16M4 17h16'} />
            </svg>
          </button>
        </div>
      </div>
      {open && (
        <nav id="mobile-sections" className="border-t border-white/10 px-4 sm:px-6 lg:px-8 pb-4 md:hidden" aria-label="Sections">
          {LINKS.map(([href, label]) => (
            <a key={href} href={href} onClick={() => setOpen(false)} className="block py-2.5 text-white/85">
              {label}
            </a>
          ))}
          {!signedIn && (
            <Link href="/login" className="block py-2.5 font-semibold text-white">
              Sign in
            </Link>
          )}
          <div className="mt-2 flex items-center justify-between border-t border-white/10 pt-3 text-white/75">
            <span>Theme</span>
            <ThemeToggle variant="inverted" />
          </div>
        </nav>
      )}
    </header>
  );
}
