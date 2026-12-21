import { takePrefetched } from './fast';

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly issues?: { path: string; message: string }[],
  ) {
    super(message);
  }
}

let refreshing: Promise<boolean> | null = null;

/** One in-flight refresh at a time, shared by every request that hit a 401. */
function refreshSession(): Promise<boolean> {
  refreshing ??= fetch('/api/auth/refresh', { method: 'POST', credentials: 'include' })
    .then((r) => r.ok)
    .catch(() => false)
    .finally(() => {
      setTimeout(() => (refreshing = null), 0);
    });
  return refreshing;
}

type Body = Record<string, unknown> | unknown[] | FormData | undefined;

export async function api<T = unknown>(path: string, init: { method?: string; body?: Body } = {}, retry = true): Promise<T> {
  const isForm = init.body instanceof FormData;
  let res: Response;
  const method = init.method ?? (init.body ? 'POST' : 'GET');
  try {
    const early = method === 'GET' && retry ? takePrefetched(path) : undefined;
    res = early ? await early : await fetch(`/api${path}`, {
      method,
      credentials: 'include',
      headers: isForm || !init.body ? undefined : { 'Content-Type': 'application/json' },
      body: isForm ? (init.body as FormData) : init.body ? JSON.stringify(init.body) : undefined,
    });
  } catch {
    throw new ApiError('Couldn’t reach the server. Check your internet connection and try again.', 0);
  }

  if (res.status === 401 && retry && !path.startsWith('/auth/')) {
    if (await refreshSession()) return api<T>(path, init, false);
  }
  if (res.status === 204) return undefined as T;

  const text = await res.text();
  let data: { message?: string | string[]; issues?: { path: string; message: string }[] } = {};
  let isJson = true;
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    isJson = false;
  }
  if (!res.ok) {
    throw new ApiError(errorMessage(res.status, data.message, isJson), res.status, data.issues);
  }
  return data as T;
}

/** The server's own message when it gave one; otherwise what the status code means, never just "failed". */
function errorMessage(status: number, message: string | string[] | undefined, isJson: boolean): string {
  if (message) return Array.isArray(message) ? message.join(', ') : message;
  // A plain-text 5xx comes from the web server when the API behind it isn't running.
  if (!isJson && status >= 500) return 'The Rating Badhao server isn’t responding right now. Try again in a minute.';
  if (status === 401) return 'Your session has ended. Sign in again.';
  if (status === 403) return 'You don’t have permission to do this. Ask the business owner.';
  if (status === 404) return 'That wasn’t found. It may have been deleted.';
  if (status === 413) return 'That file is too large.';
  if (status === 429) return 'Too many attempts. Wait a minute and try again.';
  if (status >= 500) return `The server hit an error (${status}). Try again; if it keeps happening, contact support.`;
  return `The request was refused (${status}).`;
}

export const fetcher = <T,>(path: string) => api<T>(path);

/** Field errors from a validation failure, keyed by field name. */
export function fieldErrors(err: unknown): Record<string, string> {
  if (!(err instanceof ApiError) || !err.issues) return {};
  return Object.fromEntries(err.issues.map((i) => [i.path, i.message]));
}
