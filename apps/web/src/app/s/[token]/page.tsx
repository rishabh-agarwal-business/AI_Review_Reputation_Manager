'use client';

import { FormEvent, use, useState } from 'react';
import useSWR from 'swr';
import { Mark } from '@/components/Stars';
import { api, ApiError, fetcher } from '@/lib/api';
import { Select } from '@/components/Select';
import { FullPageLoader } from '@/components/ui';

interface Portal {
  staffName: string;
  businessName: string;
  branches: { id: string; name: string }[];
  today: { id: string; customerName: string | null; customerPhone: string; status: string; createdAt: string }[];
}

/** Front-desk staff send review requests from their phone, using their private link. */
export default function StaffPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  const { data, error, mutate } = useSWR<Portal>(`/public/staff/${encodeURIComponent(token)}`, fetcher, {
    revalidateOnFocus: true,
  });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: 'ok' | 'error' | 'dupe'; text: string } | null>(null);
  const [pending, setPending] = useState<Record<string, unknown> | null>(null);

  if (error) {
    return (
      <p className="grid min-h-dvh place-items-center px-6 text-center text-slate">
        {error instanceof ApiError && error.status === 404 ? 'This link is no longer active. Ask the owner for a new one.' : 'Couldn’t load. Check your connection.'}
      </p>
    );
  }
  if (!data) return <FullPageLoader />;

  async function send(body: Record<string, unknown>, form?: HTMLFormElement) {
    setBusy(true);
    setMessage(null);
    try {
      await api(`/public/staff/${encodeURIComponent(token)}/requests`, { body });
      setMessage({ kind: 'ok', text: 'Sent on WhatsApp.' });
      setPending(null);
      form?.reset();
      await mutate();
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setPending(body);
        setMessage({ kind: 'dupe', text: err.message });
      } else {
        setMessage({ kind: 'error', text: err instanceof ApiError ? (err.issues?.[0]?.message ?? err.message) : 'Couldn’t send. Try again.' });
      }
    } finally {
      setBusy(false);
    }
  }

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    void send(
      Object.fromEntries([...f.entries()].filter(([, v]) => v !== '')),
      e.currentTarget,
    );
  }

  return (
    <main id="main" className="mx-auto min-h-dvh max-w-md px-4 sm:px-6 py-6">
      <Mark />
      <h1 className="mt-8 text-2xl">Ask for a review</h1>
      <p className="text-slate">
        {data.businessName}, signed in as {data.staffName}
      </p>

      <form className="mt-6 space-y-4" onSubmit={onSubmit} noValidate>
        <div>
          <label htmlFor="phone" className="label">
            Customer’s mobile number
          </label>
          <input id="phone" name="phone" type="tel" inputMode="tel" autoComplete="off" required className="field py-3 text-lg" placeholder="98765 43210" />
        </div>
        <div>
          <label htmlFor="customerName" className="label">
            Customer’s name (optional)
          </label>
          <input id="customerName" name="customerName" autoComplete="off" className="field" />
        </div>
        {data.branches.length > 1 && (
          <div>
            <label htmlFor="locationId" className="label">
              Branch
            </label>
            <Select
              id="locationId"
              name="locationId"
              defaultValue={data.branches[0]?.id}
              options={data.branches.map((b) => ({ value: b.id, label: b.name }))}
            />
          </div>
        )}
        <button className="btn-primary w-full py-3 text-lg" disabled={busy}>
          {busy ? 'Sending…' : 'Send on WhatsApp'}
        </button>
      </form>

      {message && (
        <div
          role={message.kind === 'ok' ? 'status' : 'alert'}
          className={`mt-4 rounded-[var(--radius-field)] px-3 py-2 ${
            message.kind === 'ok' ? 'bg-leaf-soft text-leaf' : message.kind === 'dupe' ? 'bg-marigold-soft text-ink' : 'bg-chilli-soft text-chilli'
          }`}
        >
          {message.text}
          {message.kind === 'dupe' && pending && (
            <button className="ml-2 font-semibold underline underline-offset-4" onClick={() => send({ ...pending, force: true })}>
              Send again
            </button>
          )}
        </div>
      )}

      <section className="mt-10" aria-labelledby="today-h">
        <h2 id="today-h" className="text-lg">
          Sent today ({data.today.length})
        </h2>
        {data.today.length === 0 ? (
          <p className="mt-1 text-slate">Nothing yet. Ask your next happy customer.</p>
        ) : (
          <ul className="mt-2 divide-y divide-line">
            {data.today.map((r) => (
              <li key={r.id} className="flex items-baseline justify-between gap-3 py-2">
                <span className="min-w-0 truncate">{r.customerName ?? r.customerPhone}</span>
                <span className="shrink-0 text-sm text-slate">
                  {new Date(r.createdAt).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
