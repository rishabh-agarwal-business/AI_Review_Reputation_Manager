'use client';

import Link from 'next/link';
import useSWR from 'swr';
import { fetcher } from '@/lib/api';
import type { Business, Location } from '@/lib/types';

export default function DashboardHome() {
  const { data: biz } = useSWR<Business>('/business', fetcher);
  const { data: branches } = useSWR<Location[]>('/locations', fetcher);
  if (!biz || !branches) return <p className="text-slate">Loading…</p>;

  const checklist = [
    { done: biz.google.connected, label: 'Connect your Google Business Profile', href: '/onboarding/google' },
    {
      done: branches.every((b) => b.googleReviewUrl),
      label: 'Add a Google review link for every branch',
      href: '/dashboard/branches',
    },
    { done: biz.counts.staff > 0, label: 'Add front-desk staff who will ask for reviews', href: '/dashboard/staff' },
    { done: !!biz.logoUrl, label: 'Upload your logo for the review page', href: '/dashboard/settings' },
  ];
  const remaining = checklist.filter((c) => !c.done);

  return (
    <div className="max-w-3xl">
      <h1 className="text-3xl">Namaste, {biz.name}</h1>
      {remaining.length > 0 ? (
        <section className="mt-6" aria-labelledby="setup-h">
          <h2 id="setup-h" className="text-xl">
            Finish setting up
          </h2>
          <p className="text-slate">
            {checklist.length - remaining.length} of {checklist.length} done
          </p>
          <ul className="panel mt-3 divide-y divide-line">
            {checklist.map((c) => (
              <li key={c.label}>
                <Link href={c.href} className="flex items-center gap-3 p-4 hover:bg-paper">
                  <span
                    className={`grid size-6 shrink-0 place-items-center rounded-full text-xs ${c.done ? 'bg-leaf text-white' : 'border-2 border-line'}`}
                    aria-hidden="true"
                  >
                    {c.done ? '✓' : ''}
                  </span>
                  <span className={c.done ? 'text-slate line-through' : ''}>{c.label}</span>
                  <span className="sr-only">{c.done ? '(done)' : '(to do)'}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : (
        <p className="mt-2 text-slate">You’re all set up. Review requests and your review inbox arrive here next.</p>
      )}
    </div>
  );
}
