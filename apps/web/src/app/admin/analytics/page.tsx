'use client';

import useSWR from 'swr';
import { AdminHeader } from '@/components/admin/AdminShell';
import { BarList, Card, HourColumns, TrendChart } from '@/components/admin/charts';
import { n } from '@/components/admin/format';
import { RANGES, useRange } from '@/components/admin/useRange';
import { PageSkeleton, Segmented } from '@/components/ui';
import { fetcher } from '@/lib/api';

interface Traffic {
  series: { day: string; pageViews: number; visitors: number }[];
  topPages: { path: string; views: number; visitors: number }[];
  referrers: { source: string; visitors: number }[];
  campaigns: { campaign: string; source: string; visitors: number; signups: number }[];
  devices: { device: string; visitors: number }[];
  countries: { country: string; visitors: number }[];
  clicks: { label: string; path: string; clicks: number; visitors: number }[];
  hours: { hour: number; views: number }[];
}

const CLICK_LABEL: Record<string, string> = {
  hero_trial: 'Hero: Start free trial',
  nav_trial: 'Top bar: Free trial',
  nav_sign_in: 'Top bar: Sign in',
  footer_cta_trial: 'Bottom: Start free trial',
  footer_link_trial: 'Footer: Start free trial',
  footer_sign_in: 'Footer: Sign in',
  pricing_trial_starter: 'Pricing: Starter',
  pricing_trial_growth: 'Pricing: Growth',
  pricing_trial_multi: 'Pricing: Multi-branch',
};

export default function AdminTraffic() {
  const [days, setDays] = useRange();
  const { data } = useSWR<Traffic>(`/admin/traffic?days=${days}`, fetcher, { keepPreviousData: true });
  const totalVisitors = data?.series.reduce((a, d) => a + d.visitors, 0) ?? 0;
  const totalViews = data?.series.reduce((a, d) => a + d.pageViews, 0) ?? 0;

  return (
    <div className="space-y-5">
      <AdminHeader title="Traffic & clicks" sub="Who visits the site, from where, and which buttons they press. Anonymous, no cookies.">
        <Segmented label="Period" value={days} onChange={setDays} options={RANGES} />
      </AdminHeader>
      {!data ? (
        <PageSkeleton />
      ) : (
        <>
          <Card title="Visitors and page views" hint={`${n(totalVisitors)} visitor-days and ${n(totalViews)} page views in the last ${days} days.`}>
            <TrendChart
              data={data.series}
              series={[
                { key: 'pageViews', label: 'Page views', color: 'var(--chart-1)' },
                { key: 'visitors', label: 'Visitors', color: 'var(--chart-2)' },
              ]}
            />
          </Card>
          <div className="grid gap-4 lg:grid-cols-2">
            <Card title="Button clicks" hint="Every tracked call-to-action, most clicked first.">
              <BarList
                rows={data.clicks.map((c) => ({ label: CLICK_LABEL[c.label] ?? c.label, value: c.clicks, sub: `(${n(c.visitors)} people)` }))}
                empty="No clicks recorded yet."
              />
            </Card>
            <Card title="Top pages">
              <BarList rows={data.topPages.map((p) => ({ label: p.path, value: p.views, sub: `(${n(p.visitors)} people)` }))} empty="No page views yet." />
            </Card>
            <Card title="Where visitors come from" hint="UTM source, else the referring site.">
              <BarList rows={data.referrers.map((r) => ({ label: r.source, value: r.visitors }))} color="var(--chart-2)" />
            </Card>
            <Card title="Campaigns" hint="Links tagged with utm_campaign.">
              {data.campaigns.length ? (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[360px] text-left text-sm">
                    <thead className="text-slate">
                      <tr>
                        <th className="py-2 font-semibold">Campaign</th>
                        <th className="py-2 font-semibold">Source</th>
                        <th className="py-2 text-right font-semibold">Visitors</th>
                        <th className="py-2 text-right font-semibold">Sign-ups</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.campaigns.map((c) => (
                        <tr key={c.campaign + c.source} className="border-t border-line">
                          <td className="py-2 font-semibold">{c.campaign}</td>
                          <td className="py-2 text-slate">{c.source || '–'}</td>
                          <td className="py-2 text-right tabular-nums">{n(c.visitors)}</td>
                          <td className="py-2 text-right tabular-nums">{n(c.signups)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="text-sm text-slate">
                  None yet. Add <code className="rounded bg-paper px-1">?utm_source=instagram&amp;utm_campaign=launch</code> to links you share.
                </p>
              )}
            </Card>
            <Card title="Devices">
              <BarList rows={data.devices.map((d) => ({ label: d.device[0]!.toUpperCase() + d.device.slice(1), value: d.visitors }))} color="var(--chart-3)" />
            </Card>
            <Card title="Countries">
              <BarList rows={data.countries.map((c) => ({ label: c.country, value: c.visitors }))} color="var(--chart-3)" />
            </Card>
          </div>
          <Card title="When people visit" hint="Page views by hour, India time.">
            <HourColumns data={data.hours} />
          </Card>
        </>
      )}
    </div>
  );
}
