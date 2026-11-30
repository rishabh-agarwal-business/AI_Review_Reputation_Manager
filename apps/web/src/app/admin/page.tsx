'use client';

import Link from 'next/link';
import { useState } from 'react';
import useSWR from 'swr';
import { Chip } from '@/components/Chip';
import { Pager } from '@/components/Pager';
import { Mark } from '@/components/Stars';
import { ThemeToggle } from '@/components/ThemeToggle';
import { api, ApiError, fetcher } from '@/lib/api';
import { rupees } from '@/lib/gst';
import { SessionProvider, useSession } from '@/lib/session';

interface TenantRow {
  id: string;
  name: string;
  status: 'active' | 'suspended';
  createdAt: string;
  ownerEmail: string | null;
  plan: string | null;
  subscriptionStatus: string | null;
  trialEndsAt: string | null;
  currentPeriodEnd: string | null;
  quantity: number | null;
}

function Admin() {
  const { me } = useSession();
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const { data: metrics } = useSWR<{ tenants: number; paying: number; trials: number; mrrPaise: number; pastDue: number }>(
    me.user.isPlatformAdmin ? '/admin/metrics' : null,
    fetcher,
  );
  const { data, mutate } = useSWR<{ items: TenantRow[]; total: number; pageSize: number }>(
    me.user.isPlatformAdmin ? `/admin/tenants?page=${page}${search ? `&search=${encodeURIComponent(search)}` : ''}` : null,
    fetcher,
  );
  const [error, setError] = useState<string | null>(null);

  if (!me.user.isPlatformAdmin) return <p className="p-8 text-slate">This page is for platform staff.</p>;

  async function act(fn: () => Promise<unknown>) {
    setError(null);
    try {
      await fn();
      await mutate();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Action failed');
    }
  }

  return (
    <div className="mx-auto max-w-6xl px-5 py-8">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <Mark />
        <div className="flex items-center gap-2">
          <ThemeToggle />
          <Link href="/dashboard" className="btn-ghost text-sm">
            Back to app
          </Link>
        </div>
      </header>
      <h1 className="mt-8 text-3xl">Platform admin</h1>
      {metrics && (
        <dl className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-5">
          {[
            ['MRR (ex. GST)', rupees(metrics.mrrPaise)],
            ['Paying', metrics.paying],
            ['In trial', metrics.trials],
            ['Payment retrying', metrics.pastDue],
            ['Businesses', metrics.tenants],
          ].map(([l, v]) => (
            <div key={String(l)} className="panel p-4">
              <dt className="text-sm text-slate">{l}</dt>
              <dd className="text-xl font-bold tabular-nums sm:text-2xl">{v}</dd>
            </div>
          ))}
        </dl>
      )}
      <div className="mt-8 flex flex-wrap items-center gap-3">
        <label className="sr-only" htmlFor="search">
          Search businesses
        </label>
        <input
          id="search"
          className="field w-full sm:max-w-sm"
          placeholder="Search by name or owner email"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
        />
      </div>
      {error && <p className="mt-3 text-chilli">{error}</p>}
      <div className="panel mt-4 overflow-x-auto">
        <table className="w-full min-w-[720px] text-left text-sm">
          <thead className="text-slate">
            <tr>
              <th className="p-3 font-semibold">Business</th>
              <th className="p-3 font-semibold">Owner</th>
              <th className="p-3 font-semibold">Plan</th>
              <th className="p-3 font-semibold">Ends</th>
              <th className="p-3 font-semibold">Actions</th>
            </tr>
          </thead>
          <tbody>
            {data?.items.map((t) => (
              <tr key={t.id} className="border-t border-line">
                <td className="p-3">
                  <p className="font-semibold">{t.name}</p>
                  <p className="text-slate">Joined {new Date(t.createdAt).toLocaleDateString('en-IN')}</p>
                </td>
                <td className="p-3">{t.ownerEmail}</td>
                <td className="p-3">
                  <span className="mr-2">{t.plan ?? '–'}</span>
                  <Chip tone={t.status === 'suspended' ? 'bad' : t.subscriptionStatus === 'active' ? 'good' : 'muted'}>
                    {t.status === 'suspended' ? 'suspended' : (t.subscriptionStatus ?? 'none')}
                  </Chip>
                </td>
                <td className="p-3 text-slate">
                  {new Date((t.subscriptionStatus === 'trialing' ? t.trialEndsAt : t.currentPeriodEnd) ?? t.createdAt).toLocaleDateString('en-IN')}
                </td>
                <td className="flex flex-wrap gap-1 p-3">
                  <button className="btn-secondary py-1 text-xs" onClick={() => act(() => api(`/admin/tenants/${t.id}/extend-trial`, { body: { days: 14 } }))}>
                    +14 days trial
                  </button>
                  {t.status === 'active' ? (
                    <button
                      className="btn-ghost text-xs hover:text-chilli"
                      onClick={() => {
                        const reason = window.prompt(`Suspend ${t.name}? Reason:`);
                        if (reason !== null) void act(() => api(`/admin/tenants/${t.id}/status`, { body: { status: 'suspended', reason } }));
                      }}
                    >
                      Suspend
                    </button>
                  ) : (
                    <button className="btn-ghost text-xs" onClick={() => act(() => api(`/admin/tenants/${t.id}/status`, { body: { status: 'active' } }))}>
                      Reactivate
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {data && <Pager page={page} pageSize={data.pageSize} total={data.total} onPage={setPage} noun="businesses" />}
    </div>
  );
}

export default function AdminPage() {
  return (
    <SessionProvider requireTenant={false}>
      <Admin />
    </SessionProvider>
  );
}
