'use client';

import Link from 'next/link';
import { useState } from 'react';
import useSWR from 'swr';
import { AdminHeader } from '@/components/admin/AdminShell';
import { CreateBusinessDialog } from '@/components/admin/CreateBusinessDialog';
import { ago, date, n, STATE_LABEL } from '@/components/admin/format';
import { Chip } from '@/components/Chip';
import { Pager } from '@/components/Pager';
import { Segmented } from '@/components/ui';
import { fetcher } from '@/lib/api';

interface Row {
  id: string;
  name: string;
  status: 'active' | 'suspended';
  isTest: boolean;
  createdAt: string;
  category: string | null;
  city: string | null;
  onboarded: boolean;
  verified: boolean;
  verificationRequested: boolean;
  planName: string | null;
  state: string;
  trialEndsAt: string | null;
  currentPeriodEnd: string | null;
  ownerEmail: string | null;
  ownerName: string | null;
  branches: number;
  requests30d: number;
  reviews: number;
  lastRequestAt: string | null;
}

const FILTERS = [
  ['all', 'All'],
  ['paying', 'Paying'],
  ['trial', 'Trial'],
  ['complimentary', 'Free access'],
  ['past_due', 'Retrying'],
  ['lapsed', 'Lapsed'],
  ['suspended', 'Suspended'],
  ['test', 'Test'],
  ['unverified', 'Not verified'],
] as const;
type Filter = (typeof FILTERS)[number][0];

export default function AdminBusinesses() {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [page, setPage] = useState(1);
  const [adding, setAdding] = useState(false);
  const q = new URLSearchParams({ filter, page: String(page), pageSize: '25', ...(search.trim() ? { search: search.trim() } : {}) });
  const { data } = useSWR<{ items: Row[]; total: number; pageSize: number }>(`/admin/businesses?${q}`, fetcher, { keepPreviousData: true });

  return (
    <div className="space-y-5">
      <AdminHeader title="Businesses" sub={data ? `${n(data.total)} ${filter === 'all' ? 'in total' : 'match'}` : ' '}>
        <button className="btn-primary" onClick={() => setAdding(true)}>
          Add business
        </button>
      </AdminHeader>
      <CreateBusinessDialog open={adding} onClose={() => setAdding(false)} />
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <input
          className="field lg:max-w-sm"
          placeholder="Search name, city, owner email or phone"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
          aria-label="Search businesses"
        />
        <Segmented
          label="Filter"
          size="sm"
          value={filter}
          onChange={(v) => {
            setFilter(v);
            setPage(1);
          }}
          options={FILTERS}
        />
      </div>

      {!data ? (
        <div className="space-y-2">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="skeleton h-20" />
          ))}
        </div>
      ) : data.items.length === 0 ? (
        <p className="panel p-6 text-slate">No businesses match. Try another filter or search.</p>
      ) : (
        <>
          {/* Phones: cards. Wider screens: a table. */}
          <ul className="stagger space-y-2 md:hidden">
            {data.items.map((b) => (
              <li key={b.id}>
                <Link href={`/admin/businesses/${b.id}`} className="panel-link block p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate font-semibold">{b.name}</p>
                      <p className="truncate text-sm text-slate">{b.ownerEmail ?? 'No owner'}</p>
                    </div>
                    <StateChip b={b} />
                  </div>
                  <p className="mt-2 text-sm text-slate">
                    {[b.city, `${b.branches} branch${b.branches === 1 ? '' : 'es'}`, `${n(b.requests30d)} requests in 30d`, `joined ${date(b.createdAt)}`].filter(Boolean).join(', ')}
                  </p>
                </Link>
              </li>
            ))}
          </ul>
          <div className="panel hidden overflow-x-auto md:block">
            <table className="w-full text-left text-sm">
              <thead className="text-slate">
                <tr>
                  <th className="p-3 pl-4 font-semibold">Business</th>
                  <th className="p-3 font-semibold">Owner</th>
                  <th className="p-3 font-semibold">Plan</th>
                  <th className="p-3 text-right font-semibold">Branches</th>
                  <th className="p-3 text-right font-semibold">Requests 30d</th>
                  <th className="p-3 text-right font-semibold">Reviews</th>
                  <th className="p-3 pr-4 font-semibold">Last active</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((b) => (
                  <tr key={b.id} className="border-t border-line transition-colors hover:bg-paper">
                    <td className="p-3 pl-4">
                      <Link href={`/admin/businesses/${b.id}`} className="font-semibold hover:text-brand-ink">
                        {b.name}
                      </Link>
                      <p className="text-slate">
                        {[b.category, b.city].filter(Boolean).join(', ') || '–'}
                        {!b.onboarded && ' (setup not finished)'}
                      </p>
                    </td>
                    <td className="p-3">
                      <p>{b.ownerName ?? '–'}</p>
                      <p className="text-slate">{b.ownerEmail}</p>
                    </td>
                    <td className="p-3">
                      <StateChip b={b} />
                      <p className="mt-1 text-slate">
                        {b.state === 'trial' && b.trialEndsAt ? `ends ${date(b.trialEndsAt)}` : b.planName ?? ''}
                      </p>
                    </td>
                    <td className="p-3 text-right tabular-nums">{b.branches}</td>
                    <td className="p-3 text-right tabular-nums">{n(b.requests30d)}</td>
                    <td className="p-3 text-right tabular-nums">{n(b.reviews)}</td>
                    <td className="p-3 pr-4 text-slate">{b.lastRequestAt ? ago(b.lastRequestAt) : `joined ${ago(b.createdAt)}`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager page={page} pageSize={data.pageSize} total={data.total} onPage={setPage} noun="businesses" />
        </>
      )}
    </div>
  );
}

function StateChip({ b }: { b: Pick<Row, 'state' | 'isTest' | 'verified' | 'verificationRequested'> }) {
  const s = STATE_LABEL[b.state] ?? STATE_LABEL.none!;
  return (
    <span className="inline-flex flex-wrap gap-1">
      <Chip tone={s.tone === 'warn' ? 'warn' : s.tone}>{s.label}</Chip>
      {b.isTest && <Chip tone="muted">Test</Chip>}
      {!b.verified && <Chip tone="warn">{b.verificationRequested ? 'Wants verifying' : 'Not verified'}</Chip>}
    </span>
  );
}
