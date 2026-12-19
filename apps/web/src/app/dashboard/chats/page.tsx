'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { FormEvent, Suspense, useState } from 'react';
import useSWR from 'swr';
import { AddonUpsell, SALES_AGENT_PITCH } from '@/components/AddonUpsell';
import { ChatMessage, ChatThread } from '@/components/ChatThread';
import { Chip } from '@/components/Chip';
import { FormError } from '@/components/Field';
import { PageLoader, Segmented } from '@/components/ui';
import { api, ApiError, fetcher } from '@/lib/api';
import { formatPhone, timeAgo } from '@/lib/labels';

interface Conversation {
  id: string;
  customerPhone: string;
  customerName: string | null;
  mode: 'ai' | 'human';
  handoverReason: string | null;
  unread: number;
  lastMessageAt: string;
  lastMessagePreview: string | null;
  canReply: boolean;
}

export default function ChatsPage() {
  return (
    <Suspense fallback={<PageLoader />}>
      <Chats />
    </Suspense>
  );
}

function Chats() {
  const router = useRouter();
  const params = useSearchParams();
  const selected = params.get('id');
  const [filter, setFilter] = useState<'' | 'human'>('');
  const { data, error, mutate } = useSWR<Conversation[]>(`/sales-agent/chats${filter ? `?mode=${filter}` : ''}`, fetcher, { refreshInterval: 5000 });

  if (error instanceof ApiError && error.status === 402) {
    return (
      <div className="max-w-4xl">
        <h1 className="text-3xl">Chats</h1>
        <div className="mt-6">
          <AddonUpsell {...SALES_AGENT_PITCH} />
        </div>
      </div>
    );
  }
  if (!data) return <PageLoader />;
  const open = (id: string | null) => router.replace(id ? `/dashboard/chats?id=${id}` : '/dashboard/chats', { scroll: false });

  return (
    <div className="max-w-6xl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl">Chats</h1>
        <Segmented
          label="Show"
          value={filter}
          onChange={setFilter}
          options={[
            ['', 'All'],
            ['human', 'Needs you'],
          ]}
        />
      </div>
      <div className="mt-6 grid gap-4 md:grid-cols-[320px_minmax(0,1fr)]">
        <ul className={`panel divide-y divide-line self-start overflow-hidden ${selected ? 'hidden md:block' : ''}`}>
          {!data.length && (
            <li className="p-4 text-sm text-slate">
              No chats yet. When customers message your WhatsApp number, they appear here.{' '}
              <Link href="/dashboard/agent" className="underline underline-offset-4">
                Set up the assistant
              </Link>
            </li>
          )}
          {data.map((c) => (
            <li key={c.id}>
              <button onClick={() => open(c.id)} aria-current={selected === c.id} className={`block w-full p-3 text-left transition-colors hover:bg-paper ${selected === c.id ? 'bg-brand-soft' : ''}`}>
                <div className="flex items-center justify-between gap-2">
                  <p className="truncate font-semibold">{c.customerName ?? formatPhone(c.customerPhone)}</p>
                  <span className="shrink-0 text-xs text-slate">{timeAgo(c.lastMessageAt)}</span>
                </div>
                <div className="mt-0.5 flex items-center justify-between gap-2">
                  <p className="truncate text-sm text-slate">{c.lastMessagePreview}</p>
                  <span className="flex shrink-0 gap-1">
                    {c.mode === 'human' && <Chip tone="warn">Needs you</Chip>}
                    {c.unread > 0 && <span className="rounded-full bg-brand px-1.5 text-xs font-bold text-on-brand">{c.unread}</span>}
                  </span>
                </div>
              </button>
            </li>
          ))}
        </ul>
        {selected ? (
          <Thread id={selected} onBack={() => open(null)} onChanged={() => mutate()} />
        ) : (
          <div className="panel hidden place-items-center p-8 text-center text-slate md:grid">Choose a chat to read it.</div>
        )}
      </div>
    </div>
  );
}

function Thread({ id, onBack, onChanged }: { id: string; onBack: () => void; onChanged: () => void }) {
  const { data, mutate } = useSWR<{ conversation: Conversation; messages: ChatMessage[] }>(`/sales-agent/chats/${id}`, fetcher, { refreshInterval: 4000 });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (!data) return <PageLoader />;
  const c = data.conversation;

  async function send(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const text = String(new FormData(form).get('text') ?? '').trim();
    if (!text) return;
    setError(null);
    setBusy(true);
    try {
      await api(`/sales-agent/chats/${id}/reply`, { body: { text } });
      form.reset();
      await mutate();
      onChanged();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not send.');
    } finally {
      setBusy(false);
    }
  }

  async function setMode(mode: 'ai' | 'human') {
    await api(`/sales-agent/chats/${id}/mode`, { body: { mode } });
    await mutate();
    onChanged();
  }

  return (
    <section className="panel flex h-[70vh] min-h-[420px] flex-col overflow-hidden" aria-label={`Chat with ${c.customerName ?? c.customerPhone}`}>
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-line p-3">
        <div className="flex min-w-0 items-center gap-2">
          <button className="btn-ghost -ml-1 px-2 md:hidden" onClick={onBack} aria-label="Back to chats">
            ‹
          </button>
          <div className="min-w-0">
            <p className="truncate font-semibold">{c.customerName ?? formatPhone(c.customerPhone)}</p>
            <p className="truncate text-xs text-slate">
              {formatPhone(c.customerPhone)}
              {c.mode === 'human' && c.handoverReason ? ` · ${c.handoverReason}` : ''}
            </p>
          </div>
        </div>
        {c.mode === 'ai' ? (
          <button className="btn-secondary py-1.5 text-sm" onClick={() => setMode('human')}>
            Take over
          </button>
        ) : (
          <button className="btn-secondary py-1.5 text-sm" onClick={() => setMode('ai')}>
            Hand back to AI
          </button>
        )}
      </header>
      <ChatThread messages={data.messages} />
      {c.canReply ? (
        <form className="flex gap-2 border-t border-line p-2" onSubmit={send}>
          <label htmlFor="reply-text" className="sr-only">
            Reply
          </label>
          <input id="reply-text" name="text" className="field flex-1" placeholder={c.mode === 'ai' ? 'Reply yourself (the AI will stop in this chat)' : 'Type a reply'} autoComplete="off" maxLength={4000} />
          <button className="btn-primary" disabled={busy}>
            Send
          </button>
        </form>
      ) : (
        <p className="border-t border-line p-3 text-sm text-slate">
          It’s been more than 24 hours since this customer’s last message, so WhatsApp doesn’t allow a normal reply. When they message again, you can answer here. Or call them on {formatPhone(c.customerPhone)}.
        </p>
      )}
      {error && (
        <div className="px-2 pb-2">
          <FormError message={error} />
        </div>
      )}
    </section>
  );
}
