'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import useSWR from 'swr';
import { Mark } from '@/components/Stars';
import { ThemeToggle } from '@/components/ThemeToggle';
import { fetcher } from '@/lib/api';
import { useSession } from '@/lib/session';

const ICONS = {
  home: 'M3 11l9-7 9 7v9a1 1 0 01-1 1h-5v-6H9v6H4a1 1 0 01-1-1z',
  send: 'M22 2L11 13M22 2l-7 20-4-9-9-4z',
  chat: 'M21 12a8 8 0 01-11.6 7.1L4 20l1-4.6A8 8 0 1121 12z',
  pin: 'M12 21s-7-6.2-7-11a7 7 0 0114 0c0 4.8-7 11-7 11zm0-8.5a2.5 2.5 0 100-5 2.5 2.5 0 000 5z',
  people: 'M16 19v-1a4 4 0 00-4-4H7a4 4 0 00-4 4v1M9.5 10a3 3 0 100-6 3 3 0 000 6zM21 19v-1a4 4 0 00-3-3.9M16 4.1a3 3 0 010 5.8',
  gear: 'M12 15a3 3 0 100-6 3 3 0 000 6zM19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z',
  star: 'M12 2.5l2.9 6.1 6.6.8-4.9 4.6 1.3 6.6L12 17.3l-5.9 3.3 1.3-6.6-4.9-4.6 6.6-.8z',
  card: 'M3 6h18v12H3zM3 10h18',
  dots: 'M5 12h.01M12 12h.01M19 12h.01',
  report: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
};

export interface NavItem {
  href: string;
  label: string;
  icon: string;
  /** Shown in the mobile bottom bar; the rest live under "More". */
  mobile: boolean;
}

export const NAV: NavItem[] = [
  { href: '/dashboard', label: 'Home', icon: ICONS.home, mobile: true },
  { href: '/dashboard/reviews', label: 'Reviews', icon: ICONS.star, mobile: true },
  { href: '/dashboard/requests', label: 'Requests', icon: ICONS.send, mobile: true },
  { href: '/dashboard/feedback', label: 'Feedback', icon: ICONS.chat, mobile: true },
  { href: '/dashboard/reports', label: 'Reports', icon: ICONS.report, mobile: false },
  { href: '/dashboard/branches', label: 'Branches', icon: ICONS.pin, mobile: false },
  { href: '/dashboard/staff', label: 'Staff', icon: ICONS.people, mobile: false },
  { href: '/dashboard/billing', label: 'Billing', icon: ICONS.card, mobile: false },
  { href: '/dashboard/settings', label: 'Settings', icon: ICONS.gear, mobile: false },
];

const MOBILE_NAV: NavItem[] = [
  ...NAV.filter((n) => n.mobile),
  { href: '/dashboard/more', label: 'More', icon: ICONS.dots, mobile: true },
];

function Icon({ d }: { d: string }) {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const { me, logout } = useSession();
  const tenant = me.memberships.find((m) => m.tenantId === me.activeTenantId);
  const { data: billing } = useSWR<{ entitlements: { active: boolean; trial: boolean; trialEndsAt: string | null } }>('/billing', fetcher);
  const isActive = (href: string) => (href === '/dashboard' ? path === href : path.startsWith(href));

  return (
    <div className="min-h-dvh md:grid md:grid-cols-[232px_1fr] print:block">
      <aside className="hidden print:!hidden border-r border-line bg-card md:sticky md:top-0 md:flex md:h-dvh md:flex-col md:overflow-y-auto md:px-4 md:py-6">
        <Mark className="px-2" />
        <p className="mt-6 truncate px-2 text-sm text-slate" title={tenant?.tenantName}>
          {tenant?.tenantName}
        </p>
        <nav className="mt-3 flex flex-col gap-0.5" aria-label="Main">
          {NAV.map((n) => (
            <Link
              key={n.href}
              href={n.href}
              aria-current={isActive(n.href) ? 'page' : undefined}
              className={`flex items-center gap-3 rounded-[var(--radius-field)] px-2 py-2 ${
                isActive(n.href) ? 'bg-paper font-semibold text-ink' : 'text-slate hover:text-ink'
              }`}
            >
              <Icon d={n.icon} />
              {n.label}
            </Link>
          ))}
        </nav>
        <div className="mt-auto px-2 text-sm">
          {me.user.isPlatformAdmin && (
            <Link href="/admin" className="mb-3 block text-slate underline underline-offset-4 hover:text-ink">
              Platform admin
            </Link>
          )}
          <div className="mb-4 flex items-center justify-between gap-2">
            <span className="text-slate">Theme</span>
            <ThemeToggle />
          </div>
          <p className="truncate font-semibold">{me.user.name}</p>
          <button className="text-slate underline underline-offset-4 hover:text-ink" onClick={logout}>
            Sign out
          </button>
        </div>
      </aside>

      <header className="flex items-center justify-between border-b border-line bg-card px-4 py-3 md:hidden print:hidden">
        <Mark />
        <div className="flex items-center gap-3">
          <ThemeToggle />
          <button className="text-sm text-slate" onClick={logout}>
            Sign out
          </button>
        </div>
      </header>

      <main className="px-4 pt-6 pb-28 sm:px-8 md:pb-10">
        <TrialBanner e={billing?.entitlements} />
        {children}
      </main>

      <nav style={{ gridTemplateColumns: `repeat(${MOBILE_NAV.length}, 1fr)` }}
        className="fixed inset-x-0 bottom-0 z-10 grid print:hidden border-t border-line bg-card pb-[env(safe-area-inset-bottom)] md:hidden" aria-label="Main">
        {MOBILE_NAV.map((n) => (
          <Link
            key={n.href}
            href={n.href}
            aria-current={isActive(n.href) ? 'page' : undefined}
            className={`flex flex-col items-center gap-0.5 py-2 text-xs ${isActive(n.href) ? 'font-semibold text-ink' : 'text-slate'}`}
          >
            <Icon d={n.icon} />
            {n.label}
          </Link>
        ))}
      </nav>
    </div>
  );
}

/** Shown when the trial is about to end or the subscription lapsed. */
function TrialBanner({ e }: { e?: { active: boolean; trial: boolean; trialEndsAt: string | null } }) {
  const path = usePathname();
  if (!e || path.startsWith('/dashboard/billing')) return null;
  const days = e.trialEndsAt ? Math.ceil((new Date(e.trialEndsAt).getTime() - Date.now()) / 86_400_000) : 0;
  if (e.active && !(e.trial && days <= 3)) return null;
  return (
    <div role="status" className={`mb-6 rounded-[var(--radius-field)] px-4 py-3 print:hidden ${e.active ? 'bg-marigold-soft' : 'bg-chilli-soft text-chilli'}`}>
      {e.active
        ? `Your free trial ends in ${days} day${days === 1 ? '' : 's'}. `
        : 'Review requests and AI replies are paused until you choose a plan. Your review page keeps working. '}
      <Link href="/dashboard/billing" className="font-semibold underline underline-offset-4">
        Choose a plan
      </Link>
    </div>
  );
}
