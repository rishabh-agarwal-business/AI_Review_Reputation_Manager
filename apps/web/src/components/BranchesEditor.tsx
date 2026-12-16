'use client';

import Link from 'next/link';
import { FormEvent, useState } from 'react';
import useSWR from 'swr';
import { Field, FormError } from '@/components/Field';
import { api, ApiError, fetcher, fieldErrors } from '@/lib/api';
import type { Location } from '@/lib/types';
import { mapsLinks } from '@platform/shared';
import { PlaceFinder } from '@/components/PlaceFinder';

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

  async function saveBranch(id: string, f: FormData) {
    setError(null);
    try {
      const body: Record<string, unknown> = { name: String(f.get('name') ?? '').trim(), address: String(f.get('address') ?? '').trim() };
      const url = String(f.get('url') ?? '').trim();
      if (url) body.googleReviewUrl = url;
      await api(`/locations/${id}`, { method: 'PATCH', body });
      setEditing(null);
      await mutate();
    } catch (err) {
      setError(err instanceof ApiError ? (err.issues?.[0]?.message ?? err.message) : 'Could not save the branch.');
    }
  }

  /** Picking the branch on Google Maps fills its review link, map pin and (if empty) address. */
  async function linkPlace(id: string, placeId: string) {
    setError(null);
    try {
      await api(`/locations/${id}`, { method: 'PATCH', body: { googlePlaceId: placeId } });
      setEditing(null);
      await mutate();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not link the Google listing.');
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
                {b.address ? (
                  <p className="text-sm text-slate">
                    {b.address}{' '}
                    <a
                      href={mapsLinks(b).view}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-semibold text-brand-ink underline-offset-4 hover:underline"
                    >
                      Map<span className="sr-only"> of {b.name} (opens Google Maps)</span>
                    </a>
                  </p>
                ) : (
                  <p className="text-sm text-slate">Add the address so customers get directions on your review page.</p>
                )}
              </div>
              <div className="flex gap-1">
                <Link href={`/dashboard/branches/${b.id}/print`} className="btn-ghost text-sm">
                  QR card
                </Link>
                <button className="btn-ghost text-sm" onClick={() => setEditing(editing === b.id ? null : b.id)}>
                  {editing === b.id ? 'Close' : 'Edit'}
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
                className="mt-3 grid gap-3 rounded-[var(--radius-field)] bg-paper p-3 sm:grid-cols-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  void saveBranch(b.id, new FormData(e.currentTarget));
                }}
              >
                <label className="block">
                  <span className="label">Branch name</span>
                  <input name="name" className="field mt-1" defaultValue={b.name} required minLength={2} />
                </label>
                <label className="block">
                  <span className="label">Address</span>
                  <input name="address" className="field mt-1" defaultValue={b.address ?? ''} placeholder="Shop 4, Civil Lines, Rudrapur" autoComplete="street-address" />
                </label>
                {!b.googleLocationName && (
                  <div className="sm:col-span-2">
                    <p className="label">Find on Google Maps</p>
                    <p className="hint mb-2 mt-0">Pick this branch’s listing to fill the review link and map pin, or paste the link below.</p>
                    <PlaceFinder
                      endpoint="/places/search"
                      selected={null}
                      onSelect={(p) => p && void linkPlace(b.id, p.placeId)}
                      suggest={() => [b.name, b.address].filter(Boolean).join(' ')}
                    />
                  </div>
                )}
                <label className="block sm:col-span-2">
                  <span className="label">Google review link</span>
                  <input
                    name="url"
                    type="url"
                    className="field mt-1"
                    placeholder="https://g.page/r/…/review"
                    defaultValue={b.googleReviewUrl ?? ''}
                    disabled={!!b.googleLocationName}
                  />
                  <span className="hint">
                    {b.googleLocationName
                      ? 'Set automatically because this branch is linked to Google.'
                      : 'On Google, open your business profile, tap “Ask for reviews” and copy the link.'}
                  </span>
                </label>
                <div className="flex gap-2 sm:col-span-2">
                  <button className="btn-primary py-2">Save branch</button>
                  <button type="button" className="btn-ghost" onClick={() => setEditing(null)}>
                    Cancel
                  </button>
                </div>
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
