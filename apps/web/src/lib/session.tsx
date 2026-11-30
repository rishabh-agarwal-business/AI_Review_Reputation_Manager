'use client';

import type { MeResponse } from '@platform/shared';
import { useRouter } from 'next/navigation';
import { createContext, ReactNode, useContext, useEffect } from 'react';
import useSWR from 'swr';
import { api, ApiError } from './api';

interface SessionValue {
  me: MeResponse;
  refresh: () => Promise<unknown>;
  logout: () => Promise<void>;
}

const SessionContext = createContext<SessionValue | null>(null);

/** Loads the signed-in user; sends visitors without a valid session to /login. */
export function SessionProvider({ children, requireTenant = true }: { children: ReactNode; requireTenant?: boolean }) {
  const router = useRouter();
  const { data, error, mutate } = useSWR<MeResponse>('/auth/me', (p: string) => api<MeResponse>(p), {
    revalidateOnFocus: false,
  });

  useEffect(() => {
    if (error instanceof ApiError && error.status === 401) router.replace('/login');
  }, [error, router]);

  useEffect(() => {
    if (data && requireTenant && !data.activeTenantId) router.replace('/onboarding');
  }, [data, requireTenant, router]);

  if (!data || (requireTenant && !data.activeTenantId)) {
    return (
      <div className="grid min-h-dvh place-items-center text-slate" role="status">
        {error && !(error instanceof ApiError && error.status === 401) ? 'Could not load your account. Refresh to try again.' : 'Loading…'}
      </div>
    );
  }

  const value: SessionValue = {
    me: data,
    refresh: () => mutate(),
    logout: async () => {
      await api('/auth/logout', { method: 'POST' }).catch(() => undefined);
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
