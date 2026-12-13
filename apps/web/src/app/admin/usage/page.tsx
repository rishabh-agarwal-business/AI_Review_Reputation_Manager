'use client';

import Link from 'next/link';
import useSWR from 'swr';
import { AdminHeader } from '@/components/admin/AdminShell';
import { BarList, Card, Kpi } from '@/components/admin/charts';
import { ago, n, rupees } from '@/components/admin/format';
import { RANGES, useRange } from '@/components/admin/useRange';
import { PageSkeleton, Segmented } from '@/components/ui';
import { fetcher } from '@/lib/api';

interface Usage {
  totals: {
    grossPaise: number;
    netPaise: number;
    costPaise: number;
    marginPaise: number;
    marginPct: number | null;
    costs: { whatsappPaise: number; smsPaise: number; aiPaise: number; paymentFeesPaise: number; infraPaise: number };
    messages: { whatsapp: number; sms: number };
    ai: { calls: number; inputTokens: number; outputTokens: number };
  };
  messages: { template: string; channel: string; total: number; delivered: number; read: number; failed: number; simulated: number }[];
  ai: { feature: string; calls: number; errors: number; inputTokens: number; outputTokens: number; avgLatencyMs: number; simulated: number; costPaise: number }[];
  businesses: { id: string; name: string; whatsapp: number; sms: number; aiTokens: number; costPaise: number; revenuePaise: number; marginPaise: number }[];
  reviewPage: { source: string; visits: number; toGoogle: number; toFeedback: number }[];
  failures: { id: string; business: string; template: string; channel: string | null; error: string | null; createdAt: string }[];
  syncErrors: { id: string; name: string; business: string; error: string; syncedAt: string | null }[];
}

const SOURCE: Record<string, string> = { request: 'WhatsApp/SMS link', qr: 'QR stand', nfc: 'NFC card', link: 'Shared link' };

