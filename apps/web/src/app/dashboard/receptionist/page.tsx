'use client';

import Link from 'next/link';
import { FormEvent, useState } from 'react';
import useSWR from 'swr';
import { AddonUpsell } from '@/components/AddonUpsell';
import { Chip } from '@/components/Chip';
import { Field, FormError } from '@/components/Field';
import { Select } from '@/components/Select';
import { PageLoader } from '@/components/ui';
import { api, ApiError, fetcher } from '@/lib/api';
import { formatPhone, timeAgo } from '@/lib/labels';
import { useSession } from '@/lib/session';

interface Settings {
  enabled: boolean;
  exophone: string | null;
  numberRequestedAt: string | null;
  greeting: string | null;
  voice: string;
  followUp: boolean;
  transfer: boolean;
}
type Outcome = 'answered' | 'booking' | 'message' | 'transferred' | 'limit' | 'failed';
interface Call {
  id: string;
  fromPhone: string | null;
  startedAt: string;
  durationSec: number | null;
  transcript: { role: 'caller' | 'assistant'; text: string }[];
  summary: string | null;
  outcome: Outcome;
  message: string | null;
  callerName: string | null;
  followUpSentAt: string | null;
}
interface Overview {
  hasAddon: boolean;
  settings: Settings | null;
  calls: Call[];
  minutes: { used: number; included: number } | null;
  voices?: string[];
}

