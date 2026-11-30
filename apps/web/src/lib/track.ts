/**
 * Anonymous product analytics for the admin console: page views and clicks on elements marked
 * data-track="label". No cookies; a random visitor id lives in localStorage. Admin pages are never tracked.
 */
const VID = 'rb_vid';
const UTM = 'rb_utm';

function visitorId() {
  try {
    let v = localStorage.getItem(VID);
    if (!v) {
      v = crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
      localStorage.setItem(VID, v);
    }
    return v;
  } catch {
    return 'no-storage-visitor';
  }
}

/** UTM tags from the landing URL, remembered for the rest of the visit. */
function utm(): { us?: string; um?: string; uc?: string } {
  try {
    const q = new URLSearchParams(window.location.search);
    if (q.get('utm_source') || q.get('utm_campaign')) {
      const v = { us: q.get('utm_source') ?? undefined, um: q.get('utm_medium') ?? undefined, uc: q.get('utm_campaign') ?? undefined };
      sessionStorage.setItem(UTM, JSON.stringify(v));
      return v;
    }
    return JSON.parse(sessionStorage.getItem(UTM) ?? '{}');
  } catch {
    return {};
  }
}

export function track(name: 'page_view' | 'click' | 'signup', label?: string) {
  if (typeof window === 'undefined' || window.location.pathname.startsWith('/admin')) return;
  const body = JSON.stringify({
    v: visitorId(),
    n: name,
    p: window.location.pathname,
    l: label?.slice(0, 80),
    r: name === 'page_view' ? document.referrer || undefined : undefined,
    ...utm(),
  });
  try {
    const blob = new Blob([body], { type: 'application/json' });
    if (navigator.sendBeacon?.('/api/t', blob)) return;
  } catch {
    /* fall through to fetch */
  }
  fetch('/api/t', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: true }).catch(() => undefined);
}
