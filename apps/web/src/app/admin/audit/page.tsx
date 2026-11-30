'use client';

import Link from 'next/link';
import { useState } from 'react';
import useSWR from 'swr';
import { AdminHeader } from '@/components/admin/AdminShell';
import { ACTION_LABEL, date } from '@/components/admin/format';
import { Pager } from '@/components/Pager';
import { Segmented } from '@/components/ui';
import { fetcher } from '@/lib/api';

interface Entry {
  id: string;
  action: string;
  meta: Record<string, unknown> | null;
  createdAt: string;
  actor: string | null;
  tenantId: string | null;
  business: string | null;
}

const FILTERS = [
  ['', 'Everything'],
  ['support', 'Support access'],
  ['plan', 'Plans'],
  ['trial', 'Trials'],
  ['tenant', 'Suspensions'],
  ['user', 'People'],
  ['business', 'Business edits'],
] as const;

/** Readable summary of an entry's details (reason, days, plan, email…). */
function details(meta: Record<string, unknown> | null) {
  if (!meta) return null;
  const parts: string[] = [];
  if (typeof meta.reason === 'string' && meta.reason) parts.push(`“${meta.reason}”`);
  if (typeof meta.days === 'number') parts.push(`${meta.days} days`);
  if (typeof meta.plan === 'string') parts.push(meta.plan);
  if (typeof meta.email === 'string') parts.push(meta.email);
  if (typeof meta.name === 'string') parts.push(meta.name);
  if (typeof meta.role === 'string') parts.push(meta.role);
  return parts.join(', ') || null;
}

export default function AdminAudit() {
  const [action, setAction] = useState<string>('');
  const [page, setPage] = useState(1);
  const q = new URLSearchParams({ page: String(page), pageSize: '30', ...(action ? { action } : {}) });
  const { data } = useSWR<{ items: Entry[]; total: number; pageSize: number }>(`/admin/audit-log?${q}`, fetcher, { keepPreviousData: true });

  return (
    <div className="space-y-5">
      <AdminHeader title="Audit log" sub="Every change made by platform staff, newest first." />
      <Segmented
        label="Filter"
        size="sm"
        value={action}
        onChange={(v) => {
          setAction(v);
          setPage(1);
        }}
        options={FILTERS}
      />
      {!data ? (
        <div className="skeleton h-96" />
      ) : data.items.length === 0 ? (
        <p className="panel p-6 text-slate">Nothing recorded yet.</p>
      ) : (
        <>
          <ol className="panel divide-y divide-line">
            {data.items.map((e) => (
              <li key={e.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-4 py-3 text-sm">
                <div className="min-w-0">
                  <p className="font-semibold">
                    {ACTION_LABEL[e.action] ?? e.action}
                    {e.business && (
                      <>
                        {' '}
                        <Link href={`/admin/businesses/${e.tenantId}`} className="text-brand-ink hover:underline">
                          {e.business}
                        </Link>
                      </>
                    )}
                  </p>
                  {details(e.meta) && <p className="text-slate">{details(e.meta)}</p>}
                </div>
                <p className="shrink-0 text-slate">
                  {e.actor ?? 'System'}, {date(e.createdAt, true)}
                </p>
              </li>
            ))}
          </ol>
          <Pager page={page} pageSize={data.pageSize} total={data.total} onPage={setPage} noun="entries" />
        </>
      )}
    </div>
  );
}
