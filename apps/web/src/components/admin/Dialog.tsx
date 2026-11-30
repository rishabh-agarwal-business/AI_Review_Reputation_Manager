'use client';

import { FormEvent, ReactNode, useEffect, useRef, useState } from 'react';

/**
 * Confirmation dialog for admin actions. Optional text field (a reason, or the name to type for deletes).
 * The confirm button stays disabled until `requireText` matches, for actions that can't be undone.
 */
export function ConfirmDialog({
  open,
  title,
  body,
  confirmLabel,
  danger = false,
  field,
  requireText,
  onConfirm,
  onClose,
}: {
  open: boolean;
  title: string;
  body?: ReactNode;
  confirmLabel: string;
  danger?: boolean;
  field?: { label: string; placeholder?: string; multiline?: boolean };
  requireText?: string;
  onConfirm: (text: string) => Promise<void> | void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      setText('');
      d.showModal();
    } else if (!open && d.open) d.close();
  }, [open]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await onConfirm(text);
    } finally {
      setBusy(false);
    }
  }
  const blocked = requireText !== undefined && text.trim() !== requireText.trim();

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      className="m-auto w-[min(100%-2rem,28rem)] rounded-[var(--radius-panel)] border border-line bg-card p-0 text-ink shadow-[var(--shadow-lift)] backdrop:bg-[#0d0f1c]/50 backdrop:backdrop-blur-sm"
    >
      <form onSubmit={submit} className="p-5">
        <h2 className="text-xl">{title}</h2>
        {body && <div className="mt-2 text-slate">{body}</div>}
        {field && (
          <label className="mt-4 block">
            <span className="label">{field.label}</span>
            {field.multiline ? (
              <textarea className="field mt-1 min-h-20" placeholder={field.placeholder} value={text} onChange={(e) => setText(e.target.value)} />
            ) : (
              <input className="field mt-1" placeholder={field.placeholder} value={text} onChange={(e) => setText(e.target.value)} autoFocus />
            )}
          </label>
        )}
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <button type="button" className="btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className={danger ? 'btn bg-chilli text-white hover:opacity-90' : 'btn-primary'} disabled={busy || blocked}>
            {busy ? 'Working…' : confirmLabel}
          </button>
        </div>
      </form>
    </dialog>
  );
}

/** A modal with any form inside: used for actions with several inputs (give a plan, add a member). */
export function Modal({ open, title, children, onClose }: { open: boolean; title: string; children: ReactNode; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    else if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      className="m-auto w-[min(100%-2rem,30rem)] rounded-[var(--radius-panel)] border border-line bg-card p-0 text-ink shadow-[var(--shadow-lift)] backdrop:bg-[#0d0f1c]/50 backdrop:backdrop-blur-sm"
    >
      <div className="p-5">
        <h2 className="text-xl">{title}</h2>
        <div className="mt-3">{open && children}</div>
      </div>
    </dialog>
  );
}
