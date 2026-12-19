'use client';

import { useEffect, useRef } from 'react';

export interface ChatMessage {
  id: string;
  direction: 'in' | 'out';
  author: 'customer' | 'ai' | 'staff' | 'system';
  type: string;
  text: string | null;
  status: 'received' | 'queued' | 'sent' | 'delivered' | 'read' | 'failed';
  error: string | null;
  createdAt: string;
}

const AUTHOR: Record<ChatMessage['author'], string> = { customer: '', ai: 'AI assistant', staff: 'Staff', system: 'System' };
const TICKS: Partial<Record<ChatMessage['status'], string>> = { queued: '🕓', sent: '✓', delivered: '✓✓', read: '✓✓' };

const time = (iso: string) => new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });

/** WhatsApp-style message list, kept scrolled to the newest message. */
export function ChatThread({ messages, typing = false, emptyText }: { messages: ChatMessage[]; typing?: boolean; emptyText?: string }) {
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end' });
  }, [messages.length, typing]);

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto bg-paper p-3" aria-live="polite">
      {!messages.length && <p className="m-auto max-w-xs text-center text-sm text-slate">{emptyText ?? 'No messages yet.'}</p>}
      {messages.map((m) => {
        const mine = m.direction === 'out';
        return (
          <div key={m.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
            <div
              className={`max-w-[85%] rounded-2xl px-3 py-2 text-sm shadow-sm ${
                mine ? (m.author === 'ai' ? 'rounded-br-sm bg-brand-soft text-ink' : 'rounded-br-sm bg-leaf-soft text-ink') : 'rounded-bl-sm bg-card text-ink'
              }`}
            >
              {mine && <p className="mb-0.5 text-[11px] font-semibold text-slate">{AUTHOR[m.author]}</p>}
              <p className="whitespace-pre-wrap break-words">{m.text ?? (m.type === 'image' ? '📷 Photo' : m.type === 'audio' ? '🎤 Voice note' : m.type === 'document' ? '📄 Document' : `[${m.type}]`)}</p>
              <p className="mt-0.5 text-right text-[11px] text-slate">
                {time(m.createdAt)}
                {mine && (m.status === 'failed' ? <span className="ml-1 text-chilli" title={m.error ?? undefined}>Not sent</span> : <span className={`ml-1 ${m.status === 'read' ? 'text-brand-ink' : ''}`}>{TICKS[m.status]}</span>)}
              </p>
            </div>
          </div>
        );
      })}
      {typing && (
        <div className="flex justify-end">
          <p className="rounded-2xl rounded-br-sm bg-brand-soft px-3 py-2 text-sm text-slate">AI is typing…</p>
        </div>
      )}
      <div ref={end} />
    </div>
  );
}
