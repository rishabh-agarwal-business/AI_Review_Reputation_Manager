/**
 * Makes the signed-in app feel instant on slow connections.
 *
 * 1. `prefetchScript` (in the root <head>, dashboard URLs only) runs while the HTML is still loading and starts the requests every page needs,
 *    so they don't wait for the JavaScript to download first. `takePrefetched` hands them to `api()`.
 * 2. The last account (`/auth/me`) is kept in localStorage, so the sidebar appears at once on the
 *    next visit and the real answer replaces it a moment later.
 * 3. Page data is kept in sessionStorage for the open tab, so a reload shows the last numbers while
 *    fresh ones load. It is cleared when the tab closes and on sign-out.
 */

/** Requests almost every dashboard page makes on first load. */
const COMMON = ['/auth/me', '/billing', '/business'];
/** A prefetched answer older than this is not used (the page may not have needed it). */
const MAX_AGE_MS = 15_000;

export const prefetchScript = `(function(){try{if(location.pathname.indexOf('/dashboard')!==0)return;var p=window.__rbPrefetch={};var t=Date.now();${JSON.stringify(COMMON)}.forEach(function(k){p[k]={t:t,r:fetch('/api'+k,{credentials:'include'})}})}catch(e){}})();`;

type Prefetched = { t: number; r: Promise<Response> };

/** The response started by `prefetchScript` for this GET, once only. */
export function takePrefetched(path: string): Promise<Response> | undefined {
  if (typeof window === 'undefined') return undefined;
  const store = (window as unknown as { __rbPrefetch?: Record<string, Prefetched | undefined> }).__rbPrefetch;
  const hit = store?.[path];
  if (!hit) return undefined;
  delete store![path];
  return Date.now() - hit.t < MAX_AGE_MS ? hit.r : undefined;
}

const ME_KEY = 'rb:me';
const SWR_KEY = 'rb:swr';

export function readCachedMe<T>(): T | undefined {
  try {
    const raw = localStorage.getItem(ME_KEY);
    return raw ? (JSON.parse(raw) as T) : undefined;
  } catch {
    return undefined;
  }
}

export function writeCachedMe(me: unknown) {
  try {
    localStorage.setItem(ME_KEY, JSON.stringify(me));
  } catch {
    /* storage full or blocked: the app still works, just without the instant start */
  }
}

/** Forget everything kept for the signed-in user (sign-out, expired session). */
export function clearClientCache() {
  try {
    localStorage.removeItem(ME_KEY);
    sessionStorage.removeItem(SWR_KEY);
  } catch {
    /* ignore */
  }
  cacheMap?.clear();
}

let cacheMap: Map<string, unknown> | null = null;

/** SWR cache that survives a reload of the same tab. Only settled data is saved, never errors. */
export function persistentSwrCache(): Map<string, unknown> {
  if (cacheMap) return cacheMap;
  const map = new Map<string, unknown>();
  try {
    const saved = JSON.parse(sessionStorage.getItem(SWR_KEY) ?? '[]') as [string, unknown][];
    for (const [k, data] of saved) map.set(k, { data });
  } catch {
    /* ignore a broken entry */
  }
  const save = () => {
    try {
      const entries: [string, unknown][] = [];
      for (const [k, v] of map) {
        const data = (v as { data?: unknown } | undefined)?.data;
        if (typeof k === 'string' && !k.startsWith('$') && data !== undefined) entries.push([k, data]);
      }
      sessionStorage.setItem(SWR_KEY, JSON.stringify(entries.slice(-80)));
    } catch {
      /* too big or blocked: skip */
    }
  };
  window.addEventListener('pagehide', save);
  document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && save());
  cacheMap = map;
  return map;
}
