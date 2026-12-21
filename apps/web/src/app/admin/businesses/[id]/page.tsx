'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { FormEvent, ReactNode, useState } from 'react';
import useSWR from 'swr';
import { AdminHeader, useToast } from '@/components/admin/AdminShell';
import { Card, Kpi } from '@/components/admin/charts';
import { ConfirmDialog, Modal } from '@/components/admin/Dialog';
import { SetupLink } from '@/components/admin/SetupLink';
import { ACTION_LABEL, ago, date, n, rupees, STATE_LABEL } from '@/components/admin/format';
import { Chip } from '@/components/Chip';
import { Select } from '@/components/Select';
import { PageSkeleton } from '@/components/ui';
import { api, ApiError, fetcher } from '@/lib/api';
import { clearClientCache } from '@/lib/fast';

interface Detail {
  id: string;
  name: string;
  slug: string;
  status: 'active' | 'suspended';
  isTest: boolean;
  createdAt: string;
  profile: { category: string | null; city: string | null; ownerWhatsapp: string | null; gstin: string | null; logoUrl: string | null; replyTone: string | null; replyLanguage: string | null; autoReplyPositive: boolean; onboardedAt: string | null };
  verification: { verifiedAt: string | null; verifiedBy: string | null; note: string | null; requestedAt: string | null; requestNote: string | null };
  subscription: null | {
    plan: string;
    planName: string;
    status: string;
    state: string;
    interval: string;
    quantity: number;
    trialEndsAt: string | null;
    currentPeriodStart: string | null;
    currentPeriodEnd: string | null;
    cancelAtPeriodEnd: boolean;
    gatewaySubscriptionId: string | null;
  };
  google: { email: string | null; status: string; error: string | null } | null;
  members: { id: string; name: string; email: string; phone: string | null; role: string; lastLoginAt: string | null; blocked: boolean; joinedAt: string }[];
  branches: { id: string; name: string; address: string | null; slug: string; googleLinked: boolean; googleReviewUrl: string | null; googleRating: number | null; googleReviewCount: number | null; syncedAt: string | null; syncError: string | null; reviews: number; requests: number }[];
  staff: { id: string; name: string; phone: string | null; active: boolean }[];
  stats: { requests: number; requests30d: number; wentToGoogle: number; reviews: number; avgRating: number | null; replied: number; openFeedback: number; feedback: number; messages30d: number; failed30d: number; ai30d: number; reports: number; paidTotalPaise: number };
  invoices: { id: string; number: string; description: string; totalPaise: number; issuedAt: string }[];
  failedMessages: { id: string; template: string; channel: string | null; to: string; error: string | null; createdAt: string }[];
  audit: { action: string; meta: Record<string, unknown> | null; createdAt: string; actor: string | null }[];
}

type Dialog = null | 'trial' | 'plan' | 'endPlan' | 'suspend' | 'activate' | 'delete' | 'member' | 'test' | 'verify' | 'unverify';

const PLANS = [
  { value: 'starter', label: 'Starter' },
  { value: 'growth', label: 'Growth' },
  { value: 'multi', label: 'Multi-branch (per branch)' },
];

