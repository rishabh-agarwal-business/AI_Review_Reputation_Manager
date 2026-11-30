'use client';

import Link from 'next/link';
import { NAV } from '@/components/AppShell';

/** Mobile overflow menu for pages not in the bottom bar. */
export default function MorePage() {
  return (
    <div className="max-w-md">
      <h1 className="text-3xl">More</h1>
      <ul className="panel mt-6 divide-y divide-line">
        {NAV.filter((n) => !n.mobile).map((n) => (
          <li key={n.href}>
            <Link href={n.href} className="block p-4 font-semibold hover:bg-paper">
              {n.label}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
