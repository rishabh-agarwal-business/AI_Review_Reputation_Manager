'use client';

import Link from 'next/link';
import Script from 'next/script';
import { FormEvent, useEffect, useState } from 'react';
import useSWR from 'swr';
import { Chip } from '@/components/Chip';
import { Field, FormError } from '@/components/Field';
import { Pager } from '@/components/Pager';
import { api, ApiError, fetcher, fieldErrors } from '@/lib/api';
import { GST_STATES, rupees } from '@/lib/gst';
import { Select } from '@/components/Select';
import { PageLoader } from '@/components/ui';

interface Plan {
  key: string;
  name: string;
  summary: string;
  features: string[];
  perUnit: boolean;
  monthly: number;
  yearly: number;
  gstRate: number;
  available: { monthly: boolean; yearly: boolean };
}
interface Overview {
  entitlements: { plan: string; planName: string; status: string; active: boolean; trial: boolean; trialEndsAt: string | null; currentPeriodEnd: string | null; quantity: number };
  subscription: { plan: string; interval: string; quantity: number; status: string; cancelAtPeriodEnd: boolean; currentPeriodEnd: string | null; hasPaymentMethod: boolean } | null;
  profile: { legalName: string; gstin: string | null; stateCode: string; address: string; email: string } | null;
  plans: Plan[];
  checkout: { enabled: boolean; mode: 'sandbox' | 'production' };
}

declare global {
  interface Window {
    Cashfree?: (opts: { mode: 'sandbox' | 'production' }) => {
      subscriptionsCheckout: (opts: { subsSessionId: string; redirectTarget?: '_self' | '_blank' | '_top' }) => Promise<{ error?: { message?: string } } | undefined>;
    };
  }
}

