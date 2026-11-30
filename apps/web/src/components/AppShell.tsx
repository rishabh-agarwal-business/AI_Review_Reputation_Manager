'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { Mark } from '@/components/Stars';
import { useSession } from '@/lib/session';

export const NAV = [
  { href: '/dashboard', label: 'Home', icon: 'M3 11l9-7 9 7v9a1 1 0 01-1 1h-5v-6H9v6H4a1 1 0 01-1-1z' },
  { href: '/dashboard/branches', label: 'Branches', icon: 'M12 21s-7-6.2-7-11a7 7 0 0114 0c0 4.8-7 11-7 11zm0-8.5a2.5 2.5 0 100-5 2.5 2.5 0 000 5z' },
  { href: '/dashboard/staff', label: 'Staff', icon: 'M16 19v-1a4 4 0 00-4-4H7a4 4 0 00-4 4v1M9.5 10a3 3 0 100-6 3 3 0 000 6zM21 19v-1a4 4 0 00-3-3.9M16 4.1a3 3 0 010 5.8' },
  { href: '/dashboard/settings', label: 'Settings', icon: 'M12 15a3 3 0 100-6 3 3 0 000 6zM19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z' },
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
  const isActive = (href: string) => (href === '/dashboard' ? path === href : path.startsWith(href));

  return (
    <div className="min-h-dvh md:grid md:grid-cols-[232px_1fr]">
      <aside className="hidden border-r border-line bg-card md:flex md:flex-col md:px-4 md:py-6">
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
          <p className="truncate font-semibold">{me.user.name}</p>
          <button className="text-slate underline underline-offset-4 hover:text-ink" onClick={logout}>
            Sign out
          </button>
        </div>
      </aside>

      <header className="flex items-center justify-between border-b border-line bg-card px-4 py-3 md:hidden">
        <Mark />
        <button className="text-sm text-slate" onClick={logout}>
          Sign out
        </button>
      </header>

      <main className="px-4 pt-6 pb-28 sm:px-8 md:pb-10">{children}</main>

      <nav className="fixed inset-x-0 bottom-0 z-10 grid grid-cols-4 border-t border-line bg-card pb-[env(safe-area-inset-bottom)] md:hidden" aria-label="Main">
        {NAV.map((n) => (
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
