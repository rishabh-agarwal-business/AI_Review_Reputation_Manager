'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { FormEvent, useState } from 'react';
import useSWR from 'swr';
import { AdminHeader, useToast } from '@/components/admin/AdminShell';
import { Card } from '@/components/admin/charts';
import { ConfirmDialog } from '@/components/admin/Dialog';
import { ACTION_LABEL, ago, date, STATE_LABEL } from '@/components/admin/format';
import { Chip } from '@/components/Chip';
import { PageSkeleton } from '@/components/ui';
import { api, ApiError, fetcher } from '@/lib/api';
import { useSession } from '@/lib/session';

interface Person {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  isPlatformAdmin: boolean;
  blockedAt: string | null;
  lastLoginAt: string | null;
  createdAt: string;
  memberships: { tenantId: string; name: string; status: string; isTest: boolean; role: string; state: string; joinedAt: string }[];
  sessions: { id: string; createdAt: string; userAgent: string | null; ip: string | null }[];
  audit: { action: string; meta: Record<string, unknown> | null; createdAt: string; actor: string | null; business: string | null }[];
}

type Dialog = null | 'block' | 'unblock' | 'revoke' | 'admin' | 'delete';

/** "Chrome on Android" from a user agent, good enough for a sessions list. */
function device(ua: string | null) {
  if (!ua) return 'Unknown device';
  const browser = /Edg\//.test(ua) ? 'Edge' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : 'Browser';
  const os = /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iPhone' : /Mac OS/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows' : /Linux/.test(ua) ? 'Linux' : '';
  return os ? `${browser} on ${os}` : browser;
}

