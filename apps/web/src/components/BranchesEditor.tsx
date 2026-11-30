'use client';

import Link from 'next/link';
import { FormEvent, useState } from 'react';
import useSWR from 'swr';
import { Field, FormError } from '@/components/Field';
import { api, ApiError, fetcher, fieldErrors } from '@/lib/api';
import type { Location } from '@/lib/types';

export function BranchesEditor() {
  const { data, mutate } = useSWR<Location[]>('/locations', fetcher);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);

  async function add(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    setFields({});
    setError(null);
    try {
      await api('/locations', { body: clean({ name: f.get('name'), address: f.get('address') }) });
      form.reset();
      await mutate();
    } catch (err) {
      setFields(fieldErrors(err));
      setError(err instanceof ApiError && !err.issues ? err.message : null);
    }
  }

  async function saveReviewLink(id: string, url: string) {
    setError(null);
    try {
      await api(`/locations/${id}`, { method: 'PATCH', body: { googleReviewUrl: url } });
      setEditing(null);
      await mutate();
    } catch (err) {
      setError(err instanceof ApiError ? (err.issues?.[0]?.message ?? err.message) : 'Could not save the link.');
    }
  }

  async function remove(b: Location) {
    if (!window.confirm(`Delete the branch “${b.name}”? Its review page link will stop working.`)) return;
    await api(`/locations/${b.id}`, { method: 'DELETE' });
    await mutate();
  }

  return (
    <section aria-labelledby="branches-h">
      <h2 id="branches-h" className="text-xl">
        Branches
      </h2>
      <FormError message={error} />
      <ul className="panel mt-3 divide-y divide-line">
        {data?.map((b) => (
          <li key={b.id} className="p-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="font-semibold">{b.name}</p>
                {b.address && <p className="text-sm text-slate">{b.address}</p>}
              </div>
              <div className="flex gap-1">
                <Link href={`/dashboard/branches/${b.id}/print`} className="btn-ghost text-sm">
                  QR card
                </Link>
                <button className="btn-ghost text-sm" onClick={() => setEditing(editing === b.id ? null : b.id)}>
                  {b.googleReviewUrl ? 'Edit review link' : 'Add review link'}
                </button>
                {data.length > 1 && (
                  <button className="btn-ghost text-sm hover:text-chilli" onClick={() => remove(b)}>
                    Delete
                  </button>
                )}
              </div>
            </div>
            <p className={`mt-1 text-sm ${b.googleReviewUrl ? 'text-leaf' : 'text-chilli'}`}>
              {b.googleLocationName ? 'Linked to Google' : b.googleReviewUrl ? 'Review link added' : 'No Google review link yet'}
            </p>
            {editing === b.id && (
              <form
                className="mt-3 flex flex-wrap gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  saveReviewLink(b.id, String(new FormData(e.currentTarget).get('url')));
                }}
              >
                <label className="sr-only" htmlFor={`url-${b.id}`}>
                  Google review link
                </label>
                <input
                  id={`url-${b.id}`}
                  name="url"
                  type="url"
                  className="field min-w-0 flex-1"
                  placeholder="https://g.page/r/…/review"
                  defaultValue={b.googleReviewUrl ?? ''}
                  required
                />
                <button className="btn-secondary">Save link</button>
              </form>
            )}
          </li>
        ))}
      </ul>
      <form className="mt-4 grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end" onSubmit={add} noValidate>
        <Field label="New branch name" name="name" placeholder="Kashipur Road branch" error={fields.name} />
        <Field label="Address (optional)" name="address" error={fields.address} />
        <button className="btn-secondary">Add branch</button>
      </form>
    </section>
  );
}

export function clean(obj: Record<string, FormDataEntryValue | null>) {
  return Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== null && v !== ''));
}
