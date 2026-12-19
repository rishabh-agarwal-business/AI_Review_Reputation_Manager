'use client';

import { FormEvent, useRef, useState } from 'react';
import useSWR from 'swr';
import { AddonUpsell } from '@/components/AddonUpsell';
import { Chip } from '@/components/Chip';
import { Field, FormError } from '@/components/Field';
import { PhoneField } from '@/components/PhoneField';
import { CountUp, PageLoader, Segmented } from '@/components/ui';
import { api, ApiError, fetcher, fieldErrors } from '@/lib/api';
import { COMPANY } from '@/lib/company';
import { rupees } from '@/lib/gst';
import { formatPhone, timeAgo } from '@/lib/labels';

interface Party {
  id: string;
  name: string;
  phone: string | null;
  remindersPaused: boolean;
  pausedReason: string | null;
  lastRemindedAt: string | null;
  remindersSent: number;
  balance: number;
  oldestUnpaid: string | null;
}
interface Settings {
  remindersEnabled: boolean;
  firstAfterDays: number;
  everyDays: number;
  maxReminders: number;
  paymentInfo: string | null;
}
interface Overview {
  hasAddon: boolean;
  parties: Party[];
  settings: Settings | null;
  totals: { due: number; parties: number; withoutPhone: number } | null;
}
interface Entry {
  id: string;
  kind: 'bill' | 'payment';
  amountPaise: number;
  date: string;
  billNumber: string | null;
  note: string | null;
  source: 'whatsapp_photo' | 'whatsapp_text' | 'dashboard';
}

const errMsg = (err: unknown, fallback: string) => (err instanceof ApiError ? err.message : fallback);
const shortDate = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
const daysSince = (iso: string) => Math.max(0, Math.floor((Date.now() - new Date(`${iso}T00:00:00`).getTime()) / 86_400_000));

export default function AccountsPage() {
  const { data, mutate } = useSWR<Overview>('/accounts', fetcher);
  if (!data) return <PageLoader />;
  if (!data.hasAddon) {
    return (
      <div className="max-w-4xl">
        <h1 className="text-3xl">Accounts</h1>
        <div className="mt-6">
          <AddonUpsell
            name="Accounts & payment recovery"
            pitch="Send a photo of any bill on WhatsApp and Rating Badhao notes who owes you what. Polite reminders go out on their own, so you don’t have to ask."
            points={['Bill photo becomes a ledger entry', 'Who owes you what, at a glance', 'Polite automatic WhatsApp reminders', 'Mark paid in one tap']}
          />
        </div>
      </div>
    );
  }
  const t = data.totals!;
  return (
    <div className="max-w-5xl space-y-10">
      <div>
        <h1 className="text-3xl">Accounts</h1>
        <p className="mt-1 text-slate">
          Money customers owe you.{' '}
          {COMPANY.whatsapp ? (
            <>
              Send bill photos on WhatsApp to{' '}
              <a className="font-semibold underline underline-offset-4" href={`https://wa.me/${COMPANY.whatsapp}?text=help`} target="_blank" rel="noreferrer">
                {formatPhone(COMPANY.whatsapp)}
              </a>{' '}
              from your own number, or add them here.
            </>
          ) : (
            'Send bill photos to the Rating Badhao WhatsApp number from your own number, or add them here.'
          )}
        </p>
        <div className="mt-5 grid gap-3 sm:grid-cols-3">
          <Tile label="Total due" value={<CountUp value={t.due / 100} format={(n) => `₹${Math.round(n).toLocaleString('en-IN')}`} />} />
          <Tile label="Customers who owe" value={t.parties} />
          <Tile label="Without a WhatsApp number" value={t.withoutPhone} hint={t.withoutPhone ? 'They won’t get reminders' : undefined} />
        </div>
      </div>
      <AddEntry parties={data.parties} onAdded={() => mutate()} />
      <PartyList parties={data.parties} onChange={() => mutate()} />
      <ReminderSettings settings={data.settings!} onSaved={() => mutate()} />
    </div>
  );
}

function Tile({ label, value, hint }: { label: string; value: React.ReactNode; hint?: string }) {
  return (
    <div className="panel p-4">
      <p className="text-sm text-slate">{label}</p>
      <p className="mt-1 text-3xl font-bold tabular-nums">{value}</p>
      {hint && <p className="text-xs text-slate">{hint}</p>}
    </div>
  );
}

