'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Select } from '@/components/Select';
import type { Location } from '@/lib/types';

/**
 * For shops that can't ask for a phone number: customers open the same review page themselves,
 * from a QR card, a tap card or a shared link. Ratings, Google reviews and private feedback all
 * land in the dashboard the same way as from a WhatsApp request.
 */
export function NoPhoneOptions({ branches, businessName }: { branches: Location[]; businessName?: string }) {
  const [branchId, setBranchId] = useState(branches[0]?.id ?? '');
  const [origin, setOrigin] = useState('');
  const [copied, setCopied] = useState(false);
  useEffect(() => setOrigin(window.location.origin), []);
  const branch = branches.find((b) => b.id === branchId) ?? branches[0];
  if (!branch) return null;

  const link = `${origin}/r/${branch.slug}?src=link`;
  const share = `${businessName ?? branch.name}: how was your visit? Tell us in 10 seconds: ${link}`;

  return (
    <section aria-labelledby="nophone-h" className="panel mt-6 p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="max-w-prose">
          <h2 id="nophone-h" className="text-lg">
            Can’t ask for a phone number?
          </h2>
          <p className="mt-1 text-sm text-slate">
            Let customers open your review page themselves. Their rating, Google review or private feedback shows up here just like a
            WhatsApp request.
          </p>
        </div>
        {branches.length > 1 && (
          <Select
            size="sm"
            className="w-56"
            aria-label="Branch"
            value={branch.id}
            onChange={setBranchId}
            options={branches.map((b) => ({ value: b.id, label: b.name }))}
          />
        )}
      </div>

      <div className="mt-4 grid gap-3 md:grid-cols-3">
        <div className="rounded-[var(--radius-field)] border border-line p-3">
          <p className="font-semibold">QR card at the counter</p>
          <p className="mt-1 text-sm text-slate">Print it, or add the QR to your bill or menu. Customers scan with their camera.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Link href={`/dashboard/branches/${branch.id}/print`} className="btn-primary py-2 text-sm">
              Print QR card
            </Link>
            <a className="btn-secondary py-2 text-sm" href={`/api/locations/${branch.id}/qr?format=png`} download={`${branch.slug}-qr.png`}>
              Download QR
            </a>
          </div>
        </div>

        <div className="rounded-[var(--radius-field)] border border-line p-3">
          <p className="font-semibold">Share your review link</p>
          <p className="mt-1 text-sm text-slate">On your WhatsApp status, Instagram bio, or in a broadcast to past customers.</p>
          <input className="field mt-2 font-mono text-xs" readOnly value={link} aria-label="Review page link" onFocus={(e) => e.currentTarget.select()} />
          <div className="mt-2 flex flex-wrap gap-2">
            <button
              type="button"
              className="btn-secondary py-2 text-sm"
              onClick={async () => {
                await navigator.clipboard.writeText(link).catch(() => undefined);
                setCopied(true);
              }}
            >
              {copied ? 'Copied' : 'Copy link'}
            </button>
            <a className="btn-secondary py-2 text-sm" href={`https://wa.me/?text=${encodeURIComponent(share)}`} target="_blank" rel="noreferrer">
              Share on WhatsApp
            </a>
          </div>
        </div>

        <div className="rounded-[var(--radius-field)] border border-line p-3">
          <p className="font-semibold">Tap card (NFC)</p>
          <p className="mt-1 text-sm text-slate">A sticker at the counter: customers tap their phone on it and the review page opens. No app needed.</p>
          <Link href={`/dashboard/branches/${branch.id}/print#nfc-h`} className="btn-secondary mt-3 py-2 text-sm">
            Set up a tap card
          </Link>
        </div>
      </div>
    </section>
  );
}