export default function AdminPerson() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const toast = useToast();
  const { me } = useSession();
  const { data: u, mutate, error } = useSWR<Person>(`/admin/users/${id}`, fetcher);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [link, setLink] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const self = me.user.id === id;

  async function run(fn: () => Promise<unknown>, done: string) {
    try {
      await fn();
      toast(done);
      setDialog(null);
      await mutate();
    } catch (err) {
      toast(err instanceof ApiError ? err.message : 'That didn’t work', 'bad');
    }
  }

  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setSaving(true);
    await run(
      () => api(`/admin/users/${id}`, { method: 'PATCH', body: { name: String(f.get('name')).trim(), email: String(f.get('email')).trim(), phone: String(f.get('phone') ?? '').trim() || null } }),
      'Saved',
    );
    setSaving(false);
  }

  async function resetLink() {
    try {
      const r = await api<{ link: string }>(`/admin/users/${id}/password-reset`, { method: 'POST' });
      setLink(r.link);
      await navigator.clipboard?.writeText(r.link).catch(() => undefined);
      toast('Reset link copied. It works once, for 30 minutes.');
    } catch (err) {
      toast(err instanceof ApiError ? err.message : 'Couldn’t make a link', 'bad');
    }
  }

  if (error) return <p className="text-chilli">{error instanceof ApiError && error.status === 404 ? 'This person no longer exists.' : 'Couldn’t load this person.'}</p>;
  if (!u) return <PageSkeleton rows={2} />;

  return (
    <div className="space-y-5">
      <Link href="/admin/users" className="text-sm font-semibold text-slate hover:text-brand-ink">
        ‹ All people
      </Link>
      <AdminHeader
        title={u.name}
        sub={
          <span className="inline-flex flex-wrap items-center gap-2">
            {u.isPlatformAdmin && <Chip tone="info">Platform admin</Chip>}
            {u.blockedAt && <Chip tone="bad">Blocked {date(u.blockedAt)}</Chip>}
            <span>
              Joined {date(u.createdAt)}, signed in {ago(u.lastLoginAt)}
            </span>
          </span>
        }
      />

      <div className="panel flex flex-wrap gap-2 p-3">
        <button className="btn-secondary py-2 text-sm" onClick={resetLink}>
          Copy password reset link
        </button>
        <button className="btn-secondary py-2 text-sm" onClick={() => setDialog('revoke')}>
          Sign out everywhere
        </button>
        {!self && (
          <button className="btn-secondary py-2 text-sm" onClick={() => setDialog('admin')}>
            {u.isPlatformAdmin ? 'Remove admin access' : 'Make platform admin'}
          </button>
        )}
        {!self &&
          (u.blockedAt ? (
            <button className="btn-secondary py-2 text-sm" onClick={() => setDialog('unblock')}>
              Unblock sign-in
            </button>
          ) : (
            <button className="btn-danger py-2 text-sm" onClick={() => setDialog('block')}>
              Block sign-in
            </button>
          ))}
        {!self && (
          <button className="btn-danger py-2 text-sm" onClick={() => setDialog('delete')}>
            Delete person
          </button>
        )}
      </div>
      {link && (
        <p className="panel break-all p-3 text-sm">
          <span className="font-semibold">Reset link (send it on WhatsApp or email):</span> {link}
        </p>
      )}

      <div className="grid gap-4 xl:grid-cols-2">
        <Card title="Details">
          <form onSubmit={save} className="grid gap-3 sm:grid-cols-2">
            <label className="sm:col-span-2">
              <span className="label">Name</span>
              <input name="name" className="field mt-1" defaultValue={u.name} required />
            </label>
            <label>
              <span className="label">Email</span>
              <input name="email" type="email" className="field mt-1" defaultValue={u.email} required />
            </label>
            <label>
              <span className="label">Phone</span>
              <input name="phone" className="field mt-1" defaultValue={u.phone ?? ''} />
            </label>
            <div className="sm:col-span-2">
              <button className="btn-primary" disabled={saving}>
                {saving ? 'Saving…' : 'Save details'}
              </button>
            </div>
          </form>
        </Card>
        <Card title="Businesses">
          {u.memberships.length ? (
            <ul className="divide-y divide-line">
              {u.memberships.map((m) => {
                const s = STATE_LABEL[m.status === 'suspended' ? 'suspended' : m.state] ?? STATE_LABEL.none!;
                return (
                  <li key={m.tenantId}>
                    <Link href={`/admin/businesses/${m.tenantId}`} className="flex flex-wrap items-center justify-between gap-2 py-2.5 hover:text-brand-ink">
                      <span className="font-semibold">{m.name}</span>
                      <span className="flex items-center gap-1.5">
                        <Chip tone="info">{m.role}</Chip>
                        <Chip tone={s.tone}>{s.label}</Chip>
                        {m.isTest && <Chip tone="muted">Test</Chip>}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-sm text-slate">Not part of any business. They signed up but didn’t finish setup.</p>
          )}
        </Card>
        <Card title="Signed-in devices" hint="Sessions that can still refresh. Sign out everywhere ends all of them.">
          {u.sessions.length ? (
            <ul className="divide-y divide-line text-sm">
              {u.sessions.map((s) => (
                <li key={s.id} className="flex justify-between gap-3 py-2">
                  <span>
                    <span className="font-semibold">{device(s.userAgent)}</span> <span className="text-slate">{s.ip ?? ''}</span>
                  </span>
                  <span className="shrink-0 text-slate">{ago(s.createdAt)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-slate">Not signed in anywhere.</p>
          )}
        </Card>
        <Card title="History">
          {u.audit.length ? (
            <ol className="relative space-y-3 border-l border-line pl-4 text-sm">
              {u.audit.map((a, i) => (
                <li key={i} className="relative">
                  <span className="absolute -left-[21.5px] top-1.5 size-2.5 rounded-full border-2 border-card bg-brand" aria-hidden="true" />
                  <p className="font-semibold">
                    {ACTION_LABEL[a.action] ?? a.action}
                    {a.business ? `, ${a.business}` : ''}
                  </p>
                  <p className="text-slate">
                    {a.actor ?? 'System'}, {date(a.createdAt, true)}
                  </p>
                </li>
              ))}
            </ol>
          ) : (
            <p className="text-sm text-slate">Nothing recorded.</p>
          )}
        </Card>
      </div>

      <ConfirmDialog
        open={dialog === 'revoke'}
        title="Sign out everywhere?"
        body="Every device they’re signed in on is signed out within 15 minutes. Their password doesn’t change."
        confirmLabel="Sign out"
        onConfirm={() => run(() => api(`/admin/users/${id}/sessions/revoke`, { method: 'POST' }), 'Signed out everywhere')}
        onClose={() => setDialog(null)}
      />
      <ConfirmDialog
        open={dialog === 'admin'}
        title={u.isPlatformAdmin ? 'Remove admin access?' : 'Make them a platform admin?'}
        body={u.isPlatformAdmin ? 'They lose the admin console and support access.' : 'They can see every business and change anything, like you. Only do this for staff you trust.'}
        confirmLabel={u.isPlatformAdmin ? 'Remove access' : 'Make admin'}
        danger={!u.isPlatformAdmin}
        onConfirm={() => run(() => api(`/admin/users/${id}`, { method: 'PATCH', body: { isPlatformAdmin: !u.isPlatformAdmin } }), u.isPlatformAdmin ? 'Admin access removed' : 'Now a platform admin')}
        onClose={() => setDialog(null)}
      />
      <ConfirmDialog
        open={dialog === 'block'}
        title={`Block ${u.name} from signing in?`}
        body="They are signed out everywhere and can’t sign in until you unblock them. Their businesses keep working for other team members."
        confirmLabel="Block"
        danger
        field={{ label: 'Reason (kept in the audit log)', multiline: true }}
        onConfirm={(reason) => run(() => api(`/admin/users/${id}/block`, { body: { blocked: true, reason } }), 'Blocked')}
        onClose={() => setDialog(null)}
      />
      <ConfirmDialog
        open={dialog === 'unblock'}
        title={`Let ${u.name} sign in again?`}
        confirmLabel="Unblock"
        onConfirm={() => run(() => api(`/admin/users/${id}/block`, { body: { blocked: false } }), 'Unblocked')}
        onClose={() => setDialog(null)}
      />
      <ConfirmDialog
        open={dialog === 'delete'}
        title="Delete this person for good?"
        body="Their login is removed. Any business where they are the only member is deleted too, with all its data. This can’t be undone."
        confirmLabel="Delete forever"
        danger
        field={{ label: `Type ${u.email} to confirm` }}
        requireText={u.email}
        onConfirm={() =>
          run(async () => {
            await api(`/admin/users/${id}/delete`, { body: { alsoSoleBusinesses: true } });
            router.replace('/admin/users');
          }, 'Person deleted')
        }
        onClose={() => setDialog(null)}
      />
    </div>
  );
}
