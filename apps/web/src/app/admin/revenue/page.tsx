'use client';

import Link from 'next/link';
import { useState } from 'react';
import useSWR from 'swr';
import { AdminHeader } from '@/components/admin/AdminShell';
import { BarList, Card, Kpi } from '@/components/admin/charts';
import { date, n, rupees } from '@/components/admin/format';
import { RANGES, useRange } from '@/components/admin/useRange';
import { Pager } from '@/components/Pager';
import { PageSkeleton, Segmented } from '@/components/ui';
import { fetcher } from '@/lib/api';

interface Revenue {
  mrrPaise: number;
  byPlan: { plan: string; name: string; subscribers: number; mrrPaise: number }[];
  period: { grossPaise: number; netPaise: number; charges: number; customers: number };
  invoices: {
    items: { id: string; number: string; description: string; totalPaise: number; taxablePaise: number; gstPaise: number; issuedAt: string; paymentId: string; tenantId: string; business: string }[];
    total: number;
    page: number;
    pageSize: number;
  };
}

export default function AdminRevenue() {
  const [days, setDays] = useRange();
  const [page, setPage] = useState(1);
  const { data } = useSWR<Revenue>(`/admin/revenue?days=${days}&page=${page}&pageSize=20`, fetcher, { keepPreviousData: true });
  const money = (v: number) => rupees(v, true);

  return (
    <div className="space-y-5">
      <AdminHeader title="Revenue" sub="Recurring revenue from Razorpay subscriptions and every GST invoice issued.">
        <Segmented label="Period" value={days} onChange={setDays} options={RANGES} />
      </AdminHeader>
      {!data ? (
        <PageSkeleton />
      ) : (
        <>
          <div className="stagger grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
            <Kpi label="MRR" value={data.mrrPaise} format={money} note={`ARR ${money(data.mrrPaise * 12)}`} accent />
            <Kpi label={`Collected, ${days}d`} value={data.period.grossPaise} format={money} note="GST included" />
            <Kpi label="Net of GST" value={data.period.netPaise} format={money} note={`GST ${money(data.period.grossPaise - data.period.netPaise)}`} />
            <Kpi label="Charges" value={data.period.charges} note={`${n(data.period.customers)} businesses paid`} />
          </div>
          <div className="grid gap-4 lg:grid-cols-[1fr_2fr]">
            <Card title="MRR by plan" hint="Active Razorpay subscriptions, before GST.">
              <BarList
                format={money}
                rows={data.byPlan.map((p) => ({ label: p.name, value: p.mrrPaise, sub: `(${p.subscribers})` }))}
                empty="No paying subscriptions yet."
              />
            </Card>
            <Card title="Invoices" hint={`${n(data.invoices.total)} in total, newest first.`}>
              {data.invoices.items.length ? (
                <div className="-mx-4 overflow-x-auto sm:-mx-5">
                  <table className="w-full min-w-[640px] text-left text-sm">
                    <thead className="text-slate">
                      <tr>
                        <th className="px-4 py-2 font-semibold sm:px-5">Invoice</th>
                        <th className="py-2 font-semibold">Business</th>
                        <th className="py-2 font-semibold">Date</th>
                        <th className="py-2 text-right font-semibold">GST</th>
                        <th className="px-4 py-2 text-right font-semibold sm:px-5">Total</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.invoices.items.map((i) => (
                        <tr key={i.id} className="border-t border-line">
                          <td className="px-4 py-2.5 sm:px-5">
                            <p className="font-semibold">{i.number}</p>
                            <p className="text-xs text-slate">{i.paymentId}</p>
                          </td>
                          <td className="py-2.5">
                            <Link href={`/admin/businesses/${i.tenantId}`} className="font-semibold hover:text-brand-ink">
                              {i.business}
                            </Link>
                          </td>
                          <td className="py-2.5 text-slate">{date(i.issuedAt)}</td>
                          <td className="py-2.5 text-right tabular-nums text-slate">{rupees(i.gstPaise)}</td>
                          <td className="px-4 py-2.5 text-right font-semibold tabular-nums sm:px-5">{rupees(i.totalPaise)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="text-sm text-slate">No invoices yet. They appear here after the first Razorpay charge.</p>
              )}
              <Pager page={page} pageSize={data.invoices.pageSize} total={data.invoices.total} onPage={setPage} noun="invoices" />
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
