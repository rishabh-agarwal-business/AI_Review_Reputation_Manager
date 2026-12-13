'use client';

import { BUSINESS_CATEGORIES } from '@platform/shared';
import { useRouter } from 'next/navigation';
import { FormEvent, useRef, useState } from 'react';
import { PhoneField } from '@/components/PhoneField';
import { Modal } from '@/components/admin/Dialog';
import { SetupLink } from '@/components/admin/SetupLink';
import { Field } from '@/components/Field';
import { PlaceFinder, type PlaceMatch } from '@/components/PlaceFinder';
import { Select } from '@/components/Select';
import { api, ApiError, fieldErrors } from '@/lib/api';
import { CATEGORY_LABELS } from '@/lib/labels';

interface Created {
  id: string;
  ownerCreated: boolean;
  setupLink: string | null;
}

/** Sets up a business on someone's behalf: details, first branch, optional owner login, 14-day trial. */
export function CreateBusinessDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const router = useRouter();
  const [withLogin, setWithLogin] = useState(true);
  const [place, setPlace] = useState<PlaceMatch | null>(null);
  const [manual, setManual] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [done, setDone] = useState<(Created & { ownerName: string; whatsapp: string }) | null>(null);

  function close() {
    setDone(null);
    setPlace(null);
    setManual(false);
    setError(null);
    setFields({});
    onClose();
  }

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const get = (k: string) => String(f.get(k) ?? '').trim();
    const body: Record<string, unknown> = {
      name: get('name'),
      category: get('category'),
      city: get('city'),
      address: get('address'),
      googleReviewUrl: get('googleReviewUrl'),
      ownerWhatsapp: get('ownerWhatsapp'),
      gstin: get('gstin'),
      googlePlaceId: place?.placeId,
      verificationNote: place ? undefined : get('verificationNote'),
    };
    if (!place && get('verificationNote').length < 10) {
      setError('Pick the business on Google Maps, or say how you checked it is real.');
      return;
    }
    if (withLogin) body.owner = { name: get('ownerName'), email: get('ownerEmail') };
    setBusy(true);
    setError(null);
    setFields({});
    try {
      const created = await api<Created>('/admin/businesses', { body });
      if (created.setupLink) setDone({ ...created, ownerName: get('ownerName'), whatsapp: get('ownerWhatsapp') });
      else router.push(`/admin/businesses/${created.id}`);
    } catch (err) {
      const fe = fieldErrors(err);
      setFields(fe);
      setError(Object.keys(fe).length ? 'Check the highlighted fields.' : err instanceof ApiError ? err.message : 'Couldn’t create the business');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open={open} title={done ? 'Business created' : 'Add a business'} onClose={close}>
      {done ? (
        <div className="space-y-4">
          <p className="text-slate">It’s on a 14-day free trial. Open it to add staff, more branches, or connect Google for them.</p>
          {done.setupLink && <SetupLink link={done.setupLink} name={done.ownerName} whatsapp={done.whatsapp} />}
          <div className="flex justify-end gap-2">
            <button type="button" className="btn-secondary" onClick={close}>
              Close
            </button>
            <button type="button" className="btn-primary" onClick={() => router.push(`/admin/businesses/${done.id}`)}>
              Open business
            </button>
          </div>
        </div>
      ) : (
        <form ref={formRef} className="max-h-[70dvh] space-y-3 overflow-y-auto pr-1" onSubmit={onSubmit} noValidate>
          <p className="text-slate">For owners who need help getting started. You can change everything later with “Open as this business”.</p>
          {error && <p className="text-sm font-semibold text-chilli" role="alert">{error}</p>}
          <Field label="Business name" name="name" required placeholder="Sharma Dental Clinic" error={fields.name} />
          <div>
            <span className="label">Type of business</span>
            <Select name="category" aria-label="Type of business" defaultValue="clinic" options={BUSINESS_CATEGORIES.map((c) => ({ value: c, label: CATEGORY_LABELS[c] }))} />
          </div>
          <Field label="City" name="city" required placeholder="Rudrapur" error={fields.city} />

          <fieldset className="rounded-[var(--radius-field)] border border-line p-3">
            <legend className="px-1 text-sm font-semibold">Check it’s a real business</legend>
            <p className="mb-2 text-sm text-slate">Find it on Google Maps. Its address and review link are filled in from there.</p>
            <PlaceFinder
              endpoint="/admin/places"
              selected={place}
              onSelect={(p) => {
                setPlace(p);
                if (p) setManual(false);
              }}
              onNotFound={() => setManual(true)}
              suggest={() => {
                const f = formRef.current ? new FormData(formRef.current) : null;
                return [f?.get('name'), f?.get('city')].filter(Boolean).join(' ');
              }}
            />
            {!place && (
              <div className="mt-3">
                {!manual && (
                  <button type="button" className="text-sm font-semibold text-brand-ink underline underline-offset-4" onClick={() => setManual(true)}>
                    Not on Google? Check it another way
                  </button>
                )}
                {manual && (
                  <label className="block">
                    <span className="label">How did you check it?</span>
                    <textarea
                      name="verificationNote"
                      className="field mt-1 min-h-20"
                      maxLength={500}
                      placeholder="Visited the shop on 4 Dec, saw the signboard and GST certificate 05ABCDE1234F1Z5."
                    />
                    <span className="hint">Saved in the audit log. Help them create a Google profile too; they’ll need it for reviews.</span>
                  </label>
                )}
              </div>
            )}
          </fieldset>

          {!place && (
            <Field label="Shop address (optional)" name="address" placeholder="Shop 4, Civil Lines" hint="Shown on their review page with a Directions button." error={fields.address} />
          )}
          <PhoneField label="Owner’s WhatsApp number" name="ownerWhatsapp" required hint="Bad-review alerts and the monthly report go here." error={fields.ownerWhatsapp} />
          {!place && (
            <Field label="Google review link (optional)" name="googleReviewUrl" type="url" placeholder="https://g.page/r/…/review" hint="From their Google profile: Ask for reviews → copy link." error={fields.googleReviewUrl} />
          )}
          <Field label="GSTIN (optional)" name="gstin" error={fields.gstin} />

          <fieldset className="rounded-[var(--radius-field)] border border-line p-3">
            <legend className="px-1 text-sm font-semibold">Owner’s login</legend>
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" className="mt-1" checked={withLogin} onChange={(e) => setWithLogin(e.target.checked)} />
              <span>Give the owner their own login. Leave this off if they won’t use the dashboard; you’ll run it for them and they still get WhatsApp alerts.</span>
            </label>
            {withLogin && (
              <div className="mt-3 space-y-3">
                <Field label="Owner’s name" name="ownerName" required error={fields['owner.name']} />
                <Field label="Owner’s email (their Gmail)" name="ownerEmail" type="email" required hint="If they already have an account, the business is added to it." error={fields['owner.email']} />
              </div>
            )}
          </fieldset>

          <div className="flex justify-end gap-2 pt-1">
            <button type="button" className="btn-secondary" onClick={close}>
              Cancel
            </button>
            <button className="btn-primary" disabled={busy}>
              {busy ? 'Creating…' : 'Create business'}
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}