function AddEntry({ parties, onAdded }: { parties: Party[]; onAdded: () => void }) {
  const [mode, setMode] = useState<'photo' | 'bill' | 'payment'>('photo');
  const [fields, setFields] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  async function submitPhoto(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const file = fileRef.current?.files?.[0];
    setError(null);
    setResult(null);
    if (!file) {
      setError('Choose a photo of the bill.');
      return;
    }
    const body = new FormData();
    body.append('file', file);
    const customer = String(new FormData(form).get('customer') ?? '').trim();
    if (customer) body.append('customer', customer);
    setBusy(true);
    try {
      const r = await api<{ message: string | null }>('/accounts/bill-photo', { body });
      setResult(r.message);
      form.reset();
      onAdded();
    } catch (err) {
      setError(errMsg(err, 'Could not read the bill.'));
    } finally {
      setBusy(false);
    }
  }

  async function submitEntry(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    setFields({});
    setError(null);
    setResult(null);
    setBusy(true);
    try {
      await api('/accounts/entries', {
        body: {
          kind: mode,
          party: f.get('party'),
          phone: f.get('phone') || null,
          amount: f.get('amount'),
          date: f.get('date') || undefined,
          billNumber: f.get('billNumber') || null,
        },
      });
      setResult(mode === 'bill' ? 'Bill added.' : 'Payment added.');
      form.reset();
      onAdded();
    } catch (err) {
      setFields(fieldErrors(err));
      setError(err instanceof ApiError && !err.issues ? err.message : null);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="add-h">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="add-h" className="text-xl">
          Add
        </h2>
        <Segmented
          label="What to add"
          value={mode}
          onChange={(v) => {
            setMode(v);
            setError(null);
            setResult(null);
          }}
          options={[
            ['photo', 'Bill photo'],
            ['bill', 'Bill'],
            ['payment', 'Payment received'],
          ]}
        />
      </div>
      {result && (
        <p role="status" className="mt-3 whitespace-pre-line rounded-[var(--radius-field)] bg-leaf-soft px-3 py-2 text-sm text-leaf">
          {result.replace(/\*/g, '')}
        </p>
      )}
      <div className="mt-3">
        <FormError message={error} />
      </div>
      {mode === 'photo' ? (
        <form className="panel mt-3 grid gap-3 p-4 sm:grid-cols-[1fr_1fr_auto]" onSubmit={submitPhoto}>
          <div>
            <label htmlFor="bill-file" className="label">
              Photo of the bill you gave
            </label>
            <input id="bill-file" ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" capture="environment" className="field py-1.5" />
          </div>
          <Field label="Customer (if not on the bill)" name="customer" list="party-names" placeholder="Sharma ji" />
          <div className="flex items-end">
            <button className="btn-primary w-full" disabled={busy}>
              {busy ? 'Reading…' : 'Read bill'}
            </button>
          </div>
          <p className="hint sm:col-span-3">AI reads the customer, total, date and bill number. The photo itself isn’t kept.</p>
        </form>
      ) : (
        <form className="panel mt-3 grid gap-3 p-4 sm:grid-cols-2" onSubmit={submitEntry} noValidate>
          <Field label="Customer" name="party" list="party-names" error={fields.party} placeholder="Ramesh Traders" />
          {mode === 'bill' ? <PhoneField label="WhatsApp number (optional)" name="phone" error={fields.phone} /> : <div className="hidden sm:block" />}
          <Field label="Amount (₹)" name="amount" inputMode="decimal" error={fields.amount} />
          <Field label="Date" name="date" type="date" max={new Date().toISOString().slice(0, 10)} error={fields.date} hint="Leave empty for today" />
          {mode === 'bill' && <Field label="Bill number (optional)" name="billNumber" error={fields.billNumber} />}
          <div className="flex items-end">
            <button className="btn-primary" disabled={busy}>
              {mode === 'bill' ? 'Add bill' : 'Add payment'}
            </button>
          </div>
        </form>
      )}
      <datalist id="party-names">
        {parties.map((p) => (
          <option key={p.id} value={p.name} />
        ))}
      </datalist>
    </section>
  );
}

function PartyList({ parties, onChange }: { parties: Party[]; onChange: () => void }) {
  const [show, setShow] = useState<'due' | 'all'>('due');
  const [open, setOpen] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const list = show === 'due' ? parties.filter((p) => p.balance > 0) : parties;

  async function act(fn: () => Promise<unknown>, done?: string) {
    setError(null);
    setNotice(null);
    try {
      await fn();
      if (done) setNotice(done);
      onChange();
    } catch (err) {
      setError(errMsg(err, 'That didn’t work.'));
    }
  }

  const setPhone = (p: Party) => {
    const v = window.prompt(`WhatsApp number for ${p.name}`, p.phone ? `+${p.phone}` : '');
    if (v === null) return;
    return act(() => api(`/accounts/parties/${p.id}`, { method: 'PATCH', body: { phone: v.trim() || null } }));
  };

  return (
    <section aria-labelledby="parties-h">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="parties-h" className="text-xl">
          Customers
        </h2>
        <Segmented
          label="Show"
          value={show}
          onChange={setShow}
          options={[
            ['due', 'Owe you'],
            ['all', 'All'],
          ]}
        />
      </div>
      {notice && (
        <p role="status" className="mt-3 rounded-[var(--radius-field)] bg-leaf-soft px-3 py-2 text-sm text-leaf">
          {notice}
        </p>
      )}
      <div className="mt-3">
        <FormError message={error} />
      </div>
      {!list.length ? (
        <p className="mt-3 text-slate">{show === 'due' ? 'Nobody owes you anything right now.' : 'No customers yet. Add a bill to start.'}</p>
      ) : (
        <ul className="panel mt-3 divide-y divide-line">
          {list.map((p) => (
            <li key={p.id} className="p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <button className="min-w-0 text-left" onClick={() => setOpen(open === p.id ? null : p.id)} aria-expanded={open === p.id}>
                  <p className="font-semibold">{p.name}</p>
                  <p className="text-sm text-slate">
                    {p.phone ? formatPhone(p.phone) : 'No WhatsApp number'}
                    {p.oldestUnpaid && p.balance > 0 ? ` · ${daysSince(p.oldestUnpaid) === 0 ? 'billed today' : `oldest unpaid bill ${daysSince(p.oldestUnpaid)} day${daysSince(p.oldestUnpaid) === 1 ? '' : 's'} old`}` : ''}
                    {p.lastRemindedAt ? ` · reminded ${timeAgo(p.lastRemindedAt)}` : ''}
                  </p>
                </button>
                <div className="text-right">
                  <p className={`text-lg font-bold tabular-nums ${p.balance > 0 ? '' : 'text-slate'}`}>{rupees(Math.abs(p.balance))}</p>
                  {p.balance < 0 && <p className="text-xs text-slate">paid extra</p>}
                  {p.remindersPaused && <Chip tone="warn">{p.pausedReason === 'Replied STOP' ? 'Asked for no reminders' : 'Reminders paused'}</Chip>}
                </div>
              </div>
              <div className="mt-2 flex flex-wrap gap-1">
                {p.balance > 0 && p.phone && !p.remindersPaused && (
                  <button className="btn-secondary py-1.5 text-sm" onClick={() => act(() => api(`/accounts/parties/${p.id}/remind`, { method: 'POST' }), `Reminder sent to ${p.name}.`)}>
                    Remind now
                  </button>
                )}
                {p.balance > 0 && (
                  <button
                    className="btn-ghost text-sm"
                    onClick={() => window.confirm(`Mark ${rupees(p.balance)} from ${p.name} as paid today?`) && act(() => api(`/accounts/parties/${p.id}/paid`, { method: 'POST' }), `${p.name} is marked paid.`)}
                  >
                    Mark paid
                  </button>
                )}
                <button className="btn-ghost text-sm" onClick={() => setPhone(p)}>
                  {p.phone ? 'Change number' : 'Add number'}
                </button>
                {p.pausedReason !== 'Replied STOP' && (
                  <button className="btn-ghost text-sm" onClick={() => act(() => api(`/accounts/parties/${p.id}`, { method: 'PATCH', body: { remindersPaused: !p.remindersPaused } }))}>
                    {p.remindersPaused ? 'Resume reminders' : 'Pause reminders'}
                  </button>
                )}
              </div>
              {open === p.id && <Entries partyId={p.id} onChange={onChange} />}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Entries({ partyId, onChange }: { partyId: string; onChange: () => void }) {
  const { data, mutate } = useSWR<{ entries: Entry[] }>(`/accounts/parties/${partyId}`, fetcher);
  if (!data) return <p className="mt-3 text-sm text-slate">Loading…</p>;
  async function remove(e: Entry) {
    if (!window.confirm(`Delete this ${e.kind} of ${rupees(e.amountPaise)}?`)) return;
    await api(`/accounts/entries/${e.id}`, { method: 'DELETE' });
    await mutate();
    onChange();
  }
  return (
    <table className="mt-3 w-full text-sm">
      <caption className="sr-only">Bills and payments</caption>
      <thead className="text-left text-slate">
        <tr>
          <th className="py-1 font-normal">Date</th>
          <th className="py-1 font-normal">Entry</th>
          <th className="py-1 text-right font-normal">Amount</th>
          <th className="py-1">
            <span className="sr-only">Actions</span>
          </th>
        </tr>
      </thead>
      <tbody className="divide-y divide-line">
        {data.entries.map((e) => (
          <tr key={e.id}>
            <td className="py-1.5 pr-2 whitespace-nowrap">{shortDate(e.date)}</td>
            <td className="py-1.5 pr-2">
              {e.kind === 'bill' ? `Bill${e.billNumber ? ` ${e.billNumber}` : ''}` : 'Payment'}
              {e.note ? <span className="text-slate"> · {e.note}</span> : null}
              {e.source !== 'dashboard' && <span className="text-slate"> · WhatsApp</span>}
            </td>
            <td className={`py-1.5 text-right tabular-nums ${e.kind === 'payment' ? 'text-leaf' : ''}`}>
              {e.kind === 'payment' ? '−' : ''}
              {rupees(e.amountPaise)}
            </td>
            <td className="py-1.5 text-right">
              <button className="btn-ghost px-2 text-xs hover:text-chilli" onClick={() => remove(e)} aria-label={`Delete ${e.kind} of ${rupees(e.amountPaise)}`}>
                Delete
              </button>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function ReminderSettings({ settings, onSaved }: { settings: Settings; onSaved: () => void }) {
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setError(null);
    setSaved(false);
    try {
      await api('/accounts/settings', {
        method: 'PUT',
        body: {
          remindersEnabled: f.get('remindersEnabled') === 'on',
          firstAfterDays: f.get('firstAfterDays'),
          everyDays: f.get('everyDays'),
          maxReminders: f.get('maxReminders'),
          paymentInfo: f.get('paymentInfo') || null,
        },
      });
      setSaved(true);
      onSaved();
    } catch (err) {
      setError(errMsg(err, 'Could not save.'));
    }
  }
  return (
    <section aria-labelledby="rem-h">
      <h2 id="rem-h" className="text-xl">
        Automatic reminders
      </h2>
      <p className="mt-1 max-w-prose text-sm text-slate">
        A polite WhatsApp message in your business’s name, at 11 am, telling the customer how much is due and how to pay. Customers can reply STOP to opt out.
      </p>
      <form className="panel mt-3 space-y-4 p-4" onSubmit={save}>
        <label className="flex items-start gap-3">
          <input type="checkbox" name="remindersEnabled" defaultChecked={settings.remindersEnabled} className="mt-1 size-4 accent-ink" />
          <span>
            <span className="font-semibold">Send reminders automatically</span>
            <span className="block text-sm text-slate">Only to customers with a WhatsApp number and money due.</span>
          </span>
        </label>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="First reminder after (days)" name="firstAfterDays" type="number" min={0} max={180} defaultValue={settings.firstAfterDays} hint="Counted from the oldest unpaid bill" />
          <Field label="Then every (days)" name="everyDays" type="number" min={3} max={60} defaultValue={settings.everyDays} />
          <Field label="Stop after (reminders)" name="maxReminders" type="number" min={1} max={12} defaultValue={settings.maxReminders} hint="Then follow up yourself" />
        </div>
        <Field label="How to pay (shown in the reminder)" name="paymentInfo" defaultValue={settings.paymentInfo ?? ''} placeholder="UPI: agarwalhardware@okicici" maxLength={120} />
        <FormError message={error} />
        <div className="flex items-center gap-3">
          <button className="btn-primary">Save</button>
          {saved && (
            <span role="status" className="text-sm text-leaf">
              Saved
            </span>
          )}
        </div>
      </form>
    </section>
  );
}
