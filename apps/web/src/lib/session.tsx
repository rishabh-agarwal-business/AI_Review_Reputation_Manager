'use client';

import type { MeResponse } from '@platform/shared';
import { useRouter } from 'next/navigation';
import { createContext, ReactNode, useContext, useEffect, useRef, useState } from 'react';
import useSWR, { SWRConfig } from 'swr';
import { StarLoader } from '@/components/ui';
import { api, ApiError } from './api';
import { clearClientCache, persistentSwrCache, readCachedMe, writeCachedMe } from './fast';

interface SessionValue {
  me: MeResponse;
  refresh: () => Promise<unknown>;
  logout: () => Promise<void>;
}

const SessionContext = createContext<SessionValue | null>(null);

/** Loads the signed-in user; sends visitors without a valid session to /login. */
export function SessionProvider({ children, requireTenant = true }: { children: ReactNode; requireTenant?: boolean }) {
  return (
    <SWRConfig value={{ provider: () => (typeof window === 'undefined' ? new Map() : persistentSwrCache()), keepPreviousData: true }}>
      <Session requireTenant={requireTenant}>{children}</Session>
    </SWRConfig>
  );
}

function Session({ children, requireTenant }: { children: ReactNode; requireTenant: boolean }) {
  const router = useRouter();
  // Last known account, read after mount so the server and first client render match.
  const [cached, setCached] = useState<MeResponse>();
  // The server always renders the loader; anything remembered in this browser is used only after
  // hydration, so the first client render matches the HTML.
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setCached(readCachedMe<MeResponse>());
    setMounted(true);
  }, []);

  const { data: fresh, error, mutate } = useSWR<MeResponse>('/auth/me', (p: string) => api<MeResponse>(p), {
    revalidateOnFocus: false,
  });
  const data = fresh ?? cached;

  // If the remembered account turns out to be someone else's (signed in elsewhere in this browser),
  // drop everything kept for it and start clean rather than show another business's data.
  const checked = useRef(false);
  useEffect(() => {
    if (!fresh) return;
    if (!checked.current) {
      checked.current = true;
      const old = readCachedMe<MeResponse>();
      if (old && (old.user.id !== fresh.user.id || old.activeTenantId !== fresh.activeTenantId)) {
        clearClientCache();
        writeCachedMe(fresh);
        window.location.reload();
        return;
      }
    }
    writeCachedMe(fresh);
  }, [fresh]);

  useEffect(() => {
    if (error instanceof ApiError && error.status === 401) {
      clearClientCache();
      router.replace('/login');
    }
  }, [error, router]);

  useEffect(() => {
    if (fresh && requireTenant && !fresh.activeTenantId) router.replace('/onboarding');
  }, [fresh, requireTenant, router]);

  const signedOut = error instanceof ApiError && error.status === 401;
  if (!mounted || !data || signedOut || (requireTenant && !data.activeTenantId)) {
    return (
      <div className="grid min-h-dvh place-items-center text-slate">
        {error && !signedOut && !data ? (
          <p role="alert">Could not load your account. Refresh to try again.</p>
        ) : (
          <StarLoader label="Loading your account" size={28} />
        )}
      </div>
    );
  }

  const value: SessionValue = {
    me: data,
    refresh: () => mutate(),
    logout: async () => {
      await api('/auth/logout', { method: 'POST' }).catch(() => undefined);
      clearClientCache();
      router.replace('/login');
    },
  };
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionValue {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error('useSession must be used inside SessionProvider');
  return ctx;
}
