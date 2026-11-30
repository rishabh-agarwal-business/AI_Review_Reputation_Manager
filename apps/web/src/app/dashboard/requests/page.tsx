'use client';

import { FormEvent, useState } from 'react';
import useSWR from 'swr';
import { Chip } from '@/components/Chip';
import { FormError } from '@/components/Field';
import { Pager } from '@/components/Pager';
import { Stars } from '@/components/Stars';
import { api, ApiError, fetcher, fieldErrors } from '@/lib/api';
import { formatPhone, REQUEST_STATUS, timeAgo } from '@/lib/labels';
import type { Location } from '@/lib/types';
import { Select } from '@/components/Select';
import { StarLoader } from '@/components/ui';

interface RequestRow {
  id: string;
  customerName: string | null;
  customerPhone: string;
  status: string;
  rating: number | null;
  error: string | null;
  scheduledFor: string;
  createdAt: string;
  locationName: string;
  staffName: string | null;
}

const WHEN = [
  { value: 0, label: 'Now' },
  { value: 60, label: 'In 1 hour' },
  { value: 120, label: 'In 2 hours' },
  { value: 240, label: 'In 4 hours' },
  { value: 1440, label: 'Tomorrow, same time' },
];

export default function RequestsPage() {
  const { data: branches } = useSWR<Location[]>('/locations', fetcher);
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState('');
  const key = `/review-requests?page=${page}${status ? `&status=${status}` : ''}`;
  const { data, mutate } = useSWR<{ items: RequestRow[]; total: number; pageSize: number }>(key, fetcher, { refreshInterval: 15_000 });
  const [fields, setFields] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<{ kind: 'ok' | 'error' | 'dupe'; text: string } | null>(null);
  const [pending, setPending] = useState<Record<string, unknown> | null>(null);
  const [busy, setBusy] = useState(false);

  async function send(body: Record<string, unknown>, form?: HTMLFormElement) {
    setBusy(true);
    setFields({});
    setNotice(null);
    try {
      await api('/review-requests', { body });
      setNotice({ kind: 'ok', text: Number(body.delayMinutes) > 0 ? 'Request scheduled.' : 'Request sent.' });
      setPending(null);
      form?.reset();
      setPage(1);
      await mutate();
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setPending(body);
        setNotice({ kind: 'dupe', text: err.message });
      } else {
        setFields(fieldErrors(err));
        setNotice(err instanceof ApiError && !err.issues ? { kind: 'error', text: err.message } : null);
      }
    } finally {
      setBusy(false);
    }
  }

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const body: Record<string, unknown> = {
      locationId: f.get('locationId'),
      phone: f.get('phone'),
      channel: f.get('channel'),
      delayMinutes: Number(f.get('delayMinutes')),
    };
    if (f.get('customerName')) body.customerName = f.get('customerName');
    void send(body, e.currentTarget);
  }

  async function cancel(id: string) {
    try {
      await api(`/review-requests/${id}/cancel`, { method: 'POST' });
      await mutate();
    } catch (err) {
      setNotice({ kind: 'error', text: err instanceof ApiError ? err.message : 'Could not cancel.' });
    }
  }

  return (
    <div className="max-w-4xl">
      <h1 className="text-3xl">Review requests</h1>

      <form onSubmit={onSubmit} className="panel mt-6 grid gap-4 p-4 sm:p-5 sm:grid-cols-2" noValidate>
        <div>
          <label htmlFor="phone" className="label">
            Customer’s mobile number
          </label>
          <input id="phone" name="phone" type="tel" inputMode="tel" className="field" placeholder="98765 43210" aria-invalid={!!fields.phone} />
          {fields.phone && <p className="mt-1 text-sm text-chilli">{fields.phone}</p>}
        </div>
        <div>
          <label htmlFor="customerName" className="label">
            Name (optional)
          </label>
          <input id="customerName" name="customerName" className="field" />
        </div>
        <div>
          <label htmlFor="locationId" className="label">
            Branch
          </label>
          <Select
            key={branches?.[0]?.id ?? 'none'}
            id="locationId"
            name="locationId"
            defaultValue={branches?.[0]?.id}
            placeholder="Add a branch first"
            options={(branches ?? []).map((b) => ({ value: b.id, label: b.name, hint: b.address ?? undefined }))}
          />
        </div>
        <div className="grid gap-3 min-[420px]:grid-cols-2">
          <div>
            <label htmlFor="channel" className="label">
              Send by
            </label>
            <Select
              id="channel"
              name="channel"
              defaultValue="whatsapp_then_sms"
              options={[
                { value: 'whatsapp_then_sms', label: 'WhatsApp, SMS if it fails' },
                { value: 'whatsapp', label: 'WhatsApp only' },
                { value: 'sms', label: 'SMS only' },
              ]}
            />
          </div>
          <div>
            <label htmlFor="delayMinutes" className="label">
              When
            </label>
            <Select
              id="delayMinutes"
              name="delayMinutes"
              defaultValue={String(WHEN[0]!.value)}
              options={WHEN.map((w) => ({ value: String(w.value), label: w.label }))}
            />
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
          <button className="btn-primary" disabled={busy || !branches?.length}>
            {busy ? 'Sending…' : 'Send request'}
          </button>
          {notice?.kind === 'ok' && (
            <span role="status" className="text-leaf">
              {notice.text}
            </span>
          )}
          {notice?.kind === 'dupe' && pending && (
            <span role="alert" className="text-ink">
              {notice.text}{' '}
              <button type="button" className="font-semibold underline underline-offset-4" onClick={() => send({ ...pending, force: true })}>
                Send again
              </button>
            </span>
          )}
          {notice?.kind === 'error' && <FormError message={notice.text} />}
        </div>
      </form>

      <div className="mt-8 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl">Sent</h2>
        <label className="flex items-center gap-2 text-sm">
          <span className="text-slate">Show</span>
          <Select
            size="sm"
            className="w-48"
            align="right"
            aria-label="Status"
            value={status}
            onChange={(v) => {
              setStatus(v);
              setPage(1);
            }}
            options={[{ value: '', label: 'All statuses' }, ...Object.entries(REQUEST_STATUS).map(([k, v]) => ({ value: k, label: v.label }))]}
          />
        </label>
      </div>

      {!data ? (
        <div className="mt-6"><StarLoader /></div>
      ) : data.items.length === 0 ? (
        <p className="mt-3 text-slate">No requests yet. Send your first one above, or share a staff link with your front desk.</p>
      ) : (
        <ul className="panel mt-3 divide-y divide-line">
          {data.items.map((r) => {
            const st = REQUEST_STATUS[r.status] ?? { label: r.status, tone: 'muted' as const };
            return (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 p-4">
                <div className="min-w-0">
                  <p className="font-semibold">{r.customerName || formatPhone(r.customerPhone)}</p>
                  <p className="text-sm text-slate">
                    {[r.customerName ? formatPhone(r.customerPhone) : null, r.locationName, r.staffName && `by ${r.staffName}`]
                      .filter(Boolean)
                      .join(', ')}
                  </p>
                  {r.status === 'failed' && r.error && <p className="text-sm text-chilli">{r.error}</p>}
                </div>
                <div className="flex items-center gap-3">
                  {r.rating && <Stars value={r.rating} size={14} />}
                  <Chip tone={st.tone}>{st.label}</Chip>
                  <span className="w-20 text-right text-sm text-slate">
                    {r.status === 'scheduled' ? new Date(r.scheduledFor).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }) : timeAgo(r.createdAt)}
                  </span>
                  {r.status === 'scheduled' && (
                    <button className="btn-ghost text-sm" onClick={() => cancel(r.id)}>
                      Cancel
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {data && <Pager page={page} pageSize={data.pageSize} total={data.total} onPage={setPage} noun="requests" />}
    </div>
  );
}