const OUTCOME: Record<Outcome, { label: string; tone: 'good' | 'info' | 'warn' | 'muted' | 'bad' }> = {
  answered: { label: 'Answered', tone: 'muted' },
  booking: { label: 'Booking', tone: 'good' },
  message: { label: 'Message for you', tone: 'warn' },
  transferred: { label: 'Sent to you', tone: 'info' },
  limit: { label: 'Minutes used up', tone: 'bad' },
  failed: { label: 'Didn’t connect', tone: 'bad' },
};
const VOICE_LABELS: Record<string, string> = { marin: 'Marin (female)', cedar: 'Cedar (male)', coral: 'Coral (female)', sage: 'Sage (female)', shimmer: 'Shimmer (female)', verse: 'Verse (male)', ash: 'Ash (male)', ballad: 'Ballad (male)', alloy: 'Alloy (neutral)', echo: 'Echo (male)' };
const duration = (s: number | null) => (s == null ? '' : s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${s % 60}s`);
const errMsg = (err: unknown, fallback: string) => (err instanceof ApiError ? err.message : fallback);

export default function ReceptionistPage() {
  const { data, mutate } = useSWR<Overview>('/voice', fetcher, { refreshInterval: 20_000 });
  if (!data) return <PageLoader />;
  if (!data.hasAddon) {
    return (
      <div className="max-w-4xl">
        <h1 className="text-3xl">Receptionist</h1>
        <div className="mt-6">
          <AddonUpsell
            name="AI voice receptionist"
            pitch="Never miss a call again. When you’re busy or closed, an AI receptionist answers in Hindi or English, books appointments, takes messages, and sends the caller a WhatsApp follow-up."
            points={['Your own business number', `${300} call minutes a month included`, 'Books appointments and takes messages', 'Call log with summaries']}
          />
        </div>
      </div>
    );
  }
  const s = data.settings!;
  const m = data.minutes!;
  return (
    <div className="max-w-4xl space-y-10">
      <div>
        <h1 className="text-3xl">Receptionist</h1>
        <p className="mt-1 text-slate">
          Answers from your{' '}
          <Link href="/dashboard/agent" className="underline underline-offset-4">
            business details and catalogue
          </Link>
          , the same ones your WhatsApp assistant uses.
        </p>
      </div>
      <NumberPanel settings={s} onChange={() => mutate()} />
      {s.exophone && <SettingsForm settings={s} voices={data.voices ?? ['marin']} onSaved={() => mutate()} />}
      <section aria-labelledby="calls-h">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <h2 id="calls-h" className="text-xl">
            Calls
          </h2>
          <p className={`text-sm ${m.used >= m.included ? 'text-chilli' : 'text-slate'}`}>
            {m.used} of {m.included} minutes used this month
          </p>
        </div>
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-paper" role="progressbar" aria-valuemin={0} aria-valuemax={m.included} aria-valuenow={m.used} aria-label="Minutes used">
          <div className={`h-full ${m.used >= m.included ? 'bg-chilli' : 'bg-brand'}`} style={{ width: `${Math.min(100, (m.used / m.included) * 100)}%` }} />
        </div>
        {m.used >= m.included && <p className="mt-2 text-sm text-chilli">This month’s minutes are used up. New calls ring through to you until the 1st.</p>}
        <CallList calls={data.calls} />
      </section>
    </div>
  );
}

function NumberPanel({ settings: s, onChange }: { settings: Settings; onChange: () => void }) {
  const { me } = useSession();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function run(fn: () => Promise<unknown>) {
    setError(null);
    setBusy(true);
    try {
      await fn();
      onChange();
    } catch (err) {
      setError(errMsg(err, 'That didn’t work.'));
    } finally {
      setBusy(false);
    }
  }

  async function assign(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const v = String(new FormData(e.currentTarget).get('exophone') ?? '').trim();
    await run(() => api(`/voice/admin/${me.activeTenantId}/number`, { method: 'PUT', body: { exophone: v || null } }));
  }

  return (
    <section className="panel p-4 sm:p-5" aria-labelledby="num-h">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="num-h" className="flex items-center gap-2 text-xl">
          Status {s.enabled ? <Chip tone="good">Answering</Chip> : <Chip tone="muted">Off</Chip>}
        </h2>
        {s.exophone && (
          <button className={s.enabled ? 'btn-secondary' : 'btn-primary'} disabled={busy} onClick={() => run(() => api('/voice/settings', { method: 'PUT', body: { enabled: !s.enabled } }))}>
            {s.enabled ? 'Turn off' : 'Turn on'}
          </button>
        )}
      </div>
      {s.exophone ? (
        <>
          <p className="mt-2">
            Your receptionist number: <span className="font-semibold tabular-nums">{formatPhone(s.exophone)}</span>
          </p>
          <div className="mt-3 rounded-[var(--radius-field)] bg-paper p-3 text-sm">
            <p className="font-semibold">Forward your calls to it</p>
            <p className="mt-1 text-slate">On the phone that has your business number, dial these once. Calls you don’t pick up then go to the receptionist:</p>
            <ul className="mt-2 space-y-1 tabular-nums">
              <li>
                When you don’t answer: <code className="font-semibold">**61*+{s.exophone}#</code>
              </li>
              <li>
                When you’re busy: <code className="font-semibold">**67*+{s.exophone}#</code>
              </li>
              <li>
                When your phone is off: <code className="font-semibold">**62*+{s.exophone}#</code>
              </li>
            </ul>
            <p className="mt-2 text-slate">These are the standard codes; Jio and a few operators use their own, so if one doesn’t work, write to us and we’ll help. To stop forwarding, dial ##002#. Some plans charge for forwarded calls.</p>
          </div>
        </>
      ) : s.numberRequestedAt ? (
        <p className="mt-2 text-slate">We’re setting up your receptionist number (requested {timeAgo(s.numberRequestedAt)}). It usually takes a working day; we’ll WhatsApp you when it’s ready.</p>
      ) : (
        <div className="mt-2">
          <p className="text-slate">You get a dedicated number. Forward your missed and busy calls to it, and the receptionist answers them.</p>
          <button className="btn-primary mt-3" disabled={busy} onClick={() => run(() => api('/voice/request-number', { method: 'POST' }))}>
            Get my receptionist number
          </button>
        </div>
      )}
      <div className="mt-3">
        <FormError message={error} />
      </div>
      {me.user.isPlatformAdmin && (
        <form className="mt-4 flex flex-wrap items-end gap-2 border-t border-line pt-4" onSubmit={assign}>
          <div className="min-w-56 flex-1">
            <Field label="ExoPhone (platform staff only)" name="exophone" defaultValue={s.exophone ? `0${s.exophone.slice(2)}` : ''} placeholder="080 4718 0000" hint="The Exotel number whose call flow runs the Voicebot. Empty to remove." />
          </div>
          <button className="btn-secondary" disabled={busy}>
            Save number
          </button>
        </form>
      )}
    </section>
  );
}

function SettingsForm({ settings: s, voices, onSaved }: { settings: Settings; voices: string[]; onSaved: () => void }) {
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setError(null);
    setSaved(false);
    try {
      await api('/voice/settings', {
        method: 'PUT',
        body: { greeting: f.get('greeting') || null, voice: f.get('voice'), followUp: f.get('followUp') === 'on', transfer: f.get('transfer') === 'on' },
      });
      setSaved(true);
      onSaved();
    } catch (err) {
      setError(errMsg(err, 'Could not save.'));
    }
  }
  return (
    <section aria-labelledby="set-h">
      <h2 id="set-h" className="text-xl">
        How it answers
      </h2>
      <form className="panel mt-3 space-y-4 p-4" onSubmit={save}>
        <Field label="Greeting" name="greeting" defaultValue={s.greeting ?? ''} maxLength={300} placeholder="Namaste! Glow Salon mein aapka swagat hai. Main aapki kya madad kar sakti hoon?" hint="Leave empty for a greeting with your business name." />
        <div className="max-w-xs">
          <label htmlFor="voice" className="label">
            Voice
          </label>
          <Select id="voice" name="voice" defaultValue={s.voice} options={voices.map((v) => ({ value: v, label: VOICE_LABELS[v] ?? v }))} />
        </div>
        <label className="flex items-start gap-3">
          <input type="checkbox" name="followUp" defaultChecked={s.followUp} className="mt-1 size-4 accent-ink" />
          <span>
            <span className="font-semibold">WhatsApp the caller after the call</span>
            <span className="block text-sm text-slate">A short note confirming what was agreed, e.g. their booking request.</span>
          </span>
        </label>
        <label className="flex items-start gap-3">
          <input type="checkbox" name="transfer" defaultChecked={s.transfer} className="mt-1 size-4 accent-ink" />
          <span>
            <span className="font-semibold">Put callers through to you when they ask for a person</span>
            <span className="block text-sm text-slate">The call rings your phone. If you don’t pick up, they can call back.</span>
          </span>
        </label>
        <FormError message={error} />
        <div className="flex items-center gap-3">
          <button className="btn-primary">Save</button>
          {saved && (
            <span role="status" className="text-sm text-leaf">
              Saved
            </span>
          )}
        </div>
      </form>
    </section>
  );
}

function CallList({ calls }: { calls: Call[] }) {
  const [open, setOpen] = useState<string | null>(null);
  if (!calls.length) return <p className="mt-4 text-slate">No calls yet. Calls the receptionist answers appear here with a summary.</p>;
  return (
    <ul className="panel mt-4 divide-y divide-line">
      {calls.map((c) => (
        <li key={c.id} className="p-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <p className="font-semibold">
                {c.callerName ? `${c.callerName} · ` : ''}
                {c.fromPhone ? formatPhone(c.fromPhone) : 'Number hidden'}
              </p>
              <p className="text-sm text-slate">
                {timeAgo(c.startedAt)}
                {c.durationSec ? ` · ${duration(c.durationSec)}` : ''}
                {c.followUpSentAt ? ' · WhatsApp sent' : ''}
              </p>
            </div>
            <Chip tone={OUTCOME[c.outcome].tone}>{OUTCOME[c.outcome].label}</Chip>
          </div>
          {(c.message || c.summary) && <p className="mt-2 text-sm">{c.message ?? c.summary}</p>}
          {c.transcript.length > 0 && (
            <button className="btn-ghost -ml-2 mt-1 text-sm" onClick={() => setOpen(open === c.id ? null : c.id)} aria-expanded={open === c.id}>
              {open === c.id ? 'Hide conversation' : 'Show conversation'}
            </button>
          )}
          {open === c.id && (
            <ol className="mt-2 space-y-1 text-sm">
              {c.transcript.map((t, i) => (
                <li key={i}>
                  <span className="font-semibold">{t.role === 'caller' ? 'Caller' : 'Receptionist'}:</span> {t.text}
                </li>
              ))}
            </ol>
          )}
        </li>
      ))}
    </ul>
  );
}
