'use client';

import Link from 'next/link';
import { useState } from 'react';
import useSWR from 'swr';
import { AdminHeader } from '@/components/admin/AdminShell';
import { ago, date, n } from '@/components/admin/format';
import { Chip } from '@/components/Chip';
import { Pager } from '@/components/Pager';
import { Segmented } from '@/components/ui';
import { fetcher } from '@/lib/api';

interface Row {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  isPlatformAdmin: boolean;
  blocked: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  businesses: number;
  firstBusiness: string | null;
  firstBusinessId: string | null;
  sessions: number;
}

const FILTERS = [
  ['all', 'Everyone'],
  ['admins', 'Platform admins'],
  ['blocked', 'Blocked'],
  ['no_business', 'No business'],
] as const;
type Filter = (typeof FILTERS)[number][0];

export default function AdminUsers() {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [page, setPage] = useState(1);
  const q = new URLSearchParams({ filter, page: String(page), pageSize: '25', ...(search.trim() ? { search: search.trim() } : {}) });
  const { data } = useSWR<{ items: Row[]; total: number; pageSize: number }>(`/admin/users?${q}`, fetcher, { keepPreviousData: true });

  return (
    <div className="space-y-5">
      <AdminHeader title="People" sub={data ? `${n(data.total)} ${filter === 'all' ? 'accounts' : 'match'}` : ' '} />
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <input
          className="field lg:max-w-sm"
          placeholder="Search name, email or phone"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
          aria-label="Search people"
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
            <div key={i} className="skeleton h-16" />
          ))}
        </div>
      ) : data.items.length === 0 ? (
        <p className="panel p-6 text-slate">Nobody matches.</p>
      ) : (
        <>
          <ul className="stagger panel divide-y divide-line overflow-hidden">
            {data.items.map((u) => (
              <li key={u.id}>
                <Link href={`/admin/users/${u.id}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 transition-colors hover:bg-paper">
                  <span className="grid size-9 shrink-0 place-items-center rounded-full bg-brand-soft text-sm font-bold text-brand-ink" aria-hidden="true">
                    {u.name.trim().charAt(0).toUpperCase()}
                  </span>
                  <span className="min-w-0 flex-1 basis-48">
                    <span className="flex flex-wrap items-center gap-1.5 font-semibold">
                      {u.name}
                      {u.isPlatformAdmin && <Chip tone="info">Admin</Chip>}
                      {u.blocked && <Chip tone="bad">Blocked</Chip>}
                    </span>
                    <span className="block truncate text-sm text-slate">
                      {u.email}
                      {u.phone ? `, ${u.phone}` : ''}
                    </span>
                  </span>
                  <span className="basis-40 text-sm text-slate">
                    {u.firstBusiness ? `${u.firstBusiness}${u.businesses > 1 ? ` +${u.businesses - 1}` : ''}` : 'No business'}
                  </span>
                  <span className="basis-32 text-sm text-slate sm:text-right">
                    Signed in {ago(u.lastLoginAt)}
                    <span className="block text-xs">joined {date(u.createdAt)}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          <Pager page={page} pageSize={data.pageSize} total={data.total} onPage={setPage} noun="people" />
        </>
      )}
    </div>
  );
}