const fmtDate = (s: string | null) => (s ? new Date(s).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' }) : '');

export default function BillingPage() {
  const { data, mutate } = useSWR<Overview>('/billing', fetcher);
  const [invoicePage, setInvoicePage] = useState(1);
  const { data: invoices } = useSWR<{
    items: { id: string; number: string; total: number; description: string; issuedAt: string }[];
    total: number;
    pageSize: number;
  }>(`/billing/invoices?page=${invoicePage}`, fetcher, { keepPreviousData: true });
  const [interval, setInterval] = useState<'monthly' | 'yearly'>('monthly');
  const [quantity, setQuantity] = useState(2);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  // Checkout problems show right under the plan buttons, where the person just clicked.
  const [checkoutError, setCheckoutErrorState] = useState<string | null>(null);
  const setCheckoutError = (m: string | null) => {
    setCheckoutErrorState(m);
    if (m) requestAnimationFrame(() => document.getElementById('checkout-error')?.scrollIntoView({ behavior: 'smooth', block: 'center' }));
  };
  const { data: business } = useSWR<{ ownerWhatsapp: string | null }>('/business', fetcher);
  const [phone, setPhone] = useState<string | null>(null);

  // Back from Cashfree's checkout: confirm the subscription's state with Cashfree, then tidy the URL.
  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.get('checkout') !== 'done') return;
    url.searchParams.delete('checkout');
    window.history.replaceState(null, '', url.pathname + (url.search || ''));
    api<{ active: boolean; trial: boolean }>('/billing/refresh', { method: 'POST' })
      .then(async () => {
        await mutate();
        setNotice('Thanks! Your payment method is set up. It can take a minute for the plan to show as active.');
      })
      .catch(() => setError('We couldn’t confirm the payment yet. If you approved it, it will show here within a few minutes.'));
  }, [mutate]);

  if (!data) return <PageLoader />;
  const mobile = phone ?? business?.ownerWhatsapp ?? '';
  const e = data.entitlements;
  const sub = data.subscription;
  const paidThrough = !!sub?.currentPeriodEnd && new Date(sub.currentPeriodEnd).getTime() > Date.now();
  const paid = sub && (['active', 'past_due'].includes(sub.status) || (sub.status === 'cancelled' && sub.cancelAtPeriodEnd && paidThrough));
  const daysLeft = e.trialEndsAt ? Math.max(0, Math.ceil((new Date(e.trialEndsAt).getTime() - Date.now()) / 86_400_000)) : 0;

  async function choose(plan: Plan) {
    setCheckoutError(null);
    setNotice(null);
    if (!data!.profile) {
      setCheckoutError('Add your billing details below first. They go on your GST invoice.');
      return;
    }
    if (!window.Cashfree) {
      setCheckoutError('The payment window didn’t load. Check your connection and try again.');
      return;
    }
    setBusy(plan.key);
    try {
      const r = await api<{ sessionId: string; mode: 'sandbox' | 'production' }>('/billing/subscribe', {
        body: { plan: plan.key, interval, quantity: plan.perUnit ? quantity : 1, phone: mobile },
      });
      // Cashfree takes over the page to approve UPI AutoPay, card or bank mandate, then returns here.
      const result = await window.Cashfree({ mode: r.mode }).subscriptionsCheckout({ subsSessionId: r.sessionId, redirectTarget: '_self' });
      if (result?.error) setCheckoutError(result.error.message ?? 'The payment window closed. No money was taken.');
    } catch (err) {
      const fe = fieldErrors(err);
      setCheckoutError(fe.phone ?? (err instanceof ApiError ? err.message : 'Could not start checkout.'));
    } finally {
      setBusy(null);
    }
  }

  async function cancel() {
    if (!window.confirm('Cancel your subscription? You keep access until the end of the paid period.')) return;
    setBusy('cancel');
    try {
      await api('/billing/cancel', { method: 'POST' });
      await mutate();
      setNotice('Subscription cancelled. It won’t renew.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not cancel.');
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="max-w-4xl space-y-10">
      <Script src="https://sdk.cashfree.com/js/v3/cashfree.js" strategy="afterInteractive" />
      <div>
        <h1 className="text-3xl">Billing</h1>
        <div className="panel mt-6 p-4 sm:p-5">
          <div className="flex flex-wrap items-center gap-3">
            <p className="text-xl font-bold">{e.planName}</p>
            {e.trial ? (
              <Chip tone="info">{daysLeft} days left</Chip>
            ) : e.active ? (
              <Chip tone="good">{sub?.status === 'past_due' ? 'Payment retrying' : 'Active'}</Chip>
            ) : (
              <Chip tone="bad">Not active</Chip>
            )}
          </div>
          <p className="mt-1 text-slate">
            {e.trial
              ? `Your free trial ends on ${fmtDate(e.trialEndsAt)}.${sub?.hasPaymentMethod ? ' Your plan starts automatically after that.' : ' Choose a plan to keep sending requests and AI replies.'}`
              : paid
                ? sub!.cancelAtPeriodEnd
                  ? `Cancelled. Access continues until ${fmtDate(sub!.currentPeriodEnd)}.`
                  : `Renews on ${fmtDate(sub!.currentPeriodEnd)}, billed ${sub!.interval}${sub!.quantity > 1 ? ` for ${sub!.quantity} locations` : ''}.`
                : 'Review requests and AI replies are paused. Your review page and QR codes keep working.'}
          </p>
          {sub?.status === 'past_due' && <p className="mt-2 text-chilli">The last payment failed. Cashfree will try again; make sure your UPI AutoPay or card mandate is still active and has enough balance.</p>}
          {paid && !sub!.cancelAtPeriodEnd && (
            <button className="btn-ghost mt-2 -ml-2 text-sm hover:text-chilli" onClick={cancel} disabled={busy !== null}>
              Cancel subscription
            </button>
          )}
        </div>
        {notice && (
          <p role="status" className="mt-3 rounded-[var(--radius-field)] bg-leaf-soft px-3 py-2 text-leaf">
            {notice}
          </p>
        )}
        <div className="mt-3">
          <FormError message={error} />
        </div>
      </div>

      {!(paid && !sub!.cancelAtPeriodEnd) && (
        <section aria-labelledby="plans-h">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <h2 id="plans-h" className="text-xl">
              Plans
            </h2>
            <div className="flex gap-1" role="group" aria-label="Billing period">
              {(['monthly', 'yearly'] as const).map((i) => (
                <button
                  key={i}
                  aria-pressed={interval === i}
                  onClick={() => setInterval(i)}
                  className={`rounded-full px-3 py-1 text-sm font-semibold ${interval === i ? 'bg-brand text-on-brand shadow-sm' : 'border border-line bg-card text-slate'}`}
                >
                  {i === 'monthly' ? 'Monthly' : 'Yearly, 2 months free'}
                </button>
              ))}
            </div>
          </div>
          {!data.checkout.enabled && <p className="mt-2 text-slate">Online payment isn’t switched on yet. Contact us to subscribe.</p>}
          {data.checkout.enabled && (
            <label className="mt-4 block max-w-xs">
              <span className="label">Mobile number for the payment</span>
              <input
                className="field mt-1"
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                placeholder="98765 43210"
                value={mobile}
                onChange={(ev) => setPhone(ev.target.value)}
              />
              <span className="hint">Your UPI or bank sends the AutoPay request and reminders to this number.</span>
            </label>
          )}
          <div className="mt-4 grid gap-4 md:grid-cols-3">
            {data.plans.map((p) => {
              const price = interval === 'monthly' ? p.monthly : p.yearly;
              return (
                <article key={p.key} className={`panel flex flex-col p-4 sm:p-5 ${p.key === 'growth' ? 'border-2 border-brand shadow-[var(--shadow-lift)]' : ''}`}>
                  <h3 className="text-lg">{p.name}</h3>
                  <p className="mt-2">
                    <span className="text-3xl font-bold tabular-nums">{rupees(price)}</span>
                    <span className="text-slate">
                      {' '}
                      / {interval === 'monthly' ? 'month' : 'year'}
                      {p.perUnit ? ' per location' : ''}
                    </span>
                  </p>
                  <p className="text-sm text-slate">+ {p.gstRate}% GST</p>
                  <ul className="mt-4 flex-1 space-y-1 text-sm">
                    {p.features.map((f) => (
                      <li key={f} className="flex gap-2">
                        <span className="text-leaf" aria-hidden="true">
                          ✓
                        </span>
                        {f}
                      </li>
                    ))}
                  </ul>
                  {p.perUnit && (
                    <label className="mt-4 flex items-center gap-2 text-sm">
                      Locations
                      <input type="number" min={1} max={100} value={quantity} onChange={(ev) => setQuantity(Math.max(1, Number(ev.target.value)))} className="field w-20 py-1" />
                    </label>
                  )}
                  <button
                    className={`${p.key === 'growth' ? 'btn-primary' : 'btn-secondary'} mt-4`}
                    disabled={!data.checkout.enabled || !p.available[interval] || busy !== null}
                    onClick={() => choose(p)}
                  >
                    {busy === p.key ? 'Opening…' : `Choose ${p.name}`}
                  </button>
                </article>
              );
            })}
          </div>
          <div id="checkout-error" className="mt-4">
            <FormError message={checkoutError} />
          </div>
          <p className="mt-3 text-sm text-slate">Pay by UPI AutoPay, card or bank mandate through Cashfree. Prices include GST at checkout. Cancel any time.</p>
        </section>
      )}

      <BillingDetails profile={data.profile} onSaved={() => mutate()} />

      <section aria-labelledby="inv-h">
        <h2 id="inv-h" className="text-xl">
          Invoices
        </h2>
        {!invoices?.items.length ? (
          <p className="mt-2 text-slate">Your GST invoices appear here after each payment.</p>
        ) : (
          <ul className="panel mt-3 divide-y divide-line">
            {invoices.items.map((i) => (
              <li key={i.id}>
                <Link href={`/dashboard/billing/invoices/${i.id}`} className="flex flex-wrap justify-between gap-2 p-4 hover:bg-paper">
                  <span>
                    <span className="font-semibold">{i.number}</span> <span className="text-slate">{i.description}</span>
                  </span>
                  <span className="tabular-nums">
                    {rupees(i.total, { decimals: true })}, {new Date(i.issuedAt).toLocaleDateString('en-IN')}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
        {invoices && (
          <Pager page={invoicePage} pageSize={invoices.pageSize} total={invoices.total} onPage={setInvoicePage} noun="invoices" />
        )}
      </section>
    </div>
  );
}

function BillingDetails({ profile, onSaved }: { profile: Overview['profile']; onSaved: () => void }) {
  const [fields, setFields] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setFields({});
    setError(null);
    setSaved(false);
    try {
      await api('/billing/profile', { method: 'PUT', body: Object.fromEntries(new FormData(e.currentTarget)) });
      setSaved(true);
      onSaved();
    } catch (err) {
      setFields(fieldErrors(err));
      setError(err instanceof ApiError && !err.issues ? err.message : null);
    }
  }

  return (
    <section aria-labelledby="billing-details" id="billing-details">
      <h2 className="text-xl">Billing details</h2>
      <p className="mt-1 text-slate">Printed on your GST invoices. Add your GSTIN to claim input tax credit.</p>
      <form className="mt-4 grid gap-4 sm:grid-cols-2" onSubmit={save} noValidate>
        <FormError message={error} />
        <Field label="Legal business name" name="legalName" defaultValue={profile?.legalName} error={fields.legalName} />
        <Field label="Email for invoices" name="email" type="email" defaultValue={profile?.email} error={fields.email} />
        <Field label="GSTIN (optional)" name="gstin" defaultValue={profile?.gstin ?? ''} error={fields.gstin} />
        <div>
          <label htmlFor="stateCode" className="label">
            State
          </label>
          <Select
            id="stateCode"
            name="stateCode"
            defaultValue={profile?.stateCode ?? '05'}
            options={GST_STATES.map(([c, n]) => ({ value: c, label: n }))}
          />
        </div>
        <div className="sm:col-span-2">
          <Field label="Billing address" name="address" defaultValue={profile?.address} error={fields.address} />
        </div>
        <div className="flex items-center gap-3">
          <button className="btn-secondary">Save billing details</button>
          {saved && (
            <span role="status" className="text-leaf">
              Saved
            </span>
          )}
        </div>
      </form>
    </section>
  );
}
