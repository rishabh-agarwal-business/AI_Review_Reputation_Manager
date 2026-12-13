'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import useSWR from 'swr';
import { FormError } from '@/components/Field';
import { api, ApiError, fetcher } from '@/lib/api';
import type { GoogleLocation, Location } from '@/lib/types';
import { Select } from '@/components/Select';
import { StarLoader } from '@/components/ui';
import { GoogleListingManual } from '@/components/GoogleListingManual';

interface GoogleStatus {
  configured: boolean;
  connected: boolean;
  email?: string | null;
  lastError?: string | null;
}

function GoogleStep() {
  const router = useRouter();
  const params = useSearchParams();
  const { data: status } = useSWR<GoogleStatus>('/google/status', fetcher);
  const { data: branches, mutate: reloadBranches } = useSWR<Location[]>('/locations', fetcher);
  const [error, setError] = useState<string | null>(
    params.get('google') === 'error'
      ? (params.get('message') ?? 'Google connection failed.')
      : params.get('google') === 'denied'
        ? 'Google access was not granted. Connect again and allow "manage your business listing".'
        : null,
  );
  const [connecting, setConnecting] = useState(false);

  async function connect() {
    setConnecting(true);
    setError(null);
    try {
      const { url } = await api<{ url: string }>('/google/connect-url');
      window.location.href = url;
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not start Google sign-in.');
      setConnecting(false);
    }
  }

  return (
    <>
      <h1 className="text-3xl">Connect your Google Business Profile</h1>
      <p className="mt-1 max-w-prose text-slate">
        This lets us read your Google reviews, post your replies, and use your real review link.
      </p>
      <div className="mt-8 space-y-5">
        <FormError message={error} />
        {!status ? (
          <StarLoader label="Checking your Google connection" />
        ) : status.connected ? (
          <>
            <p className="rounded-[var(--radius-field)] bg-leaf-soft px-3 py-2 text-leaf">
              Connected as {status.email ?? 'your Google account'}.
            </p>
            <LinkLocations branches={branches ?? []} onLinked={() => reloadBranches()} />
          </>
        ) : (
          <div className="panel p-4 sm:p-5">
            {status.configured ? (
              <>
                <ol className="space-y-3">
                  {[
                    ['Use the right Google account', 'Sign in with the Gmail that owns or manages your listing on Google Maps.'],
                    ['Allow access', 'On Google’s screen, tick “See, edit, create and delete your Google business listings”.'],
                    ['Pick your branches', 'Back here, choose which Google listing belongs to each branch.'],
                  ].map(([t, d], i) => (
                    <li key={t} className="flex gap-3">
                      <span className="grid size-7 shrink-0 place-items-center rounded-full bg-brand-soft text-sm font-bold text-brand-ink" aria-hidden="true">
                        {i + 1}
                      </span>
                      <span>
                        <span className="font-semibold">{t}.</span> <span className="text-slate">{d}</span>
                      </span>
                    </li>
                  ))}
                </ol>
                <button className="btn-primary mt-5" onClick={connect} disabled={connecting}>
                  {connecting ? 'Opening Google…' : 'Connect Google profile'}
                </button>
              </>
            ) : (
              <p className="text-slate">Connecting a Google account isn’t switched on yet. Add your listing below instead; it works the same for review requests.</p>
            )}
            {status.lastError && <p className="mt-3 text-sm text-chilli">Last error: {status.lastError}</p>}
            <p className="mt-4 border-t border-line pt-3 text-sm text-slate">
              Not on Google Maps yet?{' '}
              <Link href="/help/google-business-profile" target="_blank" className="font-semibold text-brand-ink underline underline-offset-4">
                See how to create your free Business Profile
              </Link>
              , step by step. Once Google verifies it, come back and connect.
            </p>
          </div>
        )}
        {!status?.connected && (
          <section aria-labelledby="manual-h" className="panel p-4 sm:p-5">
            <h2 id="manual-h" className="text-lg">
              Or add your Google listing yourself
            </h2>
            <p className="mt-1 text-sm text-slate">
              No Google sign-in needed. Customers get your real “write a review” page and a Directions button. You can connect your
              Google account later to reply to reviews from here.
            </p>
            <div className="mt-4">
              {branches ? <GoogleListingManual branches={branches} onSaved={() => reloadBranches()} /> : <StarLoader label="Loading your branches" />}
            </div>
          </section>
        )}
        <div className="flex gap-3">
          <button className="btn-primary" onClick={() => router.push('/onboarding/team')}>
            Continue
          </button>
          {!status?.connected && (
            <Link href="/onboarding/team" className="btn-ghost">
              Skip for now
            </Link>
          )}
        </div>
      </div>
    </>
  );
}

function LinkLocations({ branches, onLinked }: { branches: Location[]; onLinked: () => void }) {
  const { data, error, mutate } = useSWR<GoogleLocation[]>('/google/locations', fetcher);
  const [busy, setBusy] = useState<string | null>(null);
  const [linkError, setLinkError] = useState<string | null>(null);

  if (error) return <FormError message={error instanceof ApiError ? error.message : 'Could not load your Google locations.'} />;
  if (!data) return <StarLoader label="Loading your Google locations" />;
  if (!data.length) return <p className="text-slate">This Google account doesn’t manage any business locations.</p>;

  async function link(g: GoogleLocation, locationId: string) {
    setBusy(g.googleLocationName);
    setLinkError(null);
    try {
      await api('/google/link', {
        body: { locationId, googleLocationName: g.googleLocationName, googleAccountName: g.googleAccountName },
      });
      await mutate();
      onLinked();
    } catch (err) {
      setLinkError(err instanceof ApiError ? err.message : 'Linking failed.');
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="panel divide-y divide-line">
      <FormError message={linkError} />
      {data.map((g) => {
        const linked = branches.find((b) => b.id === g.linkedLocationId);
        return (
          <div key={g.googleLocationName} className="flex flex-wrap items-center justify-between gap-3 p-4">
            <div>
              <p className="font-semibold">{g.title}</p>
              <p className="text-sm text-slate">{g.address || 'No address on Google'}</p>
            </div>
            {linked ? (
              <span className="text-sm text-leaf">Linked to {linked.name}</span>
            ) : (
              <label className="flex items-center gap-2 text-sm">
                <span className="sr-only">Link {g.title} to branch</span>
                <Select
                  size="sm"
                  aria-label="Link to branch"
                  placeholder="Link to branch…"
                  disabled={busy === g.googleLocationName}
                  onChange={(v) => v && link(g, v)}
                  options={branches.map((b) => ({ value: b.id, label: b.name }))}
                />
              </label>
            )}
          </div>
        );
      })}
    </div>
  );
}

export default function Page() {
  return (
    <Suspense>
      <GoogleStep />
    </Suspense>
  );
}
