'use client';

import Link from 'next/link';
import useSWR from 'swr';
import { AdminHeader } from '@/components/admin/AdminShell';
import { BarList, Card, Funnel, Kpi, TrendChart } from '@/components/admin/charts';
import { n, rupees } from '@/components/admin/format';
import { RANGES, useRange } from '@/components/admin/useRange';
import { PageSkeleton, Segmented } from '@/components/ui';
import { fetcher } from '@/lib/api';

interface Overview {
  range: { days: number };
  kpis: {
    mrrPaise: number;
    arrPaise: number;
    revenuePaise: number;
    netRevenuePaise: number;
    gstPaise: number;
    costPaise: number;
    marginPaise: number;
    marginPct: number | null;
    businesses: number;
    suspended: number;
    paying: number;
    pastDue: number;
    trialing: number;
    complimentary: number;
    lapsed: number;
    users: number;
    blocked: number;
    activeUsers: number;
    conversionPct: number;
    newBusinesses: number;
    newUsers: number;
    requests: number;
    reviews: number;
    replies: number;
    feedback: number;
    visitors: number;
    pageViews: number;
    messages: number;
    aiCalls: number;
    previous: { revenuePaise: number; marginPaise: number; newBusinesses: number; newUsers: number; requests: number; reviews: number; visitors: number; pageViews: number };
  };
  costs: { whatsappPaise: number; smsPaise: number; aiPaise: number; paymentFeesPaise: number; infraPaise: number };
  series: { day: string; signups: number; businesses: number; revenuePaise: number; requests: number; reviews: number; visitors: number }[];
  funnel: { label: string; value: number }[];
  plans: { label: string; value: number }[];
  topBusinesses: { id: string; name: string; requests: number; reviews: number }[];
}

const money = (v: number) => rupees(v, true);

export default function AdminOverview() {
  const [days, setDays] = useRange();
  const { data, error } = useSWR<Overview>(`/admin/overview?days=${days}`, fetcher, { keepPreviousData: true });

  return (
    <div className="space-y-5">
      <AdminHeader title="Dashboard" sub="Money, growth and usage across every business. Test businesses are left out.">
        <Segmented label="Period" value={days} onChange={setDays} options={RANGES} />
      </AdminHeader>
      {error && <p className="text-chilli">Couldn’t load the numbers. {String(error.message ?? '')}</p>}
      {!data ? (
        <PageSkeleton />
      ) : (
        <>
          <div className="stagger grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
            <Kpi label="MRR" value={data.kpis.mrrPaise} format={money} note={`ARR ${money(data.kpis.arrPaise)}`} accent />
            <Kpi label={`Collected, ${days}d`} value={data.kpis.revenuePaise} format={money} previous={data.kpis.previous.revenuePaise} note={`GST ${money(data.kpis.gstPaise)}`} />
            <Kpi
              label="Margin"
              value={data.kpis.marginPaise}
              format={money}
              previous={data.kpis.previous.marginPaise}
              note={data.kpis.marginPct != null ? `${data.kpis.marginPct}% of net revenue` : 'after costs'}
            />
            <Kpi label="Costs" value={data.kpis.costPaise} format={money} invert note={<Link href="/admin/usage" className="underline underline-offset-4">breakdown</Link>} />
            <Kpi label="Paying businesses" value={data.kpis.paying} note={data.kpis.pastDue ? `${data.kpis.pastDue} payment retrying` : `of ${n(data.kpis.businesses)} total`} />
            <Kpi label="In free trial" value={data.kpis.trialing} note={`${data.kpis.complimentary} on a free plan`} />
            <Kpi label="New businesses" value={data.kpis.newBusinesses} previous={data.kpis.previous.newBusinesses} note={`${data.kpis.conversionPct}% paid`} />
            <Kpi label="Site visitors" value={data.kpis.visitors} previous={data.kpis.previous.visitors} note={`${n(data.kpis.pageViews)} page views`} />
          </div>

          <div className="grid gap-4 xl:grid-cols-[2fr_1fr]">
            <Card title="Growth" hint="New sign-ups and site visitors per day.">
              <TrendChart
                data={data.series}
                series={[
                  { key: 'visitors', label: 'Visitors', color: 'var(--chart-1)' },
                  { key: 'signups', label: 'Sign-ups', color: 'var(--chart-2)' },
                ]}
              />
            </Card>
            <Card title="Visitor to paying customer" hint={`Last ${days} days.`}>
              <Funnel steps={data.funnel} />
            </Card>
          </div>

          <div className="grid gap-4 xl:grid-cols-2">
            <Card title="Money collected" hint="Cashfree charges per day, GST included.">
              <TrendChart data={data.series} series={[{ key: 'revenuePaise', label: 'Collected', color: 'var(--chart-3)' }]} format={money} height={200} />
            </Card>
            <Card title="Product usage" hint="Review requests sent and Google reviews received per day, all businesses.">
              <TrendChart
                data={data.series}
                series={[
                  { key: 'requests', label: 'Requests', color: 'var(--chart-1)' },
                  { key: 'reviews', label: 'Reviews', color: 'var(--chart-2)' },
                ]}
                height={200}
              />
            </Card>
          </div>

          <div className="grid gap-4 lg:grid-cols-3">
            <Card title="Businesses by plan">
              <BarList rows={data.plans.map((p) => ({ label: p.label, value: p.value }))} />
              <p className="mt-4 text-sm text-slate">
                {n(data.kpis.users)} people, {n(data.kpis.activeUsers)} signed in this period
                {data.kpis.blocked ? `, ${data.kpis.blocked} blocked` : ''}
                {data.kpis.suspended ? `, ${data.kpis.suspended} suspended` : ''}
              </p>
            </Card>
            <Card title="Where the money goes" hint="Estimated from your cost settings.">
              <BarList
                color="var(--chart-4)"
                format={money}
                rows={[
                  { label: 'WhatsApp messages', value: data.costs.whatsappPaise },
                  { label: 'SMS', value: data.costs.smsPaise },
                  { label: 'AI replies & reports', value: data.costs.aiPaise },
                  { label: 'Payment gateway fees', value: data.costs.paymentFeesPaise },
                  { label: 'Hosting', value: data.costs.infraPaise },
                ].sort((a, b) => b.value - a.value)}
              />
            </Card>
            <Card title="Most active businesses" hint="By review requests sent.">
              {data.topBusinesses.length ? (
                <ul className="divide-y divide-line">
                  {data.topBusinesses.map((b) => (
                    <li key={b.id}>
                      <Link href={`/admin/businesses/${b.id}`} className="flex items-center justify-between gap-3 py-2.5 hover:text-brand-ink">
                        <span className="min-w-0 truncate font-semibold">{b.name}</span>
                        <span className="shrink-0 text-sm tabular-nums text-slate">
                          {n(b.requests)} request{b.requests === 1 ? '' : 's'}, {n(b.reviews)} review{b.reviews === 1 ? '' : 's'}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-slate">No requests sent yet in this period.</p>
              )}
            </Card>
          </div>

          <div className="stagger grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
            <Kpi label="Requests sent" value={data.kpis.requests} previous={data.kpis.previous.requests} />
            <Kpi label="Reviews received" value={data.kpis.reviews} previous={data.kpis.previous.reviews} note={`${n(data.kpis.replies)} replied`} />
            <Kpi label="Messages sent" value={data.kpis.messages} note="WhatsApp + SMS" />
            <Kpi label="AI calls" value={data.kpis.aiCalls} note={`${n(data.kpis.feedback)} private feedback`} />
          </div>
        </>
      )}
    </div>
  );
}
