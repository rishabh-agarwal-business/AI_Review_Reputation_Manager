'use client';

import Link from 'next/link';
import { useNav } from '@/components/AppShell';
import { ThemeToggle } from '@/components/ThemeToggle';
import { useSession } from '@/lib/session';

/** Mobile overflow menu: pages not in the bottom bar, plus theme and account. */
export default function MorePage() {
  const { me, logout } = useSession();
  const nav = useNav();
  return (
    <div className="max-w-xl">
      <h1 className="text-3xl">More</h1>
      <ul className="panel mt-6 divide-y divide-line">
        {nav.filter((n) => !n.mobile).map((n) => (
          <li key={n.href}>
            <Link href={n.href} className="flex items-center justify-between p-4 font-semibold transition-colors hover:bg-paper">
              {n.label}
              <span className="text-brand-ink" aria-hidden="true">›</span>
            </Link>
          </li>
        ))}
        {me.user.isPlatformAdmin && (
          <li>
            <Link href="/admin" className="flex items-center justify-between p-4 font-semibold text-brand-ink transition-colors hover:bg-paper">
              Admin console
            </Link>
          </li>
        )}
      </ul>

      <div className="panel mt-6 divide-y divide-line">
        <div className="flex items-center justify-between gap-3 p-4">
          <span className="font-semibold">Theme</span>
          <ThemeToggle />
        </div>
        <div className="flex items-center justify-between gap-3 p-4">
          <div className="min-w-0">
            <p className="truncate font-semibold">{me.user.name}</p>
            <p className="truncate text-sm text-slate">{me.user.email}</p>
          </div>
          <button className="btn-secondary" onClick={logout}>
            Sign out
          </button>
        </div>
      </div>
    </div>
  );
}
