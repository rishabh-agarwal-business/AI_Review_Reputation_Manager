'use client';

import { BUSINESS_CATEGORIES } from '@platform/shared';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { FormEvent, useEffect, useRef, useState } from 'react';
import { Field, FormError } from '@/components/Field';
import { api, ApiError, fieldErrors } from '@/lib/api';
import { CATEGORY_LABELS } from '@/lib/labels';
import { useSession } from '@/lib/session';
import { Select } from '@/components/Select';
import { PlaceFinder, type PlaceMatch } from '@/components/PlaceFinder';

export default function BusinessStep() {
  const router = useRouter();
  const { me, refresh } = useSession();
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [place, setPlace] = useState<PlaceMatch | null>(null);
  const [notOnGoogle, setNotOnGoogle] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);

  // Already has a business: continue where they left off.
  useEffect(() => {
    if (me.activeTenantId) router.replace('/onboarding/google');
  }, [me.activeTenantId, router]);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true);
    setError(null);
    setFields({});
    try {
      await api('/business', {
        body: {
          name: f.get('name'),
          category: f.get('category'),
          city: f.get('city'),
          ownerWhatsapp: f.get('ownerWhatsapp'),
          gstin: f.get('gstin'),
          googlePlaceId: place?.placeId,
        },
      });
      await refresh();
      router.push('/onboarding/google');
    } catch (err) {
      setFields(fieldErrors(err));
      setError(err instanceof ApiError && !err.issues ? err.message : null);
      setBusy(false);
    }
  }

  return (
    <>
      <h1 className="text-3xl">Tell us about your business</h1>
      <p className="mt-1 text-slate">This appears on your review page and in reply drafts.</p>
      <form ref={formRef} className="mt-8 space-y-5" onSubmit={onSubmit} noValidate>
        <FormError message={error} />
        <Field label="Business name" name="name" placeholder="Sharma Dental Clinic" required error={fields.name} />
        <div>
          <label htmlFor="category" className="label">
            Type of business
          </label>
          <Select
            id="category"
            name="category"
            defaultValue="clinic"
            options={BUSINESS_CATEGORIES.map((c) => ({ value: c, label: CATEGORY_LABELS[c] }))}
          />
        </div>
        <Field label="City" name="city" placeholder="Rudrapur" required error={fields.city} />
        <div>
          <p className="label">Find your business on Google Maps</p>
          <p className="hint mb-2 mt-0">Optional. It adds your Google review link and a Directions button to your review page.</p>
          <PlaceFinder
            endpoint="/places/search"
            selected={place}
            onSelect={(p) => {
              setPlace(p);
              if (p) setNotOnGoogle(false);
            }}
            onNotFound={() => setNotOnGoogle(true)}
            suggest={() => {
              const f = formRef.current ? new FormData(formRef.current) : null;
              return [f?.get('name'), f?.get('city')].filter(Boolean).join(' ');
            }}
          />
          {notOnGoogle && !place && (
            <div className="mt-3 rounded-[var(--radius-field)] border border-marigold/40 bg-marigold-soft p-3 text-sm">
              <p className="font-semibold text-ink">Not on Google yet? That’s fine.</p>
              <p className="mt-1 text-slate">
                You can carry on now. To get Google reviews you’ll need a free Google Business Profile; it takes about 15 minutes.
              </p>
              <Link href="/help/google-business-profile" target="_blank" className="mt-2 inline-block font-semibold text-brand-ink underline underline-offset-4">
                See how to create one, step by step
              </Link>
            </div>
          )}
        </div>
        <Field
          label="Your WhatsApp number"
          name="ownerWhatsapp"
          type="tel"
          inputMode="tel"
          placeholder="+91 98765 43210"
          hint="We send bad-review alerts here."
          required
          error={fields.ownerWhatsapp}
        />
        <Field label="GSTIN (optional)" name="gstin" placeholder="05ABCDE1234F1Z5" hint="Printed on your invoices." error={fields.gstin} />
        <button className="btn-primary" disabled={busy}>
          {busy ? 'Saving…' : 'Continue'}
        </button>
      </form>
    </>
  );
}
