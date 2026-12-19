'use client';

import Link from 'next/link';
import { FormEvent, useState } from 'react';
import useSWR from 'swr';
import { AddonUpsell, SALES_AGENT_PITCH } from '@/components/AddonUpsell';
import { ChatMessage, ChatThread } from '@/components/ChatThread';
import { Chip } from '@/components/Chip';
import { Field, FormError } from '@/components/Field';
import { Select } from '@/components/Select';
import { PageLoader } from '@/components/ui';
import { api, ApiError, fetcher, fieldErrors } from '@/lib/api';
import { rupees } from '@/lib/gst';

interface Settings {
  enabled: boolean;
  about: string;
  language: 'hinglish' | 'hi' | 'en';
  takes: 'orders' | 'bookings' | 'both' | 'none';
  paymentInfo: string | null;
}
interface Item {
  id: string;
  name: string;
  description: string | null;
  category: string | null;
  pricePaise: number | null;
  unit: string | null;
  available: boolean;
}
interface Overview {
  settings: Settings;
  catalog: Item[];
  number: { displayPhone: string; phoneNumberId: string } | null;
  hasAddon: boolean;
  newOrders: number;
  testConversationId: string | null;
}

const errMsg = (err: unknown, fallback: string) => (err instanceof ApiError ? err.message : fallback);

export default function SalesAgentPage() {
  const { data, mutate } = useSWR<Overview>('/sales-agent', fetcher);
  if (!data) return <PageLoader />;
  if (!data.hasAddon) {
    return (
      <div className="max-w-4xl">
        <h1 className="text-3xl">Sales agent</h1>
        <div className="mt-6">
          <AddonUpsell {...SALES_AGENT_PITCH} />
        </div>
      </div>
    );
  }
  return (
    <div className="max-w-6xl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl">Sales agent</h1>
        <div className="flex gap-2">
          <Link href="/dashboard/chats" className="btn-secondary">
            Chats
          </Link>
          <Link href="/dashboard/orders" className="btn-secondary">
            Orders{data.newOrders ? ` (${data.newOrders} new)` : ''}
          </Link>
        </div>
      </div>
      <div className="mt-6 grid gap-8 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="space-y-10">
          <StatusPanel data={data} onChange={() => mutate()} />
          <SettingsForm settings={data.settings} onSaved={() => mutate()} />
          <Catalogue items={data.catalog} onChange={() => mutate()} />
          <NumberPanel number={data.number} onChange={() => mutate()} />
        </div>
        <TestChat initialId={data.testConversationId} />
      </div>
    </div>
  );
}

