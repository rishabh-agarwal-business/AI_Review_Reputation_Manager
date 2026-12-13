'use client';

import { KeyboardEvent, useState } from 'react';
import { Chip } from '@/components/Chip';
import { api, ApiError } from '@/lib/api';

export interface PlaceMatch {
  placeId: string;
  name: string;
  address: string;
  status: 'OPERATIONAL' | 'CLOSED_TEMPORARILY' | 'CLOSED_PERMANENTLY' | null;
  rating: number | null;
  reviewCount: number;
  mapsUrl: string | null;
  website: string | null;
  reviewUrl: string;
}

const STATUS: Record<string, { label: string; tone: 'good' | 'warn' | 'bad' }> = {
  OPERATIONAL: { label: 'Open', tone: 'good' },
  CLOSED_TEMPORARILY: { label: 'Temporarily closed', tone: 'warn' },
  CLOSED_PERMANENTLY: { label: 'Permanently closed', tone: 'bad' },
};

/**
 * Looks a business up on Google Maps and lets the person pick the right listing. The pick goes into
 * the surrounding form as a hidden `googlePlaceId` field.
 */
export function PlaceFinder({
  endpoint,
  suggest,
  selected,
  onSelect,
  onNotFound,
}: {
  endpoint: '/places/search' | '/admin/places';
  /** The search to start with, from the name and city typed above. */
  suggest: () => string;
  selected: PlaceMatch | null;
  onSelect: (p: PlaceMatch | null) => void;
  /** Called once a search finds nothing, or the person says it isn't there. */
  onNotFound?: () => void;
}) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<PlaceMatch[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [unavailable, setUnavailable] = useState(false);

  async function search() {
    const q = (query.trim() || suggest()).trim();
    if (q.length < 3) {
      setError('Type the business name and city first.');
      return;
    }
    setQuery(q);
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ configured: boolean; results: PlaceMatch[] }>(`${endpoint}?q=${encodeURIComponent(q)}`);
      if (!r.configured) {
        setUnavailable(true);
        onNotFound?.();
        return;
      }
      setResults(r.results);
      if (!r.results.length) onNotFound?.();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Couldn’t search Google Maps.');
    } finally {
      setBusy(false);
    }
  }

  function onKey(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter') {
      e.preventDefault();
      void search();
    }
  }

  if (unavailable)
    return (
      <p className="text-sm text-slate">
        Google Maps search isn’t available yet: the server has no Google Places API key set up. Paste your review link instead, or ask
        support to switch search on.
      </p>
    );

  if (selected) {
    return (
      <div className="rounded-[var(--radius-field)] border border-leaf/30 bg-leaf-soft p-3">
        <input type="hidden" name="googlePlaceId" value={selected.placeId} />
        <p className="text-sm font-semibold text-leaf">Found on Google Maps</p>
        <PlaceSummary p={selected} />
        <button type="button" className="mt-2 text-sm font-semibold text-brand-ink underline underline-offset-4" onClick={() => onSelect(null)}>
          Pick a different one
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <div className="flex gap-2">
        <input
          className="field"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={onKey}
          placeholder="Business name and city"
          aria-label="Search Google Maps"
        />
        <button type="button" className="btn-secondary shrink-0" onClick={search} disabled={busy}>
          {busy ? 'Searching…' : 'Search'}
        </button>
      </div>
      {error && <p className="text-sm text-chilli">{error}</p>}
      {results && results.length > 0 && (
        <ul className="divide-y divide-line rounded-[var(--radius-field)] border border-line">
          {results.map((p) => (
            <li key={p.placeId} className="flex items-start justify-between gap-3 p-3">
              <PlaceSummary p={p} />
              <button
                type="button"
                className="btn-secondary shrink-0 py-1.5 text-sm"
                disabled={p.status === 'CLOSED_PERMANENTLY'}
                onClick={() => onSelect(p)}
              >
                This one
              </button>
            </li>
          ))}
        </ul>
      )}
      {results && (
        <p className="text-sm text-slate">
          {results.length ? 'Not in the list? ' : 'Nothing found on Google Maps. '}
          <button type="button" className="font-semibold text-brand-ink underline underline-offset-4" onClick={() => onNotFound?.()}>
            It isn’t on Google
          </button>
        </p>
      )}
    </div>
  );
}

function PlaceSummary({ p }: { p: PlaceMatch }) {
  const status = p.status ? STATUS[p.status] : null;
  return (
    <div className="min-w-0 text-sm">
      <p className="font-semibold text-ink">{p.name}</p>
      <p className="text-slate">{p.address}</p>
      <p className="mt-1 flex flex-wrap items-center gap-2 text-slate">
        {status && <Chip tone={status.tone}>{status.label}</Chip>}
        <span>{p.rating != null ? `${p.rating.toFixed(1)}★, ${p.reviewCount} reviews` : 'No reviews yet'}</span>
        {p.mapsUrl && (
          <a href={p.mapsUrl} target="_blank" rel="noopener noreferrer" className="font-semibold text-brand-ink underline underline-offset-4">
            View on Maps
          </a>
        )}
      </p>
    </div>
  );
}
