'use client';

import { BUSINESS_CATEGORIES } from '@platform/shared';
import Link from 'next/link';
import { ChangeEvent, FormEvent, useState } from 'react';
import useSWR from 'swr';
import { SignOutEverywhere, VerificationSection } from '@/components/Verification';
import { PhoneField } from '@/components/PhoneField';
import { Field, FormError } from '@/components/Field';
import { api, ApiError, fetcher, fieldErrors } from '@/lib/api';
import { CATEGORY_LABELS } from '@/lib/labels';
import type { Business } from '@/lib/types';
import { Select } from '@/components/Select';
import { PageLoader } from '@/components/ui';

const TONES = { warm: 'Warm', friendly: 'Friendly', professional: 'Professional', formal: 'Formal' };
const LANGUAGES = { en: 'English', hi: 'Hindi', hinglish: 'Hinglish' };

export default function SettingsPage() {
  const { data: biz, mutate } = useSWR<Business>('/business', fetcher);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [uploading, setUploading] = useState(false);

  if (!biz) return <PageLoader />;

  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const f = { ...Object.fromEntries(form), autoReplyPositive: form.get('autoReplyPositive') === 'on' };
    setFields({});
    setError(null);
    setSaved(false);
    try {
      await mutate(await api<Business>('/business', { method: 'PATCH', body: f }), { revalidate: false });
      setSaved(true);
    } catch (err) {
      setFields(fieldErrors(err));
      setError(err instanceof ApiError && !err.issues ? err.message : null);
    }
  }

  async function uploadLogo(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const body = new FormData();
    body.append('file', file);
    setUploading(true);
    setError(null);
    try {
      await api('/business/logo', { body });
      await mutate();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Upload failed.');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  }

  async function disconnectGoogle() {
    if (!window.confirm('Disconnect Google? Reviews will stop syncing until you connect again.')) return;
    await api('/google/connection', { method: 'DELETE' });
    await mutate();
  }

  return (
    <div className="max-w-2xl space-y-10">
      <h1 className="text-3xl">Settings</h1>
      <FormError message={error} />

      <section aria-labelledby="logo-h" className="flex items-center gap-4">
        <div className="grid size-16 place-items-center overflow-hidden rounded-[var(--radius-panel)] border border-line bg-card">
          {biz.logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={biz.logoUrl} alt="Your logo" className="size-full object-contain" />
          ) : (
            <span className="text-2xl font-bold text-slate" aria-hidden="true">
              {biz.name[0]}
            </span>
          )}
        </div>
        <div>
          <h2 id="logo-h" className="text-xl">
            Logo
          </h2>
          <label className="btn-secondary mt-1 cursor-pointer py-1.5 text-sm">
            {uploading ? 'Uploading…' : biz.logoUrl ? 'Replace logo' : 'Upload logo'}
            <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={uploadLogo} />
          </label>
          <p className="hint">PNG, JPG or WebP, under 2 MB.</p>
        </div>
      </section>

      <form onSubmit={save} className="space-y-5" noValidate>
        <h2 className="text-xl">Business details</h2>
        <Field label="Business name" name="name" defaultValue={biz.name} error={fields.name} />
        <div>
          <label htmlFor="category" className="label">
            Type of business
          </label>
          <Select
            id="category"
            name="category"
            defaultValue={biz.category}
            options={BUSINESS_CATEGORIES.map((c) => ({ value: c, label: CATEGORY_LABELS[c] }))}
          />
        </div>
        <Field label="City" name="city" defaultValue={biz.city} error={fields.city} />
        <PhoneField label="WhatsApp for alerts" name="ownerWhatsapp" defaultValue={biz.ownerWhatsapp} error={fields.ownerWhatsapp} />
        <Field label="GSTIN" name="gstin" defaultValue={biz.gstin ?? ''} error={fields.gstin} />

        <h2 className="pt-4 text-xl">How replies sound</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="replyTone" className="label">
              Tone
            </label>
            <Select
              id="replyTone"
              name="replyTone"
              defaultValue={biz.replyTone}
              options={Object.entries(TONES).map(([v, l]) => ({ value: v, label: l }))}
            />
          </div>
          <div>
            <label htmlFor="replyLanguage" className="label">
              Default language
            </label>
            <Select
              id="replyLanguage"
              name="replyLanguage"
              defaultValue={biz.replyLanguage}
              options={Object.entries(LANGUAGES).map(([v, l]) => ({ value: v, label: l }))}
            />
          </div>
        </div>
        <label className="flex items-start gap-3">
          <input type="checkbox" name="autoReplyPositive" defaultChecked={biz.autoReplyPositive} className="mt-1 size-4 accent-ink" />
          <span>
            <span className="font-semibold">Reply to 4–5 star reviews automatically</span>
            <span className="hint block">AI writes and posts a thank-you a few minutes after the review arrives. 1–3 star reviews always wait for you.</span>
          </span>
        </label>
        <Field
          label="Sign replies as"
          name="replySignature"
          defaultValue={biz.replySignature ?? ''}
          placeholder={`Team ${biz.name}`}
          error={fields.replySignature}
        />
        <div className="flex items-center gap-3">
          <button className="btn-primary">Save changes</button>
          {saved && (
            <span className="text-leaf" role="status">
              Changes saved
            </span>
          )}
        </div>
      </form>

      <VerificationSection />

      <section aria-labelledby="google-h">
        <h2 id="google-h" className="text-xl">
          Google Business Profile
        </h2>
        {biz.google.connected ? (
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <p className="text-leaf">Connected as {biz.google.email ?? 'your Google account'}</p>
            <Link href="/onboarding/google" className="btn-secondary py-1.5 text-sm">
              Link locations
            </Link>
            <button className="btn-ghost text-sm hover:text-chilli" onClick={disconnectGoogle}>
              Disconnect
            </button>
          </div>
        ) : (
          <Link href="/onboarding/google" className="btn-secondary mt-2">
            Connect Google profile
          </Link>
        )}
      </section>
      <SignOutEverywhere />
    </div>
  );
}
