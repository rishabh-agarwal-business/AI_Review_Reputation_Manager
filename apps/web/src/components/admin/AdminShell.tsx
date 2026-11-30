'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { createContext, ReactNode, useCallback, useContext, useState } from 'react';
import { Mark } from '@/components/Stars';
import { ThemeToggle } from '@/components/ThemeToggle';
import { useSession } from '@/lib/session';

const I = {
  overview: 'M3 13h8V3H3zM13 21h8V11h-8zM13 3v6h8V3zM3 21h8v-6H3z',
  traffic: 'M3 3v18h18M7 15l4-4 3 3 6-6',
  revenue: 'M12 2v20M17 6H9.5a3.5 3.5 0 000 7h5a3.5 3.5 0 010 7H6',
  usage: 'M13 2L3 14h8l-1 8 10-12h-8z',
  businesses: 'M3 21h18M5 21V7l7-4 7 4v14M9 21v-6h6v6',
  users: 'M16 19v-1a4 4 0 00-4-4H7a4 4 0 00-4 4v1M9.5 10a3 3 0 100-6 3 3 0 000 6zM21 19v-1a4 4 0 00-3-3.9M16 4.1a3 3 0 010 5.8',
  audit: 'M9 4h10v16H5V8zM9 4v4H5M9 12h6M9 16h6',
  settings: 'M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0M16 4v4M10 10v4M18 16v4',
  back: 'M15 18l-6-6 6-6',
};

const NAV = [
  { section: 'Overview', items: [
    { href: '/admin', label: 'Dashboard', icon: I.overview },
    { href: '/admin/analytics', label: 'Traffic & clicks', icon: I.traffic },
    { href: '/admin/revenue', label: 'Revenue', icon: I.revenue },
    { href: '/admin/usage', label: 'Usage & costs', icon: I.usage },
  ] },
  { section: 'Manage', items: [
    { href: '/admin/businesses', label: 'Businesses', icon: I.businesses },
    { href: '/admin/users', label: 'People', icon: I.users },
  ] },
  { section: 'System', items: [
    { href: '/admin/audit', label: 'Audit log', icon: I.audit },
    { href: '/admin/settings', label: 'Settings', icon: I.settings },
  ] },
];

export function Icon({ d, size = 18 }: { d: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

interface Toast {
  id: number;
  text: string;
  tone: 'good' | 'bad';
}
const ToastContext = createContext<(text: string, tone?: 'good' | 'bad') => void>(() => undefined);
/** Short confirmation after an admin action ("Trial extended"), or the error if it failed. */
export const useToast = () => useContext(ToastContext);

export function AdminShell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const { me } = useSession();
  const [toasts, setToasts] = useState<Toast[]>([]);
  const toast = useCallback((text: string, tone: 'good' | 'bad' = 'good') => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, text, tone }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4200);
  }, []);
  const active = (href: string) => (href === '/admin' ? path === href : path.startsWith(href));

  if (!me.user.isPlatformAdmin) {
    return (
      <div className="grid min-h-dvh place-items-center p-6 text-center">
        <div>
          <p className="text-xl font-bold">This area is for platform staff.</p>
          <Link href="/dashboard" className="btn-primary mt-4">
            Back to the app
          </Link>
        </div>
      </div>
    );
  }

  return (
    <ToastContext.Provider value={toast}>
      <div className="min-h-dvh lg:grid lg:grid-cols-[232px_1fr]">
        <aside className="hidden border-r border-line bg-card lg:sticky lg:top-0 lg:flex lg:h-dvh lg:flex-col lg:overflow-y-auto lg:px-3 lg:py-5">
          <div className="px-3">
            <Mark />
            <p className="mt-2 inline-flex rounded-full bg-brand-soft px-2 py-0.5 text-xs font-bold text-brand-ink">Admin console</p>
          </div>
          <nav className="mt-6 space-y-5" aria-label="Admin">
            {NAV.map((g) => (
              <div key={g.section}>
                <p className="px-3 text-xs font-semibold text-slate">{g.section}</p>
                <div className="mt-1 flex flex-col gap-0.5">
                  {g.items.map((n) => (
                    <Link
                      key={n.href}
                      href={n.href}
                      aria-current={active(n.href) ? 'page' : undefined}
                      className={`relative flex items-center gap-3 rounded-[var(--radius-field)] px-3 py-2 text-[0.95rem] transition-colors ${
                        active(n.href) ? 'bg-brand-soft font-semibold text-brand-ink' : 'text-slate hover:bg-paper hover:text-ink'
                      }`}
                    >
                      {active(n.href) && <span className="absolute inset-y-2 left-0 w-[3px] rounded-full bg-brand" aria-hidden="true" />}
                      <Icon d={n.icon} />
                      {n.label}
                    </Link>
                  ))}
                </div>
              </div>
            ))}
          </nav>
          <div className="mt-auto space-y-3 px-1 pt-6 text-sm">
            <Link href="/dashboard" className="flex items-center gap-2 px-2 text-slate hover:text-ink">
              <Icon d={I.back} size={16} />
              Back to the app
            </Link>
            <div className="flex items-center justify-between px-2">
              <span className="text-slate">Theme</span>
              <ThemeToggle />
            </div>
            <p className="truncate px-2 text-slate" title={me.user.email}>
              {me.user.email}
            </p>
          </div>
        </aside>

        <div className="min-w-0">
          <header className="sticky top-0 z-20 border-b border-line bg-card/95 backdrop-blur lg:hidden">
            <div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
              <Link href="/admin" className="flex items-center gap-2">
                <Mark />
                <span className="rounded-full bg-brand-soft px-2 py-0.5 text-[11px] font-bold text-brand-ink">Admin</span>
              </Link>
              <Link href="/dashboard" className="text-sm font-semibold text-slate">
                Exit
              </Link>
            </div>
            <nav className="flex gap-1 overflow-x-auto px-2.5 pb-2" aria-label="Admin">
              {NAV.flatMap((g) => g.items).map((n) => (
                <Link
                  key={n.href}
                  href={n.href}
                  aria-current={active(n.href) ? 'page' : undefined}
                  className={`shrink-0 rounded-full px-3 py-1 text-sm font-semibold whitespace-nowrap transition-colors ${
                    active(n.href) ? 'bg-brand text-on-brand' : 'bg-paper text-slate'
                  }`}
                >
                  {n.label}
                </Link>
              ))}
            </nav>
          </header>
          <main id="main" className="mx-auto max-w-[1280px] px-3.5 pt-5 pb-16 sm:px-6 lg:px-8 lg:pt-8">
            <div key={path} className="page-enter">
              {children}
            </div>
          </main>
        </div>
      </div>
      <div className="pointer-events-none fixed inset-x-0 bottom-4 z-50 flex flex-col items-center gap-2 px-4" aria-live="polite">
        {toasts.map((t) => (
          <p
            key={t.id}
            className={`pointer-events-auto animate-[enter_0.3s_ease-out] rounded-full px-4 py-2 text-sm font-semibold shadow-[var(--shadow-lift)] ${
              t.tone === 'good' ? 'bg-ink text-on-ink' : 'bg-chilli text-white'
            }`}
          >
            {t.text}
          </p>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

/** Page title row: heading, one line of context, and actions on the right. */
export function AdminHeader({ title, sub, children }: { title: string; sub?: ReactNode; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-[clamp(1.5rem,3.5vw,2rem)] leading-tight">{title}</h1>
        {sub && <p className="mt-1 text-slate">{sub}</p>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}
