'use client';

import Link from 'next/link';
import { useState } from 'react';
import useSWR from 'swr';
import { Chip } from '@/components/Chip';
import { Pager } from '@/components/Pager';
import { PageLoader, Segmented } from '@/components/ui';
import { api, fetcher } from '@/lib/api';
import { rupees } from '@/lib/gst';
import { formatPhone, timeAgo } from '@/lib/labels';

type Status = 'new' | 'confirmed' | 'completed' | 'cancelled';
interface Order {
  id: string;
  number: number;
  kind: 'order' | 'booking';
  conversationId: string | null;
  channel: 'whatsapp' | 'call';
  customerPhone: string;
  customerName: string | null;
  lines: { name: string; qty: number; pricePaise: number | null }[];
  totalPaise: number | null;
  address: string | null;
  preferredTime: string | null;
  notes: string | null;
  status: Status;
  createdAt: string;
}

const STATUS: Record<Status, { label: string; tone: 'info' | 'good' | 'muted' | 'bad' }> = {
  new: { label: 'New', tone: 'info' },
  confirmed: { label: 'Confirmed', tone: 'good' },
  completed: { label: 'Done', tone: 'muted' },
  cancelled: { label: 'Cancelled', tone: 'bad' },
};
const NEXT: Record<Status, Status[]> = { new: ['confirmed', 'cancelled'], confirmed: ['completed', 'cancelled'], completed: [], cancelled: ['new'] };
const ACTION: Record<Status, string> = { new: 'Reopen', confirmed: 'Confirm', completed: 'Mark done', cancelled: 'Cancel' };

export default function OrdersPage() {
  const [status, setStatus] = useState<Status | ''>('new');
  const [page, setPage] = useState(1);
  const { data, mutate } = useSWR<{ items: Order[]; total: number; pageSize: number }>(`/sales-agent/orders?page=${page}${status ? `&status=${status}` : ''}`, fetcher, {
    refreshInterval: 15_000,
    keepPreviousData: true,
  });

  async function move(o: Order, to: Status) {
    if (to === 'cancelled' && !window.confirm(`Cancel ${o.kind} #${o.number}? Let the customer know in the chat.`)) return;
    await api(`/sales-agent/orders/${o.id}`, { method: 'PATCH', body: { status: to } });
    await mutate();
  }

  return (
    <div className="max-w-3xl">
      <h1 className="text-3xl">Orders and bookings</h1>
      <p className="mt-1 text-slate">Taken by your WhatsApp assistant and phone receptionist. Confirm each one with the customer.</p>
      <div className="mt-4">
        <Segmented
          label="Status"
          value={status}
          onChange={(v) => {
            setStatus(v);
            setPage(1);
          }}
          options={[
            ['new', 'New'],
            ['confirmed', 'Confirmed'],
            ['completed', 'Done'],
            ['cancelled', 'Cancelled'],
            ['', 'All'],
          ]}
        />
      </div>
      {!data ? (
        <PageLoader />
      ) : !data.items.length ? (
        <p className="mt-6 text-slate">
          Nothing here yet.{' '}
          {status === 'new' && (
            <Link href="/dashboard/agent" className="underline underline-offset-4">
              Try the assistant in the test chat
            </Link>
          )}
        </p>
      ) : (
        <ul className="mt-4 space-y-3">
          {data.items.map((o) => (
            <li key={o.id} className="panel p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="font-semibold">
                    {o.kind === 'order' ? 'Order' : 'Booking'} #{o.number} · {o.customerName ?? (o.customerPhone === 'unknown' ? 'Caller' : formatPhone(o.customerPhone))}
                  </p>
                  <p className="text-sm text-slate">
                    {o.customerPhone === 'unknown' ? 'Number hidden' : formatPhone(o.customerPhone)} · {o.channel === 'call' ? 'by phone' : 'on WhatsApp'} · {timeAgo(o.createdAt)}
                  </p>
                </div>
                <Chip tone={STATUS[o.status].tone}>{STATUS[o.status].label}</Chip>
              </div>
              <ul className="mt-3 text-sm">
                {o.lines.map((l, i) => (
                  <li key={i} className="flex justify-between gap-3">
                    <span>
                      {l.qty} × {l.name}
                    </span>
                    <span className="tabular-nums text-slate">{l.pricePaise != null ? rupees(l.pricePaise * l.qty) : 'on request'}</span>
                  </li>
                ))}
              </ul>
              {o.totalPaise != null && <p className="mt-1 text-right font-semibold tabular-nums">{rupees(o.totalPaise)}</p>}
              {(o.address || o.preferredTime || o.notes) && (
                <dl className="mt-2 grid gap-x-3 text-sm sm:grid-cols-[auto_1fr]">
                  {o.preferredTime && (
                    <>
                      <dt className="text-slate">When</dt>
                      <dd>{o.preferredTime}</dd>
                    </>
                  )}
                  {o.address && (
                    <>
                      <dt className="text-slate">Address</dt>
                      <dd>{o.address}</dd>
                    </>
                  )}
                  {o.notes && (
                    <>
                      <dt className="text-slate">Notes</dt>
                      <dd>{o.notes}</dd>
                    </>
                  )}
                </dl>
              )}
              <div className="mt-3 flex flex-wrap gap-1">
                {o.conversationId && (
                  <Link href={`/dashboard/chats?id=${o.conversationId}`} className="btn-secondary py-1.5 text-sm">
                    Open chat
                  </Link>
                )}
                {NEXT[o.status].map((to) => (
                  <button key={to} className={`btn-ghost text-sm ${to === 'cancelled' ? 'hover:text-chilli' : ''}`} onClick={() => move(o, to)}>
                    {ACTION[to]}
                  </button>
                ))}
              </div>
            </li>
          ))}
        </ul>
      )}
      {data && <Pager page={page} pageSize={data.pageSize} total={data.total} onPage={setPage} noun="orders" />}
    </div>
  );
}
