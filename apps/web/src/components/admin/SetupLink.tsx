'use client';

import { useState } from 'react';

/**
 * A "set your password" link for an account an admin made, with one-tap copy and WhatsApp share.
 * The link is shown once; making a new one later is under the person's page (password reset link).
 */
export function SetupLink({ link, name, whatsapp }: { link: string; name: string; whatsapp?: string | null }) {
  const [copied, setCopied] = useState(false);
  const message = `Namaste ${name} ji, aapka Rating Badhao account taiyaar hai. Is link par apna password banaiye (7 din tak chalega): ${link}`;
  const digits = whatsapp?.replace(/\D/g, '');
  const wa = `https://wa.me/${digits ?? ''}?text=${encodeURIComponent(message)}`;

  return (
    <div className="rounded-[var(--radius-field)] border border-line bg-paper p-3">
      <p className="text-sm font-semibold">Send {name} this link to set their password</p>
      <p className="mt-1 text-sm text-slate">It works for 7 days and only once. They can also always use “Continue with Google” with this email.</p>
      <input className="field mt-2 font-mono text-xs" readOnly value={link} aria-label="Password setup link" onFocus={(e) => e.currentTarget.select()} />
      <div className="mt-2 flex flex-wrap gap-2">
        <button
          type="button"
          className="btn-secondary py-2 text-sm"
          onClick={async () => {
            await navigator.clipboard.writeText(link).catch(() => undefined);
            setCopied(true);
          }}
        >
          {copied ? 'Copied' : 'Copy link'}
        </button>
        <a className="btn-primary py-2 text-sm" href={wa} target="_blank" rel="noreferrer">
          Send on WhatsApp
        </a>
      </div>
    </div>
  );
}
