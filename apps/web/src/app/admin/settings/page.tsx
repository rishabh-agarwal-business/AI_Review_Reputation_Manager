'use client';

import Link from 'next/link';
import { FormEvent, useEffect, useState } from 'react';
import useSWR from 'swr';
import { AdminHeader, useToast } from '@/components/admin/AdminShell';
import { Card } from '@/components/admin/charts';
import { ConfirmDialog } from '@/components/admin/Dialog';
import { api, ApiError, fetcher } from '@/lib/api';

interface Costs {
  whatsappPaise: number;
  smsPaise: number;
  aiInputPerMillionPaise: number;
  aiOutputPerMillionPaise: number;
  paymentFeePercent: number;
  infraMonthlyPaise: number;
}

const FIELDS: { key: keyof Costs; label: string; hint: string; unit: 'rupees' | 'percent' }[] = [
  { key: 'whatsappPaise', label: 'WhatsApp, per message', hint: 'Meta’s charge per template message in India.', unit: 'rupees' },
  { key: 'smsPaise', label: 'SMS, per message', hint: 'MSG91 rate on your plan.', unit: 'rupees' },
  { key: 'aiInputPerMillionPaise', label: 'AI input, per million tokens', hint: 'From your AI provider’s price page.', unit: 'rupees' },
  { key: 'aiOutputPerMillionPaise', label: 'AI output, per million tokens', hint: 'Output tokens usually cost more.', unit: 'rupees' },
  { key: 'paymentFeePercent', label: 'Payment gateway fee', hint: '18% GST on the fee is added automatically.', unit: 'percent' },
  { key: 'infraMonthlyPaise', label: 'Hosting, per month', hint: 'EC2 + RDS + domain + email, all in.', unit: 'rupees' },
];

interface SmokeResult {
  email: string;
  password: string;
  tenantId: string;
  reviewPage: string;
  staffLink: string;
  counts: Record<string, number>;
}

export default function AdminSettings() {
  const toast = useToast();
  const { data, mutate } = useSWR<Costs>('/admin/settings/costs', fetcher);
  const [form, setForm] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [smoke, setSmoke] = useState<SmokeResult | null>(null);

  useEffect(() => {
    if (data) setForm(Object.fromEntries(FIELDS.map((f) => [f.key, String(f.unit === 'rupees' ? data[f.key] / 100 : data[f.key])])));
  }, [data]);

  async function save(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const body = Object.fromEntries(FIELDS.map((f) => [f.key, f.unit === 'rupees' ? Math.round(Number(form[f.key]) * 100) : Number(form[f.key])]));
      await mutate(await api<Costs>('/admin/settings/costs', { method: 'PUT', body }), false);
      toast('Cost settings saved');
    } catch (err) {
      toast(err instanceof ApiError ? err.message : 'Couldn’t save', 'bad');
    } finally {
      setSaving(false);
    }
  }

  async function rebuild(whatsapp: string) {
    try {
      const r = await api<SmokeResult>('/admin/smoke-test', { body: whatsapp.trim() ? { ownerWhatsapp: whatsapp.replace(/[\s-]/g, '') } : {} });
      setSmoke(r);
      setConfirm(false);
      toast('Smoke-test account rebuilt');
    } catch (err) {
      toast(err instanceof ApiError ? err.message : 'Couldn’t rebuild it', 'bad');
    }
  }

  return (
    <div className="space-y-5">
      <AdminHeader title="Settings" />
      <div className="grid gap-4 xl:grid-cols-2">
        <Card title="Smoke-test account" hint="A full business with six months of data, for trying every feature on production.">
          <ul className="list-disc space-y-1 pl-5 text-sm text-slate">
            <li>3 branches, 5 staff, about 1,400 review requests, 450+ reviews in English, Hindi and Hinglish</li>
            <li>Private feedback, AI drafts, 5 monthly reports, 6 invoices, a free Multi-branch plan for a year</li>
            <li>Marked as a test business, so it never counts in revenue or usage numbers</li>
            <li>Its reviews aren’t on Google: posting a reply saves it here only</li>
          </ul>
          <p className="mt-3 text-sm text-slate">Rebuilding deletes the old smoke business and makes a new one with a fresh password. You are added as an owner too, so you can test it from your own login (switch business in the sidebar).</p>
          <button className="btn-primary mt-4" onClick={() => setConfirm(true)}>
            Rebuild smoke-test account
          </button>
          {smoke && (
            <div className="mt-4 rounded-[var(--radius-field)] border border-leaf/30 bg-leaf-soft p-4 text-sm">
              <p className="font-semibold text-leaf">Ready. Copy the password now: it isn’t shown again.</p>
              <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
                <dt className="text-slate">Email</dt>
                <dd className="font-semibold break-all">{smoke.email}</dd>
                <dt className="text-slate">Password</dt>
                <dd>
                  <code className="rounded bg-card px-1.5 py-0.5 font-semibold">{smoke.password}</code>{' '}
                  <button className="text-brand-ink underline underline-offset-4" onClick={() => navigator.clipboard?.writeText(smoke.password).then(() => toast('Password copied'))}>
                    Copy
                  </button>
                </dd>
                <dt className="text-slate">Data</dt>
                <dd>{Object.entries(smoke.counts).map(([k, v]) => `${v} ${k}`).join(', ')}</dd>
              </dl>
              <div className="mt-3 flex flex-wrap gap-2">
                <Link href={`/admin/businesses/${smoke.tenantId}`} className="btn-secondary py-1.5 text-sm">
                  Open in admin
                </Link>
                <a href={smoke.reviewPage} target="_blank" rel="noreferrer" className="btn-secondary py-1.5 text-sm">
                  Customer review page
                </a>
                <a href={smoke.staffLink} target="_blank" rel="noreferrer" className="btn-secondary py-1.5 text-sm">
                  Staff link
                </a>
              </div>
            </div>
          )}
        </Card>

        <Card title="Cost assumptions" hint="Used for the margin and cost numbers. Change them when your rates change.">
          {!data ? (
            <div className="skeleton h-72" />
          ) : (
            <form onSubmit={save} className="grid gap-4 sm:grid-cols-2">
              {FIELDS.map((f) => (
                <label key={f.key} className="block">
                  <span className="label">{f.label}</span>
                  <div className="relative mt-1">
                    {f.unit === 'rupees' && <span className="pointer-events-none absolute inset-y-0 left-3 grid place-items-center text-slate">₹</span>}
                    <input
                      className={`field tabular-nums ${f.unit === 'rupees' ? 'pl-7' : 'pr-8'}`}
                      inputMode="decimal"
                      value={form[f.key] ?? ''}
                      onChange={(e) => setForm((s) => ({ ...s, [f.key]: e.target.value }))}
                      required
                    />
                    {f.unit === 'percent' && <span className="pointer-events-none absolute inset-y-0 right-3 grid place-items-center text-slate">%</span>}
                  </div>
                  <span className="hint">{f.hint}</span>
                </label>
              ))}
              <div className="sm:col-span-2">
                <button className="btn-primary" disabled={saving}>
                  {saving ? 'Saving…' : 'Save cost settings'}
                </button>
              </div>
            </form>
          )}
        </Card>
      </div>

      <ConfirmDialog
        open={confirm}
        title="Rebuild the smoke-test account?"
        body="The current smoke business and everything in it is deleted and rebuilt with new data and a new password."
        confirmLabel="Rebuild it"
        field={{ label: 'Owner WhatsApp for alerts (optional)', placeholder: '+91 98765 43210' }}
        onConfirm={rebuild}
        onClose={() => setConfirm(false)}
      />
    </div>
  );
}