export default function AdminUsage() {
  const [days, setDays] = useRange();
  const { data } = useSWR<Usage>(`/admin/usage?days=${days}`, fetcher, { keepPreviousData: true });
  const money = (v: number) => rupees(v, true);

  return (
    <div className="space-y-5">
      <AdminHeader title="Usage & costs" sub={<>What each business costs to serve and what it pays. Rates come from <Link href="/admin/settings" className="underline underline-offset-4">Settings</Link>.</>}>
        <Segmented label="Period" value={days} onChange={setDays} options={RANGES} />
      </AdminHeader>
      {!data ? (
        <PageSkeleton />
      ) : (
        <>
          <div className="stagger grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
            <Kpi label="Net revenue" value={data.totals.netPaise} format={money} note="before GST" accent />
            <Kpi label="Total cost" value={data.totals.costPaise} format={money} invert />
            <Kpi label="Margin" value={data.totals.marginPaise} format={money} note={data.totals.marginPct != null ? `${data.totals.marginPct}%` : undefined} />
            <Kpi label="Messages billed" value={data.totals.messages.whatsapp + data.totals.messages.sms} note={`${n(data.totals.messages.sms)} by SMS`} />
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card title="Cost breakdown">
              <BarList
                color="var(--chart-4)"
                format={money}
                rows={[
                  { label: 'WhatsApp', value: data.totals.costs.whatsappPaise, sub: `(${n(data.totals.messages.whatsapp)})` },
                  { label: 'SMS', value: data.totals.costs.smsPaise, sub: `(${n(data.totals.messages.sms)})` },
                  { label: 'AI', value: data.totals.costs.aiPaise, sub: `(${n(data.totals.ai.calls)} calls)` },
                  { label: 'Payment gateway fees', value: data.totals.costs.paymentFeesPaise },
                  { label: 'Hosting', value: data.totals.costs.infraPaise },
                ]}
              />
            </Card>
            <Card title="Review page visits" hint="How customers reached the rating page, and where they went.">
              <BarList rows={data.reviewPage.map((s) => ({ label: SOURCE[s.source] ?? s.source, value: s.visits, sub: `(${n(s.toGoogle)} to Google)` }))} color="var(--chart-2)" />
            </Card>
          </div>

          <Card title="Cost and revenue per business" hint="Businesses with any cost or payment in this period, most expensive first.">
            <div className="-mx-4 overflow-x-auto sm:-mx-5">
              <table className="w-full min-w-[640px] text-left text-sm">
                <thead className="text-slate">
                  <tr>
                    <th className="px-4 py-2 font-semibold sm:px-5">Business</th>
                    <th className="py-2 text-right font-semibold">WhatsApp</th>
                    <th className="py-2 text-right font-semibold">SMS</th>
                    <th className="py-2 text-right font-semibold">AI tokens</th>
                    <th className="py-2 text-right font-semibold">Cost</th>
                    <th className="py-2 text-right font-semibold">Paid</th>
                    <th className="px-4 py-2 text-right font-semibold sm:px-5">Margin</th>
                  </tr>
                </thead>
                <tbody>
                  {data.businesses.map((b) => (
                    <tr key={b.id} className="border-t border-line">
                      <td className="px-4 py-2.5 sm:px-5">
                        <Link href={`/admin/businesses/${b.id}`} className="font-semibold hover:text-brand-ink">
                          {b.name}
                        </Link>
                      </td>
                      <td className="py-2.5 text-right tabular-nums">{n(b.whatsapp)}</td>
                      <td className="py-2.5 text-right tabular-nums">{n(b.sms)}</td>
                      <td className="py-2.5 text-right tabular-nums">{n(b.aiTokens)}</td>
                      <td className="py-2.5 text-right tabular-nums">{rupees(b.costPaise)}</td>
                      <td className="py-2.5 text-right tabular-nums">{rupees(b.revenuePaise)}</td>
                      <td className={`px-4 py-2.5 text-right font-semibold tabular-nums sm:px-5 ${b.marginPaise < 0 ? 'text-chilli' : 'text-leaf'}`}>{rupees(b.marginPaise)}</td>
                    </tr>
                  ))}
                  {!data.businesses.length && (
                    <tr>
                      <td colSpan={7} className="px-4 py-4 text-slate sm:px-5">
                        No usage yet in this period.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </Card>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card title="Messages by template">
              <div className="-mx-4 overflow-x-auto sm:-mx-5">
                <table className="w-full min-w-[460px] text-left text-sm">
                  <thead className="text-slate">
                    <tr>
                      <th className="px-4 py-2 font-semibold sm:px-5">Template</th>
                      <th className="py-2 text-right font-semibold">Sent</th>
                      <th className="py-2 text-right font-semibold">Delivered</th>
                      <th className="py-2 text-right font-semibold">Read</th>
                      <th className="px-4 py-2 text-right font-semibold sm:px-5">Failed</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.messages.map((m) => (
                      <tr key={m.template + m.channel} className="border-t border-line">
                        <td className="px-4 py-2 sm:px-5">
                          <span className="font-semibold">{m.template}</span> <span className="text-slate">{m.channel}</span>
                          {m.simulated > 0 && <span className="ml-1 text-xs text-slate">({n(m.simulated)} simulated)</span>}
                        </td>
                        <td className="py-2 text-right tabular-nums">{n(m.total)}</td>
                        <td className="py-2 text-right tabular-nums">{n(m.delivered)}</td>
                        <td className="py-2 text-right tabular-nums">{n(m.read)}</td>
                        <td className={`px-4 py-2 text-right tabular-nums sm:px-5 ${m.failed ? 'font-semibold text-chilli' : ''}`}>{n(m.failed)}</td>
                      </tr>
                    ))}
                    {!data.messages.length && (
                      <tr>
                        <td colSpan={5} className="px-4 py-3 text-slate sm:px-5">
                          No messages in this period.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </Card>
            <Card title="AI calls by feature">
              <div className="-mx-4 overflow-x-auto sm:-mx-5">
                <table className="w-full min-w-[460px] text-left text-sm">
                  <thead className="text-slate">
                    <tr>
                      <th className="px-4 py-2 font-semibold sm:px-5">Feature</th>
                      <th className="py-2 text-right font-semibold">Calls</th>
                      <th className="py-2 text-right font-semibold">Errors</th>
                      <th className="py-2 text-right font-semibold">Avg time</th>
                      <th className="px-4 py-2 text-right font-semibold sm:px-5">Cost</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.ai.map((a) => (
                      <tr key={a.feature} className="border-t border-line">
                        <td className="px-4 py-2 font-semibold sm:px-5">{a.feature.replace(/_/g, ' ')}</td>
                        <td className="py-2 text-right tabular-nums">{n(a.calls)}</td>
                        <td className={`py-2 text-right tabular-nums ${a.errors ? 'text-chilli' : ''}`}>{n(a.errors)}</td>
                        <td className="py-2 text-right tabular-nums">{(a.avgLatencyMs / 1000).toFixed(1)}s</td>
                        <td className="px-4 py-2 text-right tabular-nums sm:px-5">{rupees(a.costPaise)}</td>
                      </tr>
                    ))}
                    {!data.ai.length && (
                      <tr>
                        <td colSpan={5} className="px-4 py-3 text-slate sm:px-5">
                          No AI calls in this period.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </Card>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card title="Failed messages" hint="Latest sends that didn’t reach the customer.">
              {data.failures.length ? (
                <ul className="divide-y divide-line text-sm">
                  {data.failures.map((f) => (
                    <li key={f.id} className="py-2">
                      <p className="flex justify-between gap-3">
                        <span className="font-semibold">{f.business}</span>
                        <span className="shrink-0 text-slate">{ago(f.createdAt)}</span>
                      </p>
                      <p className="text-slate">
                        {f.template} by {f.channel ?? 'WhatsApp'}: <span className="text-chilli">{f.error ?? 'unknown error'}</span>
                      </p>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-slate">No failed messages. Good.</p>
              )}
            </Card>
            <Card title="Google sync problems" hint="Branches whose reviews couldn’t be fetched.">
              {data.syncErrors.length ? (
                <ul className="divide-y divide-line text-sm">
                  {data.syncErrors.map((s) => (
                    <li key={s.id} className="py-2">
                      <p className="font-semibold">
                        {s.business}: {s.name}
                      </p>
                      <p className="text-chilli">{s.error}</p>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-slate">Every linked branch is syncing.</p>
              )}
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