function StatusPanel({ data, onChange }: { data: Overview; onChange: () => void }) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const ready = !!data.number && data.catalog.length > 0 && data.settings.about.trim().length > 0;

  async function toggle() {
    setError(null);
    setBusy(true);
    try {
      await api('/sales-agent/settings', { method: 'PUT', body: { enabled: !data.settings.enabled } });
      onChange();
    } catch (err) {
      setError(errMsg(err, 'Could not change it.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel p-4 sm:p-5" aria-labelledby="status-h">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="status-h" className="flex items-center gap-2 text-xl">
            Assistant {data.settings.enabled ? <Chip tone="good">On</Chip> : <Chip tone="muted">Off</Chip>}
          </h2>
          <p className="mt-1 text-sm text-slate">
            {data.settings.enabled
              ? `Answering customers on ${data.number?.displayPhone ?? 'your WhatsApp number'}.`
              : 'When it’s off, chats still arrive in Chats and you answer them yourself.'}
          </p>
        </div>
        <button className={data.settings.enabled ? 'btn-secondary' : 'btn-primary'} onClick={toggle} disabled={busy || (!data.settings.enabled && !data.number)}>
          {data.settings.enabled ? 'Turn off' : 'Turn on'}
        </button>
      </div>
      {!data.settings.enabled && (
        <ol className="mt-4 space-y-1 text-sm">
          <Check done={data.settings.about.trim().length > 0}>Tell the assistant about your business</Check>
          <Check done={data.catalog.length > 0}>Add your products or services with prices</Check>
          <Check done={!!data.number}>Connect your WhatsApp Business number</Check>
          <Check done={false}>Try it in the test chat, then turn it on</Check>
        </ol>
      )}
      {!ready && data.settings.enabled && <p className="mt-3 text-sm text-chilli">Add business details and a catalogue so the assistant has something to answer from.</p>}
      <div className="mt-3">
        <FormError message={error} />
      </div>
    </section>
  );
}

function Check({ done, children }: { done: boolean; children: React.ReactNode }) {
  return (
    <li className="flex gap-2">
      <span aria-hidden="true" className={done ? 'text-leaf' : 'text-slate'}>
        {done ? '✓' : '○'}
      </span>
      <span className={done ? 'text-slate line-through' : ''}>{children}</span>
    </li>
  );
}

function SettingsForm({ settings, onSaved }: { settings: Settings; onSaved: () => void }) {
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setError(null);
    setSaved(false);
    try {
      await api('/sales-agent/settings', {
        method: 'PUT',
        body: { about: f.get('about'), language: f.get('language'), takes: f.get('takes'), paymentInfo: f.get('paymentInfo') || null },
      });
      setSaved(true);
      onSaved();
    } catch (err) {
      setError(errMsg(err, 'Could not save.'));
    }
  }
  return (
    <section aria-labelledby="about-h">
      <h2 id="about-h" className="text-xl">
        About your business
      </h2>
      <p className="mt-1 max-w-prose text-sm text-slate">The assistant only says what’s written here and in your catalogue. Anything else, it passes to you.</p>
      <form className="mt-3 space-y-3" onSubmit={save}>
        <div>
          <label htmlFor="about" className="label">
            Details for customers
          </label>
          <textarea
            id="about"
            name="about"
            rows={7}
            className="field"
            defaultValue={settings.about}
            maxLength={6000}
            placeholder={'Timings: 6 am to 10 pm, Sunday closed\nAddress: Near Gandhi Park, Rudrapur\nFree trial session for new members\nHome delivery within 3 km, ₹30 charge\nPayment: cash or UPI'}
          />
          <p className="hint">Timings, address, delivery area and charges, offers, rules, common questions.</p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="language" className="label">
              Reply language
            </label>
            <Select
              id="language"
              name="language"
              defaultValue={settings.language}
              options={[
                { value: 'hinglish', label: 'Same as the customer (Hinglish, Hindi or English)' },
                { value: 'hi', label: 'Hindi' },
                { value: 'en', label: 'English' },
              ]}
            />
          </div>
          <div>
            <label htmlFor="takes" className="label">
              The assistant takes
            </label>
            <Select
              id="takes"
              name="takes"
              defaultValue={settings.takes}
              options={[
                { value: 'both', label: 'Orders and bookings' },
                { value: 'orders', label: 'Orders only' },
                { value: 'bookings', label: 'Bookings only' },
                { value: 'none', label: 'Neither, just answers questions' },
              ]}
            />
          </div>
        </div>
        <Field label="Payment details it may share (optional)" name="paymentInfo" defaultValue={settings.paymentInfo ?? ''} placeholder="UPI: powergym@okaxis" hint="Leave empty and your team shares payment details." />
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

function Catalogue({ items, onChange }: { items: Item[]; onChange: () => void }) {
  const [fields, setFields] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [paste, setPaste] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  async function add(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    setFields({});
    setError(null);
    try {
      await api('/sales-agent/catalog', { body: { name: f.get('name'), price: f.get('price') || null, unit: f.get('unit') || null, category: f.get('category') || null } });
      form.reset();
      (form.elements.namedItem('name') as HTMLInputElement | null)?.focus();
      onChange();
    } catch (err) {
      setFields(fieldErrors(err));
      setError(err instanceof ApiError && !err.issues ? err.message : null);
    }
  }

  async function importList(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    setError(null);
    try {
      const r = await api<{ added: number; skipped: string[] }>('/sales-agent/catalog/import', { body: { text: new FormData(form).get('list') } });
      setNotice(`Added ${r.added} item${r.added === 1 ? '' : 's'}.${r.skipped.length ? ` Couldn’t read ${r.skipped.length} line(s).` : ''}`);
      form.reset();
      setPaste(false);
      onChange();
    } catch (err) {
      setError(errMsg(err, 'Could not import.'));
    }
  }

  async function toggle(i: Item) {
    await api(`/sales-agent/catalog/${i.id}`, { method: 'PATCH', body: { available: !i.available } });
    onChange();
  }

  async function remove(i: Item) {
    if (!window.confirm(`Remove “${i.name}” from the catalogue?`)) return;
    await api(`/sales-agent/catalog/${i.id}`, { method: 'DELETE' });
    onChange();
  }

  async function editPrice(i: Item) {
    const v = window.prompt(`New price for ${i.name} in ₹ (empty for “price on request”)`, i.pricePaise != null ? String(i.pricePaise / 100) : '');
    if (v === null) return;
    try {
      await api(`/sales-agent/catalog/${i.id}`, { method: 'PATCH', body: { price: v.trim() || null } });
      onChange();
    } catch (err) {
      setError(errMsg(err, 'Could not change the price.'));
    }
  }

  return (
    <section aria-labelledby="cat-h">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <h2 id="cat-h" className="text-xl">
          Catalogue <span className="text-base font-normal text-slate">({items.length})</span>
        </h2>
        <button className="btn-ghost text-sm" onClick={() => setPaste((p) => !p)} aria-expanded={paste}>
          {paste ? 'Close' : 'Paste a price list'}
        </button>
      </div>
      <p className="mt-1 text-sm text-slate">Products, services and plans with prices. The assistant quotes only these prices.</p>
      {notice && (
        <p role="status" className="mt-3 rounded-[var(--radius-field)] bg-leaf-soft px-3 py-2 text-sm text-leaf">
          {notice}
        </p>
      )}
      <div className="mt-3">
        <FormError message={error} />
      </div>
      {paste && (
        <form className="panel mt-3 space-y-3 p-4" onSubmit={importList}>
          <label htmlFor="list" className="label">
            One item per line: name, then price
          </label>
          <textarea id="list" name="list" rows={6} className="field font-mono text-sm" placeholder={'Monthly membership - 1500 per month\nPersonal training - 4000 per month\nProtein shake - 120\nDiet plan'} />
          <button className="btn-secondary">Add these</button>
        </form>
      )}
      {items.length > 0 && (
        <ul className="panel mt-3 divide-y divide-line">
          {items.map((i) => (
            <li key={i.id} className="flex flex-wrap items-center justify-between gap-2 p-3">
              <div className={i.available ? '' : 'opacity-60'}>
                <p className="font-semibold">
                  {i.name} {!i.available && <span className="text-sm font-normal text-slate">(not available)</span>}
                </p>
                <p className="text-sm text-slate">
                  {i.pricePaise != null ? `${rupees(i.pricePaise)}${i.unit ? ` ${i.unit}` : ''}` : 'Price on request'}
                  {i.category ? ` · ${i.category}` : ''}
                </p>
              </div>
              <div className="flex flex-wrap gap-1">
                <button className="btn-ghost text-sm" onClick={() => editPrice(i)}>
                  Price
                </button>
                <button className="btn-ghost text-sm" onClick={() => toggle(i)}>
                  {i.available ? 'Mark unavailable' : 'Mark available'}
                </button>
                <button className="btn-ghost text-sm hover:text-chilli" onClick={() => remove(i)}>
                  Remove
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <form className="mt-4 grid gap-3 sm:grid-cols-[2fr_1fr_1fr_auto]" onSubmit={add} noValidate>
        <Field label="Name" name="name" placeholder="Monthly membership" error={fields.name} />
        <Field label="Price (₹)" name="price" inputMode="decimal" placeholder="1500" error={fields.price} />
        <Field label="Per (optional)" name="unit" placeholder="per month" error={fields.unit} />
        <div className="flex items-end">
          <button className="btn-secondary w-full">Add</button>
        </div>
      </form>
    </section>
  );
}

function NumberPanel({ number, onChange }: { number: Overview['number']; onChange: () => void }) {
  const [fields, setFields] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function connect(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setFields({});
    setError(null);
    setBusy(true);
    try {
      await api('/sales-agent/number', { method: 'PUT', body: { phoneNumberId: f.get('phoneNumberId'), wabaId: f.get('wabaId'), accessToken: f.get('accessToken') } });
      onChange();
    } catch (err) {
      setFields(fieldErrors(err));
      setError(err instanceof ApiError && !err.issues ? err.message : null);
    } finally {
      setBusy(false);
    }
  }

  async function disconnect() {
    if (!window.confirm('Disconnect this number? The assistant stops answering on it.')) return;
    await api('/sales-agent/number', { method: 'DELETE' });
    onChange();
  }

  return (
    <section aria-labelledby="num-h">
      <h2 id="num-h" className="text-xl">
        WhatsApp number
      </h2>
      {number ? (
        <div className="panel mt-3 flex flex-wrap items-center justify-between gap-3 p-4">
          <div>
            <p className="font-semibold">{number.displayPhone}</p>
            <p className="text-sm text-slate">Customers who message this number reach your assistant and your Chats.</p>
          </div>
          <button className="btn-ghost text-sm hover:text-chilli" onClick={disconnect}>
            Disconnect
          </button>
        </div>
      ) : (
        <>
          <p className="mt-1 max-w-prose text-sm text-slate">
            Use a number on the WhatsApp Business Platform (Cloud API). A number that is on the WhatsApp Business app on a phone has to be moved to the platform first. Need help? Write to{' '}
            <a className="underline underline-offset-4" href="mailto:support@ratingbadhao.in">
              support@ratingbadhao.in
            </a>{' '}
            and we’ll set it up with you.
          </p>
          <form className="mt-3 grid gap-3 sm:grid-cols-2" onSubmit={connect} noValidate>
            <Field label="Phone number ID" name="phoneNumberId" inputMode="numeric" error={fields.phoneNumberId} hint="WhatsApp Manager → Phone numbers" />
            <Field label="WhatsApp Business Account ID (optional)" name="wabaId" inputMode="numeric" error={fields.wabaId} />
            <div className="sm:col-span-2">
              <Field label="Permanent access token" name="accessToken" type="password" autoComplete="off" error={fields.accessToken} hint="From a system user in Meta Business settings. Stored encrypted." />
            </div>
            <div className="sm:col-span-2">
              <FormError message={error} />
              <button className="btn-secondary mt-2" disabled={busy}>
                {busy ? 'Checking with WhatsApp…' : 'Connect number'}
              </button>
            </div>
          </form>
        </>
      )}
    </section>
  );
}

function TestChat({ initialId }: { initialId: string | null }) {
  const [id, setId] = useState(initialId);
  const [error, setError] = useState<string | null>(null);
  const [waiting, setWaiting] = useState(false);
  const { data, mutate } = useSWR<{ messages: ChatMessage[] }>(id ? `/sales-agent/chats/${id}` : null, fetcher, {
    refreshInterval: waiting ? 1500 : 0,
    onSuccess: (d) => {
      if (d.messages.at(-1)?.direction === 'out') setWaiting(false);
    },
  });

  async function send(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const text = String(new FormData(form).get('text') ?? '').trim();
    if (!text) return;
    setError(null);
    try {
      const r = await api<{ conversationId: string | null }>('/sales-agent/test', { body: { text } });
      form.reset();
      if (r.conversationId) setId(r.conversationId);
      setWaiting(true);
      await mutate();
      // Stop waiting after 30 s, so a missing answer doesn't poll forever.
      setTimeout(() => setWaiting(false), 30_000);
    } catch (err) {
      setError(errMsg(err, 'Could not send.'));
    }
  }

  return (
    <aside className="lg:sticky lg:top-6 lg:self-start" aria-labelledby="test-h">
      <div className="panel flex h-[560px] flex-col overflow-hidden">
        <div className="border-b border-line p-3">
          <h2 id="test-h" className="text-lg">
            Test chat
          </h2>
          <p className="text-sm text-slate">Message your assistant like a customer would. Nothing is sent on WhatsApp, and test orders stay out of your Orders.</p>
        </div>
        <ChatThread messages={data?.messages ?? []} typing={waiting} emptyText="Try “Membership kitne ki hai?” or “2 shake chahiye”." />
        <form className="flex gap-2 border-t border-line p-2" onSubmit={send}>
          <label htmlFor="test-text" className="sr-only">
            Message
          </label>
          <input id="test-text" name="text" className="field flex-1" placeholder="Type a message" autoComplete="off" maxLength={1000} />
          <button className="btn-primary" disabled={waiting}>
            Send
          </button>
        </form>
        {error && (
          <div className="px-2 pb-2">
            <FormError message={error} />
          </div>
        )}
      </div>
    </aside>
  );
}
