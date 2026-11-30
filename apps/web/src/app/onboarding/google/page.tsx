'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import useSWR from 'swr';
import { FormError } from '@/components/Field';
import { api, ApiError, fetcher } from '@/lib/api';
import type { GoogleLocation, Location } from '@/lib/types';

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
          <p className="text-slate">Checking connection…</p>
        ) : status.connected ? (
          <>
            <p className="rounded-[var(--radius-field)] bg-leaf-soft px-3 py-2 text-leaf">
              Connected as {status.email ?? 'your Google account'}.
            </p>
            <LinkLocations branches={branches ?? []} onLinked={() => reloadBranches()} />
          </>
        ) : (
          <div className="panel p-5">
            {status.configured ? (
              <>
                <p>Sign in with the Google account that manages your listing on Google Maps.</p>
                <button className="btn-primary mt-4" onClick={connect} disabled={connecting}>
                  {connecting ? 'Opening Google…' : 'Connect Google profile'}
                </button>
              </>
            ) : (
              <p className="text-slate">
                Google connection is not switched on for this server yet. You can skip this step and paste your review link
                for each branch on the next step.
              </p>
            )}
            {status.lastError && <p className="mt-3 text-sm text-chilli">Last error: {status.lastError}</p>}
          </div>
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
  if (!data) return <p className="text-slate">Loading your Google locations…</p>;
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
                <select
                  className="field py-1.5"
                  defaultValue=""
                  disabled={busy === g.googleLocationName}
                  onChange={(e) => e.target.value && link(g, e.target.value)}
                >
                  <option value="" disabled>
                    Link to branch…
                  </option>
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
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
