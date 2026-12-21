'use client';

import Link from 'next/link';
import useSWR from 'swr';
import { PageLoader } from '@/components/ui';
import { fetcher } from '@/lib/api';
import { rupees } from '@/lib/gst';

interface Addon {
  key: string;
  name: string;
  summary: string;
  features: string[];
  monthly: number;
}
interface Overview {
  entitlements: { trial: boolean; addons: string[] };
  subscription: { addons: string[] | null } | null;
  addons: Addon[];
}

/** Where each add-on lives in the app. */
const PAGES: Record<string, { href: string; label: string }[]> = {
  sales_agent: [
    { href: '/dashboard/agent', label: 'Set up the sales agent' },
    { href: '/dashboard/chats', label: 'Chats' },
    { href: '/dashboard/orders', label: 'Orders' },
  ],
  accounts: [{ href: '/dashboard/accounts', label: 'Open accounts' }],
  voice: [{ href: '/dashboard/receptionist', label: 'Set up the receptionist' }],
};

/** Optional extras, kept out of the main menu until the business buys one. */
export default function AddonsPage() {
  const { data } = useSWR<Overview>('/billing', fetcher);
  if (!data) return <PageLoader />;
  const owned = data.subscription?.addons ?? [];
  const usable = data.entitlements.addons;

  return (
    <div className="max-w-4xl">
      <h1 className="text-3xl">Add-ons</h1>
      <p className="mt-2 max-w-2xl text-slate">
        Extra tools on top of reviews. You don’t need any of them to collect reviews.
        {data.entitlements.trial && ' During your free trial you can try every one.'}
      </p>

      <ul className="mt-6 grid gap-4 md:grid-cols-3">
        {data.addons.map((a) => {
          const bought = owned.includes(a.key);
          const canUse = usable.includes(a.key);
          const pages = PAGES[a.key] ?? [];
          return (
            <li key={a.key} className="panel flex flex-col p-5">
              <h2 className="text-lg">{a.name}</h2>
              <p className="mt-1 text-sm tabular-nums">
                {rupees(a.monthly)} / month <span className="text-slate">+ GST</span>
              </p>
              <p className="mt-3 text-sm">{a.summary}</p>
              <ul className="mt-3 space-y-1 text-sm text-slate">
                {a.features.map((f) => (
                  <li key={f}>{f}</li>
                ))}
              </ul>
              <div className="mt-auto flex flex-col gap-2 pt-5">
                {canUse &&
                  pages.map((p, i) => (
                    <Link key={p.href} href={p.href} className={i === 0 ? 'btn-primary text-center' : 'text-sm font-semibold text-brand-ink underline-offset-4 hover:underline'}>
                      {p.label}
                    </Link>
                  ))}
                {bought ? (
                  <p className="text-sm text-slate">Included in your plan.</p>
                ) : (
                  <Link href="/dashboard/billing" className={canUse ? 'btn-secondary text-center' : 'btn-primary text-center'}>
                    Add to my plan
                  </Link>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
