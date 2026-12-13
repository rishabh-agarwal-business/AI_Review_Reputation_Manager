'use client';

import { FormEvent, useState } from 'react';
import useSWR from 'swr';
import { PhoneField } from '@/components/PhoneField';
import { clean } from '@/components/BranchesEditor';
import { Field, FormError } from '@/components/Field';
import { paginate, Pager } from '@/components/Pager';
import { api, ApiError, fetcher, fieldErrors } from '@/lib/api';
import type { Location, StaffMember } from '@/lib/types';
import { Select } from '@/components/Select';

const STAFF_PAGE_SIZE = 8;

export function StaffEditor() {
  const { data, mutate } = useSWR<StaffMember[]>('/staff', fetcher);
  const { data: branches } = useSWR<Location[]>('/locations', fetcher);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [query, setQuery] = useState('');
  const filtered = (data ?? []).filter((s) => {
    const q = query.trim().toLowerCase();
    return !q || s.name.toLowerCase().includes(q) || (s.phone ?? '').includes(q);
  });
  const visible = paginate(filtered, page, STAFF_PAGE_SIZE);

  async function add(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    setFields({});
    setError(null);
    try {
      await api('/staff', { body: clean({ name: f.get('name'), phone: f.get('phone'), locationId: f.get('locationId') }) });
      form.reset();
      await mutate();
    } catch (err) {
      setFields(fieldErrors(err));
      setError(err instanceof ApiError && !err.issues ? err.message : null);
    }
  }

  async function copy(s: StaffMember) {
    await navigator.clipboard.writeText(s.mobileLink);
    setCopied(s.id);
    setTimeout(() => setCopied(null), 2000);
  }

  async function toggle(s: StaffMember) {
    await api(`/staff/${s.id}`, { method: 'PATCH', body: { active: !s.active } });
    await mutate();
  }

  async function rotate(s: StaffMember) {
    if (!window.confirm(`Make a new link for ${s.name}? The old link stops working.`)) return;
    await api(`/staff/${s.id}/rotate-link`, { method: 'POST' });
    await mutate();
  }

  const branchName = (id: string | null) => branches?.find((b) => b.id === id)?.name;

  return (
    <section aria-labelledby="staff-h">
      <h2 id="staff-h" className="text-xl">
        Front-desk staff
      </h2>
      <p className="mt-1 max-w-prose text-slate">
        Each person gets a private link to send review requests from their phone. No password needed.
      </p>
      <FormError message={error} />
      {data && data.length > STAFF_PAGE_SIZE && (
        <div className="mt-3">
          <label htmlFor="staff-search" className="sr-only">
            Search staff
          </label>
          <input
            id="staff-search"
            className="field max-w-xs"
            placeholder="Search by name or phone"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(1);
            }}
          />
        </div>
      )}
      {data && data.length > 0 && filtered.length === 0 && <p className="mt-3 text-slate">No staff match “{query}”.</p>}
      {visible.length > 0 && (
        <ul className="panel mt-3 divide-y divide-line">
          {visible.map((s) => (
            <li key={s.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
              <div className={s.active ? '' : 'opacity-60'}>
                <p className="font-semibold">
                  {s.name} {!s.active && <span className="text-sm font-normal text-slate">(paused)</span>}
                </p>
                <p className="text-sm text-slate">{[s.phone, branchName(s.locationId)].filter(Boolean).join(', ') || 'All branches'}</p>
              </div>
              <div className="flex flex-wrap gap-1">
                <button className="btn-secondary py-1.5 text-sm" onClick={() => copy(s)} aria-live="polite">
                  {copied === s.id ? 'Link copied' : 'Copy link'}
                </button>
                <button className="btn-ghost text-sm" onClick={() => toggle(s)}>
                  {s.active ? 'Pause' : 'Resume'}
                </button>
                <button className="btn-ghost text-sm" onClick={() => rotate(s)}>
                  New link
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <Pager page={page} pageSize={STAFF_PAGE_SIZE} total={filtered.length} onPage={setPage} noun="staff" />
      <form className="mt-4 grid gap-3 sm:grid-cols-2" onSubmit={add} noValidate>
        <Field label="Name" name="name" placeholder="Pooja" error={fields.name} />
        <PhoneField label="Phone (optional)" name="phone" error={fields.phone} />
        <div>
          <label htmlFor="locationId" className="label">
            Branch
          </label>
          <Select
            id="locationId"
            name="locationId"
            defaultValue=""
            options={[{ value: '', label: 'All branches' }, ...(branches ?? []).map((b) => ({ value: b.id, label: b.name }))]}
          />
        </div>
        <div className="flex items-end">
          <button className="btn-secondary w-full sm:w-auto">Add staff member</button>
        </div>
      </form>
    </section>
  );
}
