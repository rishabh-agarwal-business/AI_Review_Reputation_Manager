/** ₹ from paise, Indian grouping. Compact form (₹1.2L, ₹3.4Cr) for big KPI numbers. */
export function rupees(paise: number, compact = false) {
  const r = paise / 100;
  if (compact && Math.abs(r) >= 1_00_00_000) return `₹${(r / 1_00_00_000).toFixed(1)}Cr`;
  if (compact && Math.abs(r) >= 1_00_000) return `₹${(r / 1_00_000).toFixed(1)}L`;
  if (compact && Math.abs(r) >= 10_000) return `₹${(r / 1000).toFixed(1)}k`;
  return `${r < 0 ? '−' : ''}₹${Math.abs(r).toLocaleString('en-IN', { maximumFractionDigits: Math.abs(r) < 100 ? 2 : 0 })}`;
}

export const n = (v: number) => v.toLocaleString('en-IN');

export function date(v: string | Date | null | undefined, withTime = false) {
  if (!v) return '–';
  const d = new Date(v);
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', ...(withTime ? { hour: 'numeric', minute: '2-digit' } : {}) });
}

export function ago(v: string | Date | null | undefined) {
  if (!v) return 'never';
  const s = (Date.now() - new Date(v).getTime()) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  if (s < 86400 * 30) return `${Math.floor(s / 86400)}d ago`;
  return date(v);
}

/** Change vs the previous period, as "+12%" with a direction. */
export function delta(current: number, previous: number): { label: string; dir: 'up' | 'down' | 'flat' } {
  if (!previous) return current ? { label: 'new', dir: 'up' } : { label: '–', dir: 'flat' };
  const pct = Math.round(((current - previous) / Math.abs(previous)) * 100);
  return { label: `${pct > 0 ? '+' : ''}${pct}%`, dir: pct > 0 ? 'up' : pct < 0 ? 'down' : 'flat' };
}

export const STATE_LABEL: Record<string, { label: string; tone: 'good' | 'warn' | 'bad' | 'info' | 'muted' }> = {
  paying: { label: 'Paying', tone: 'good' },
  trial: { label: 'Free trial', tone: 'info' },
  complimentary: { label: 'Free access', tone: 'info' },
  past_due: { label: 'Payment retrying', tone: 'warn' },
  lapsed: { label: 'Lapsed', tone: 'muted' },
  suspended: { label: 'Suspended', tone: 'bad' },
  none: { label: 'No plan', tone: 'muted' },
};

export const ACTION_LABEL: Record<string, string> = {
  'support.enter': 'Opened business (support access)',
  'tenant.suspend': 'Suspended business',
  'tenant.activate': 'Reactivated business',
  'trial.extend': 'Extended trial',
  'plan.grant': 'Gave free access',
  'plan.end': 'Ended free access',
  'business.update': 'Edited business details',
  'business.delete': 'Deleted business',
  'business.mark_test': 'Marked as test business',
  'business.unmark_test': 'Unmarked test business',
  'business.create': 'Created business',
  'business.verify': 'Verified business',
  'business.unverify': 'Withdrew verification',
  'member.add': 'Added team member',
  'member.remove': 'Removed team member',
  'user.update': 'Edited person',
  'user.block': 'Blocked sign-in',
  'user.unblock': 'Unblocked sign-in',
  'user.sessions_revoke': 'Signed out everywhere',
  'user.password_reset_link': 'Made password reset link',
  'user.delete': 'Deleted person',
  'smoke.seed': 'Built smoke-test data',
  'smoke.reset': 'Rebuilt smoke-test account',
};
