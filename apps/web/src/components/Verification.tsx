'use client';

import Link from 'next/link';
import { useState } from 'react';
import useSWR from 'swr';
import { api, ApiError, fetcher } from '@/lib/api';
import { clearClientCache } from '@/lib/fast';
import type { Business } from '@/lib/types';

const fmt = (s: string) => new Date(s).toLocaleDateString('en-IN', { day: 'numeric', month: 'long' });

/** Top-of-dashboard reminder while the business isn't verified. */
export function VerificationBanner() {
  const { data: biz } = useSWR<Business>('/business', fetcher);
  if (!biz || biz.verifiedAt) return null;
  return (
    <div role="status" className="mb-5 rounded-[var(--radius-panel)] border border-marigold/40 bg-marigold-soft px-4 py-3 sm:px-5">
      <p className="font-semibold">Verify your business to go live</p>
      <p className="mt-1 text-sm text-slate">
        Until we know you run {biz.name}, review requests can’t be sent in its name and your review page and QR card stay off. Everything
        else works.{' '}
        {biz.verificationRequestedAt ? `You asked us to verify it on ${fmt(biz.verificationRequestedAt)}; we’ll let you know.` : ''}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Link href="/onboarding/google" className="btn-primary py-2 text-sm">
          Connect Google (instant)
        </Link>
        <Link href="/dashboard/settings#verification" className="btn-secondary py-2 text-sm">
          {biz.verificationRequestedAt ? 'See your request' : 'Ask us to verify'}
        </Link>
      </div>
    </div>
  );
}

/** Settings section: status, the two ways to verify, and the request form. */
export function VerificationSection() {
  const { data: biz, mutate } = useSWR<Business>('/business', fetcher);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!biz) return null;

  async function send() {
    setBusy(true);
    setError(null);
    try {
      await mutate(await api<Business>('/business/verification-request', { body: { note } }), { revalidate: false });
      setNote('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Couldn’t send the request.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section id="verification" aria-labelledby="verification-h" className="scroll-mt-24">
      <h2 id="verification-h" className="text-xl">
        Verification
      </h2>
      {biz.verifiedAt ? (
        <p className="mt-2 rounded-[var(--radius-field)] bg-leaf-soft px-3 py-2 text-leaf">
          Verified on {fmt(biz.verifiedAt)}
          {biz.verifiedBy === 'google' ? ' by connecting your Google profile' : biz.verifiedBy === 'admin' ? ' by the Rating Badhao team' : ''}. Review
          requests and your review page are live.
        </p>
      ) : (
        <div className="mt-2 space-y-4">
          <p className="text-slate">
            We check that each business on Rating Badhao is run by the people using it, because messages and your review page go out in its name.
          </p>
          <div className="panel p-4">
            <p className="font-semibold">1. Connect Google (instant)</p>
            <p className="mt-1 text-sm text-slate">Connect the Google account that manages your listing and link a branch. Google only allows owners and managers, so this verifies you straight away.</p>
            <Link href="/onboarding/google" className="btn-primary mt-3 py-2 text-sm">
              Connect Google
            </Link>
          </div>
          <div className="panel p-4">
            <p className="font-semibold">2. Ask us to verify</p>
            {biz.verificationRequestedAt ? (
              <p className="mt-1 text-sm text-slate">
                You asked on {fmt(biz.verificationRequestedAt)}: “{biz.verificationRequestNote}”. We usually check within a working day and may call
                you on {biz.ownerWhatsapp}.
              </p>
            ) : (
              <>
                <p className="mt-1 text-sm text-slate">
                  Tell us how you run this business, for example your role and your GST number or shop licence. We may call you to confirm.
                </p>
                <textarea
                  className="field mt-2 min-h-24"
                  maxLength={1000}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="I’m the owner of Sharma Dental Clinic, Civil Lines, Rudrapur. GSTIN 05ABCDE1234F1Z5."
                  aria-label="How you run this business"
                />
                {error && (
                  <p role="alert" className="mt-1 text-sm text-chilli">
                    {error}
                  </p>
                )}
                <button type="button" className="btn-secondary mt-2 py-2 text-sm" disabled={busy || note.trim().length < 10} onClick={send}>
                  {busy ? 'Sending…' : 'Ask us to verify'}
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </section>
  );
}

/** Settings: sign out of every device, for a lost phone or a shared computer. */
export function SignOutEverywhere() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function run() {
    if (!window.confirm('Sign out on every phone and computer, including this one?')) return;
    setBusy(true);
    setError(null);
    try {
      await api('/auth/logout-all', { method: 'POST' });
      clearClientCache();
      window.location.assign('/login');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Couldn’t sign out everywhere.');
      setBusy(false);
    }
  }
  return (
    <section aria-labelledby="account-h">
      <h2 id="account-h" className="text-xl">
        Your account
      </h2>
      <p className="mt-1 text-slate">Lost a phone, or signed in on someone else’s computer? Sign out everywhere at once.</p>
      {error && (
        <p role="alert" className="mt-2 text-sm text-chilli">
          {error}
        </p>
      )}
      <button type="button" className="btn-secondary mt-3" onClick={run} disabled={busy}>
        {busy ? 'Signing out…' : 'Sign out of all devices'}
      </button>
    </section>
  );
}
