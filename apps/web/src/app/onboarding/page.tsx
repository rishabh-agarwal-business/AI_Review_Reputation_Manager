'use client';

import { BUSINESS_CATEGORIES } from '@platform/shared';
import { useRouter } from 'next/navigation';
import { FormEvent, useEffect, useState } from 'react';
import { Field, FormError } from '@/components/Field';
import { api, ApiError, fieldErrors } from '@/lib/api';
import { CATEGORY_LABELS } from '@/lib/labels';
import { useSession } from '@/lib/session';

export default function BusinessStep() {
  const router = useRouter();
  const { me, refresh } = useSession();
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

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
      <form className="mt-8 space-y-5" onSubmit={onSubmit} noValidate>
        <FormError message={error} />
        <Field label="Business name" name="name" placeholder="Sharma Dental Clinic" required error={fields.name} />
        <div>
          <label htmlFor="category" className="label">
            Type of business
          </label>
          <select id="category" name="category" className="field" defaultValue="clinic">
            {BUSINESS_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {CATEGORY_LABELS[c]}
              </option>
            ))}
          </select>
        </div>
        <Field label="City" name="city" placeholder="Rudrapur" required error={fields.city} />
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