export default function AdminBusiness() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const toast = useToast();
  const { data: b, mutate, error } = useSWR<Detail>(`/admin/businesses/${id}`, fetcher);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [entering, setEntering] = useState(false);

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

  async function enter() {
    setEntering(true);
    try {
      await api('/auth/switch-tenant', { body: { tenantId: id } });
      clearClientCache();
      window.location.assign('/dashboard');
    } catch (err) {
      toast(err instanceof ApiError ? err.message : 'Couldn’t open this business', 'bad');
      setEntering(false);
    }
  }

  if (error) return <p className="text-chilli">{error instanceof ApiError && error.status === 404 ? 'This business no longer exists.' : 'Couldn’t load this business.'}</p>;
  if (!b) return <PageSkeleton />;
  const s = b.subscription;
  const state = STATE_LABEL[b.status === 'suspended' ? 'suspended' : (s?.state ?? 'none')] ?? STATE_LABEL.none!;
  const paidOnline = !!s?.gatewaySubscriptionId && ['active', 'past_due', 'pending'].includes(s.status);

  return (
    <div className="space-y-5">
      <Link href="/admin/businesses" className="text-sm font-semibold text-slate hover:text-brand-ink">
        ‹ All businesses
      </Link>
      <AdminHeader
        title={b.name}
        sub={
          <span className="inline-flex flex-wrap items-center gap-2">
            <Chip tone={state.tone}>{state.label}</Chip>
            {b.isTest && <Chip tone="muted">Test business</Chip>}
            <span>Joined {date(b.createdAt)}</span>
            {!b.profile.onboardedAt && <span className="text-chilli">Setup not finished</span>}
            {b.verification.verifiedAt ? <Chip tone="good">Verified</Chip> : <Chip tone="warn">{b.verification.requestedAt ? 'Asked to be verified' : 'Not verified'}</Chip>}
          </span>
        }
      >
        <button className="btn-primary" onClick={enter} disabled={entering}>
          {entering ? 'Opening…' : 'Open as this business'}
        </button>
      </AdminHeader>

      <div className="panel flex flex-wrap gap-2 p-3">
        <button className="btn-secondary py-2 text-sm" onClick={() => setDialog('trial')}>
          Extend trial
        </button>
        <button className="btn-secondary py-2 text-sm" onClick={() => setDialog('plan')} disabled={paidOnline} title={paidOnline ? 'Pays online through Cashfree' : undefined}>
          Give free access
        </button>
        {s?.state === 'complimentary' && (
          <button className="btn-secondary py-2 text-sm" onClick={() => setDialog('endPlan')}>
            End free access
          </button>
        )}
        <button className="btn-secondary py-2 text-sm" onClick={() => setDialog('member')}>
          Add team member
        </button>
        <button className="btn-secondary py-2 text-sm" onClick={() => setDialog('test')}>
          {b.isTest ? 'Unmark test business' : 'Mark as test business'}
        </button>
        {b.status === 'active' ? (
          <button className="btn-danger py-2 text-sm" onClick={() => setDialog('suspend')}>
            Suspend
          </button>
        ) : (
          <button className="btn-secondary py-2 text-sm" onClick={() => setDialog('activate')}>
            Reactivate
          </button>
        )}
        <button className="btn-danger py-2 text-sm" onClick={() => setDialog('delete')}>
          Delete business
        </button>
      </div>

      <Card title="Verification">
        {b.verification.verifiedAt ? (
          <div className="flex flex-wrap items-start justify-between gap-3 text-sm">
            <p>
              Verified on {date(b.verification.verifiedAt)}{' '}
              {b.verification.verifiedBy === 'google' ? 'by connecting Google' : b.verification.verifiedBy === 'admin' ? 'by staff' : '(existed before checks began)'}
              {b.verification.note && <span className="block text-slate">{b.verification.note}</span>}
            </p>
            <button className="btn-secondary py-2 text-sm" onClick={() => setDialog('unverify')}>
              Withdraw verification
            </button>
          </div>
        ) : (
          <div className="flex flex-wrap items-start justify-between gap-3 text-sm">
            <div className="max-w-prose">
              <p>Not verified: it can’t send review requests and its review page is off.</p>
              {b.verification.requestedAt ? (
                <p className="mt-1 text-slate">
                  Asked on {date(b.verification.requestedAt)}: “{b.verification.requestNote}”. Check it (call {b.profile.ownerWhatsapp ?? 'the owner'}, look at the
                  GST or licence, or find it on Google Maps) before approving.
                </p>
              ) : (
                <p className="mt-1 text-slate">The owner hasn’t asked yet. Connecting Google verifies it automatically.</p>
              )}
            </div>
            <button className="btn-primary py-2 text-sm" onClick={() => setDialog('verify')}>
              Verify business
            </button>
          </div>
        )}
      </Card>

      <div className="stagger grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <Kpi label="Requests sent" value={b.stats.requests} note={`${n(b.stats.requests30d)} in 30 days, ${n(b.stats.wentToGoogle)} to Google`} />
        <Kpi label="Google reviews" value={b.stats.reviews} note={b.stats.avgRating != null ? `${b.stats.avgRating.toFixed(2)}★ average, ${b.stats.reviews ? Math.round((b.stats.replied / b.stats.reviews) * 100) : 0}% replied` : 'none yet'} />
        <Kpi label="Private feedback" value={b.stats.feedback} note={`${n(b.stats.openFeedback)} still open`} />
        <Kpi label="Paid so far" value={b.stats.paidTotalPaise} format={(v) => rupees(v, true)} note={`${n(b.stats.messages30d)} messages, ${n(b.stats.ai30d)} AI calls in 30d`} accent />
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.2fr_1fr]">
        <ProfileCard b={b} onSaved={() => mutate()} />
        <Card title="Plan and billing">
          {s ? (
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
              <Row k="Plan">
                {s.planName}
                {s.quantity > 1 ? ` × ${s.quantity}` : ''}, {s.interval}
              </Row>
              <Row k="Status">
                <Chip tone={state.tone}>{state.label}</Chip> <span className="text-slate">({s.status})</span>
              </Row>
              {s.trialEndsAt && <Row k="Trial ends">{date(s.trialEndsAt)}</Row>}
              {s.currentPeriodEnd && <Row k={s.state === 'complimentary' ? 'Free until' : 'Renews'}>{date(s.currentPeriodEnd)}</Row>}
              {s.cancelAtPeriodEnd && <Row k="Cancelling">at the end of this period</Row>}
              <Row k="Cashfree">{s.gatewaySubscriptionId ?? 'none'}</Row>
            </dl>
          ) : (
            <p className="text-sm text-slate">No plan yet.</p>
          )}
          <h3 className="mt-5 text-sm font-semibold text-slate">Invoices</h3>
          {b.invoices.length ? (
            <ul className="mt-1 divide-y divide-line text-sm">
              {b.invoices.map((i) => (
                <li key={i.id} className="flex justify-between gap-3 py-2">
                  <span className="min-w-0">
                    <span className="font-semibold">{i.number}</span> <span className="text-slate">{date(i.issuedAt)}</span>
                  </span>
                  <span className="shrink-0 font-semibold tabular-nums">{rupees(i.totalPaise)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-1 text-sm text-slate">None.</p>
          )}
        </Card>
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <Card title="Team" hint="People who can sign in to this business.">
          <ul className="divide-y divide-line">
            {b.members.map((m) => (
              <li key={m.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <Link href={`/admin/users/${m.id}`} className="min-w-0 hover:text-brand-ink">
                  <p className="truncate font-semibold">
                    {m.name} {m.blocked && <Chip tone="bad">Blocked</Chip>}
                  </p>
                  <p className="truncate text-sm text-slate">
                    {m.email}
                    {m.phone ? `, ${m.phone}` : ''}
                  </p>
                </Link>
                <span className="flex items-center gap-2 text-sm">
                  <Chip tone="info">{m.role}</Chip>
                  <span className="text-slate">signed in {ago(m.lastLoginAt)}</span>
                  <button
                    className="text-chilli underline-offset-4 hover:underline"
                    onClick={() => run(() => api(`/admin/businesses/${b.id}/members/${m.id}`, { method: 'DELETE' }), `${m.name} removed`)}
                  >
                    Remove
                  </button>
                </span>
              </li>
            ))}
          </ul>
        </Card>
        <Card title="Branches" hint={b.google ? `Google: ${b.google.email ?? 'connected'} (${b.google.status})` : 'Google not connected'}>
          <ul className="divide-y divide-line">
            {b.branches.map((br) => (
              <li key={br.id} className="py-2.5 text-sm">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <p className="font-semibold">{br.name}</p>
                  <a href={`/r/${br.slug}`} target="_blank" rel="noreferrer" className="text-brand-ink underline-offset-4 hover:underline">
                    Review page
                  </a>
                </div>
                <p className="text-slate">
                  {br.googleLinked ? `Linked to Google${br.googleRating != null ? `, ${br.googleRating.toFixed(1)}★ from ${n(br.googleReviewCount ?? 0)}` : ''}` : 'Not linked to Google'}
                  {`, ${n(br.requests)} requests, ${n(br.reviews)} reviews`}
                  {br.syncedAt && `, synced ${ago(br.syncedAt)}`}
                </p>
                {br.syncError && <p className="text-chilli">{br.syncError}</p>}
              </li>
            ))}
          </ul>
          {b.staff.length > 0 && (
            <>
              <h3 className="mt-4 text-sm font-semibold text-slate">Front-desk staff</h3>
              <p className="mt-1 text-sm">
                {b.staff.map((st) => `${st.name}${st.active ? '' : ' (paused)'}`).join(', ')}
              </p>
            </>
          )}
        </Card>
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <Card title="Failed messages" hint="Latest WhatsApp/SMS sends that didn’t go through.">
          {b.failedMessages.length ? (
            <ul className="divide-y divide-line text-sm">
              {b.failedMessages.map((f) => (
                <li key={f.id} className="py-2">
                  <p className="flex justify-between gap-3">
                    <span className="font-semibold">
                      {f.template} to {f.to}
                    </span>
                    <span className="shrink-0 text-slate">{ago(f.createdAt)}</span>
                  </p>
                  <p className="text-chilli">{f.error ?? 'Unknown error'}</p>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-slate">None.</p>
          )}
        </Card>
        <Card title="Admin history" hint="What platform staff changed here.">
          {b.audit.length ? (
            <ol className="relative space-y-3 border-l border-line pl-4 text-sm">
              {b.audit.map((a, i) => (
                <li key={i} className="relative">
                  <span className="absolute -left-[21.5px] top-1.5 size-2.5 rounded-full border-2 border-card bg-brand" aria-hidden="true" />
                  <p className="font-semibold">{ACTION_LABEL[a.action] ?? a.action}</p>
                  <p className="text-slate">
                    {a.actor ?? 'System'}, {date(a.createdAt, true)}
                    {a.meta && typeof a.meta.reason === 'string' && a.meta.reason ? `: “${a.meta.reason}”` : ''}
                  </p>
                </li>
              ))}
            </ol>
          ) : (
            <p className="text-sm text-slate">Nothing yet.</p>
          )}
        </Card>
      </div>

      <ConfirmDialog
        open={dialog === 'trial'}
        title="Extend the free trial"
        body="Adds days from today, or from the current trial end if that is later."
        confirmLabel="Extend trial"
        field={{ label: 'Days to add (1–90)', placeholder: '14' }}
        onConfirm={(t) => run(() => api(`/admin/tenants/${b.id}/extend-trial`, { body: { days: Number(t) || 14 } }), 'Trial extended')}
        onClose={() => setDialog(null)}
      />
      <PlanDialog open={dialog === 'plan'} branches={b.branches.length} onClose={() => setDialog(null)} onGive={(body) => run(() => api(`/admin/businesses/${b.id}/plan`, { body }), 'Free access given')} />
      <ConfirmDialog
        open={dialog === 'endPlan'}
        title="End free access now?"
        body="Paid features stop straight away. Their review page keeps working."
        confirmLabel="End plan"
        danger
        onConfirm={() => run(() => api(`/admin/businesses/${b.id}/plan/end`, { method: 'POST' }), 'Free access ended')}
        onClose={() => setDialog(null)}
      />
      <ConfirmDialog
        open={dialog === 'suspend'}
        title={`Suspend ${b.name}?`}
        body="Nobody on their team can use the dashboard until you reactivate it. Nothing is deleted."
        confirmLabel="Suspend"
        danger
        field={{ label: 'Reason (kept in the audit log)', multiline: true }}
        onConfirm={(reason) => run(() => api(`/admin/tenants/${b.id}/status`, { body: { status: 'suspended', reason } }), 'Business suspended')}
        onClose={() => setDialog(null)}
      />
      <ConfirmDialog
        open={dialog === 'activate'}
        title={`Reactivate ${b.name}?`}
        confirmLabel="Reactivate"
        onConfirm={() => run(() => api(`/admin/tenants/${b.id}/status`, { body: { status: 'active' } }), 'Business reactivated')}
        onClose={() => setDialog(null)}
      />
      <ConfirmDialog
        open={dialog === 'verify'}
        title="Verify this business?"
        body="Only if you’ve checked that this account really runs the business. It can then send review requests in its name, and its review page goes live."
        confirmLabel="Verify"
        field={{ label: 'How you checked (saved in the audit log)', placeholder: 'Called the owner on 98765 43210, matched GST 05ABCDE1234F1Z5', multiline: true }}
        onConfirm={(note) => run(() => api(`/admin/businesses/${b.id}/verify`, { body: { verified: true, note } }), 'Business verified')}
        onClose={() => setDialog(null)}
      />
      <ConfirmDialog
        open={dialog === 'unverify'}
        title="Withdraw verification?"
        body="Review requests stop and its review page goes offline until it’s verified again."
        confirmLabel="Withdraw"
        danger
        field={{ label: 'Reason (saved in the audit log)', multiline: true }}
        onConfirm={(note) => run(() => api(`/admin/businesses/${b.id}/verify`, { body: { verified: false, note } }), 'Verification withdrawn')}
        onClose={() => setDialog(null)}
      />
      <ConfirmDialog
        open={dialog === 'test'}
        title={b.isTest ? 'Count this business in metrics again?' : 'Mark as a test business?'}
        body={b.isTest ? 'Its revenue and usage will show in the admin numbers again.' : 'Test businesses are left out of revenue, usage and growth numbers.'}
        confirmLabel={b.isTest ? 'Unmark' : 'Mark as test'}
        onConfirm={() => run(() => api(`/admin/businesses/${b.id}/test`, { body: { isTest: !b.isTest } }), b.isTest ? 'Counted in metrics again' : 'Marked as test business')}
        onClose={() => setDialog(null)}
      />
      <ConfirmDialog
        open={dialog === 'delete'}
        title="Delete this business for good?"
        body={
          <>
            Every branch, request, review, report and invoice of <strong>{b.name}</strong> is deleted. Their team keeps their logins. This can’t be undone.
          </>
        }
        confirmLabel="Delete forever"
        danger
        field={{ label: `Type ${b.name} to confirm` }}
        requireText={b.name}
        onConfirm={(confirm) =>
          run(async () => {
            await api(`/admin/businesses/${b.id}/delete`, { body: { confirm } });
            router.replace('/admin/businesses');
          }, 'Business deleted')
        }
        onClose={() => setDialog(null)}
      />
      <MemberDialog
        open={dialog === 'member'}
        whatsapp={b.profile.ownerWhatsapp}
        onClose={() => setDialog(null)}
        onAdd={async (body) => {
          try {
            const r = await api<{ created: boolean; setupLink: string | null }>(`/admin/businesses/${b.id}/members`, { body });
            toast(r.created ? 'Account made and added' : 'Team member added');
            await mutate();
            return r.setupLink;
          } catch (err) {
            toast(err instanceof ApiError ? err.message : 'That didn’t work', 'bad');
            return null;
          }
        }}
      />
    </div>
  );
}

function Row({ k, children }: { k: string; children: ReactNode }) {
  return (
    <>
      <dt className="text-slate">{k}</dt>
      <dd>{children}</dd>
    </>
  );
}

function ProfileCard({ b, onSaved }: { b: Detail; onSaved: () => void }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const body: Record<string, unknown> = {};
    for (const k of ['name', 'category', 'city', 'ownerWhatsapp']) {
      const v = String(f.get(k) ?? '').trim();
      if (v) body[k] = k === 'ownerWhatsapp' ? v.replace(/[\s-]/g, '') : v;
    }
    const gst = String(f.get('gstin') ?? '').trim();
    body.gstin = gst || null;
    setBusy(true);
    try {
      await api(`/admin/businesses/${b.id}`, { method: 'PATCH', body });
      toast('Business details saved');
      onSaved();
    } catch (err) {
      toast(err instanceof ApiError ? err.message : 'Couldn’t save', 'bad');
    } finally {
      setBusy(false);
    }
  }
  return (
    <Card title="Business details" hint={`Reply tone ${b.profile.replyTone ?? '–'}, language ${b.profile.replyLanguage ?? '–'}${b.profile.autoReplyPositive ? ', auto-replies on' : ''}.`}>
      <form onSubmit={save} className="grid gap-3 sm:grid-cols-2">
        <label className="sm:col-span-2">
          <span className="label">Name</span>
          <input name="name" className="field mt-1" defaultValue={b.name} />
        </label>
        <label>
          <span className="label">Type</span>
          <input name="category" className="field mt-1" defaultValue={b.profile.category ?? ''} />
        </label>
        <label>
          <span className="label">City</span>
          <input name="city" className="field mt-1" defaultValue={b.profile.city ?? ''} />
        </label>
        <label>
          <span className="label">Owner WhatsApp</span>
          <input name="ownerWhatsapp" className="field mt-1" defaultValue={b.profile.ownerWhatsapp ?? ''} />
        </label>
        <label>
          <span className="label">GSTIN</span>
          <input name="gstin" className="field mt-1 uppercase" defaultValue={b.profile.gstin ?? ''} />
        </label>
        <div className="sm:col-span-2">
          <button className="btn-primary" disabled={busy}>
            {busy ? 'Saving…' : 'Save details'}
          </button>
        </div>
      </form>
    </Card>
  );
}

function PlanDialog({ open, branches, onClose, onGive }: { open: boolean; branches: number; onClose: () => void; onGive: (b: Record<string, unknown>) => Promise<void> }) {
  const [plan, setPlan] = useState('growth');
  const [length, setLength] = useState('1');
  const [qty, setQty] = useState(String(Math.max(1, branches)));
  const [busy, setBusy] = useState(false);
  const forever = length === 'forever';
  return (
    <Modal open={open} title="Give free access" onClose={onClose}>
      <form
        className="space-y-3"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          await onGive({
            plan,
            interval: 'monthly',
            quantity: plan === 'multi' ? Number(qty) || 1 : 1,
            // "No end date" is ten years: long enough to never matter, still a real date in the database.
            days: forever ? 3650 : Math.round(Number(length) * 30),
            note: forever ? 'Free access with no end date' : `Free access for ${length} month(s)`,
          });
          setBusy(false);
        }}
      >
        <p className="text-slate">Full access to the plan with no payment. You can end it any time from this page.</p>
        <label className="block">
          <span className="label">Plan</span>
          <Select className="mt-1" options={PLANS} value={plan} onChange={setPlan} aria-label="Plan" />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label>
            <span className="label">For how long</span>
            <Select
              className="mt-1"
              aria-label="For how long"
              value={length}
              onChange={setLength}
              options={[
                { value: '1', label: '1 month' },
                { value: '3', label: '3 months' },
                { value: '6', label: '6 months' },
                { value: '12', label: '1 year' },
                { value: 'forever', label: 'No end date' },
              ]}
            />
          </label>
          {plan === 'multi' && (
            <label>
              <span className="label">Branches</span>
              <input className="field mt-1" inputMode="numeric" value={qty} onChange={(e) => setQty(e.target.value)} />
            </label>
          )}
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" className="btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button className="btn-primary" disabled={busy}>
            {busy ? 'Working…' : 'Give access'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

function MemberDialog({
  open,
  whatsapp,
  onClose,
  onAdd,
}: {
  open: boolean;
  whatsapp: string | null;
  onClose: () => void;
  onAdd: (b: Record<string, unknown>) => Promise<string | null>;
}) {
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [role, setRole] = useState('manager');
  const [busy, setBusy] = useState(false);
  const [link, setLink] = useState<string | null>(null);
  const close = () => {
    setLink(null);
    setEmail('');
    setName('');
    onClose();
  };
  return (
    <Modal open={open} title={link ? 'Account made' : 'Add a person'} onClose={close}>
      {link ? (
        <div className="space-y-4">
          <SetupLink link={link} name={name} whatsapp={role === 'owner' ? whatsapp : null} />
          <div className="flex justify-end">
            <button type="button" className="btn-primary" onClick={close}>
              Done
            </button>
          </div>
        </div>
      ) : (
        <form
          className="space-y-3"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            const setup = await onAdd({ email, role, ...(name.trim() ? { name: name.trim() } : {}) });
            setBusy(false);
            if (setup) setLink(setup);
            else close();
          }}
        >
          <p className="text-slate">If they don’t have an account yet, add their name and one is made for them, with a link to set their password. If they’re already a member, their role changes.</p>
          <label className="block">
            <span className="label">Email (their Gmail)</span>
            <input className="field mt-1" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
          <label className="block">
            <span className="label">Name (for a new account)</span>
            <input className="field mt-1" value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <label className="block">
            <span className="label">Role</span>
            <Select
              className="mt-1"
              aria-label="Role"
              value={role}
              onChange={setRole}
              options={[
                { value: 'owner', label: 'Owner', hint: 'Everything, including billing' },
                { value: 'admin', label: 'Admin', hint: 'Everything except billing' },
                { value: 'manager', label: 'Manager', hint: 'Day-to-day: requests, reviews, feedback' },
              ]}
            />
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" className="btn-secondary" onClick={close}>
              Cancel
            </button>
            <button className="btn-primary" disabled={busy}>
              {busy ? 'Adding…' : 'Add person'}
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}
