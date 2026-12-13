'use client';

import { useState } from 'react';
import { PlaceFinder, type PlaceMatch } from '@/components/PlaceFinder';
import { api, ApiError } from '@/lib/api';
import type { Location } from '@/lib/types';

/**
 * The way to add a branch's Google listing without connecting a Google account: pick it on Google
 * Maps, or paste the review link. Either gives customers the right "write a review" page.
 */
export function GoogleListingManual({ branches, city, onSaved }: { branches: Location[]; city?: string; onSaved: () => void }) {
  return (
    <ul className="space-y-3">
      {branches.map((b) => (
        <li key={b.id}>
          <BranchListing branch={b} city={city} onSaved={onSaved} showName={branches.length > 1} />
        </li>
      ))}
    </ul>
  );
}

function BranchListing({ branch, city, onSaved, showName }: { branch: Location; city?: string; onSaved: () => void; showName: boolean }) {
  const [changing, setChanging] = useState(!branch.googleReviewUrl);
  const [mode, setMode] = useState<'search' | 'paste'>('search');
  const [link, setLink] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(body: Record<string, string>) {
    setBusy(true);
    setError(null);
    try {
      await api(`/locations/${branch.id}`, { method: 'PATCH', body });
      setChanging(false);
      onSaved();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Couldn’t save. Try again.');
    } finally {
      setBusy(false);
    }
  }

  if (!changing && branch.googleReviewUrl) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-field)] border border-leaf/30 bg-leaf-soft p-3 text-sm">
        <div className="min-w-0">
          <p className="font-semibold text-leaf">{showName ? `${branch.name}: ` : ''}Google listing added</p>
          <p className="truncate text-slate">{branch.address || branch.googleReviewUrl}</p>
        </div>
        <div className="flex gap-3">
          <a href={branch.googleReviewUrl} target="_blank" rel="noopener noreferrer" className="font-semibold text-brand-ink underline underline-offset-4">
            Test the link
          </a>
          <button type="button" className="font-semibold text-brand-ink underline underline-offset-4" onClick={() => setChanging(true)}>
            Change
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-[var(--radius-field)] border border-line p-3">
      {showName && <p className="mb-2 font-semibold">{branch.name}</p>}
      <div className="mb-3 flex gap-1" role="group" aria-label="How to add the listing">
        {(
          [
            ['search', 'Find on Google Maps'],
            ['paste', 'Paste review link'],
          ] as const
        ).map(([m, label]) => (
          <button
            key={m}
            type="button"
            aria-pressed={mode === m}
            onClick={() => setMode(m)}
            className={`rounded-full px-3 py-1 text-sm font-semibold ${mode === m ? 'bg-brand text-on-brand' : 'border border-line bg-card text-slate'}`}
          >
            {label}
          </button>
        ))}
      </div>

      {mode === 'search' ? (
        <PlaceFinder
          endpoint="/places/search"
          selected={null}
          onSelect={(p: PlaceMatch | null) => p && save({ googlePlaceId: p.placeId })}
          onNotFound={() => setMode('paste')}
          suggest={() => [branch.name, city].filter(Boolean).join(' ')}
        />
      ) : (
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (link.trim()) void save({ googleReviewUrl: link.trim() });
          }}
        >
          <label className="block">
            <span className="label">Your Google review link</span>
            <input
              className="field mt-1"
              type="url"
              inputMode="url"
              placeholder="https://g.page/r/…/review"
              value={link}
              onChange={(e) => setLink(e.target.value)}
            />
            <span className="hint">
              On Google, search your business name, open your profile and tap <strong>Ask for reviews</strong> (or <strong>Get more reviews</strong>), then copy the link.
            </span>
          </label>
          <button className="btn-secondary py-2 text-sm" disabled={busy || !link.trim()}>
            {busy ? 'Saving…' : 'Save link'}
          </button>
        </form>
      )}
      {busy && mode === 'search' && <p className="mt-2 text-sm text-slate">Saving…</p>}
      {error && (
        <p role="alert" className="mt-2 text-sm text-chilli">
          {error}
        </p>
      )}
    </div>
  );
}
