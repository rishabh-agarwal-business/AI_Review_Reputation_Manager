'use client';

import Link from 'next/link';
import { FormEvent, useState } from 'react';
import { Field, FormError } from '@/components/Field';
import { api, ApiError, fieldErrors } from '@/lib/api';

export default function ForgotPasswordPage() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [sent, setSent] = useState<string | null>(null);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const email = new FormData(e.currentTarget).get('email');
    setBusy(true);
    setError(null);
    setFields({});
    try {
      const r = await api<{ message: string }>('/auth/forgot-password', { body: { email } });
      setSent(r.message);
    } catch (err) {
      setFields(fieldErrors(err));
      setError(err instanceof ApiError && !err.issues ? err.message : null);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <h1 className="text-[1.75rem] leading-tight">Reset your password</h1>
      {sent ? (
        <div className="mt-6 space-y-4">
          <p role="status" className="rounded-[var(--radius-field)] bg-leaf-soft px-4 py-3 text-leaf">
            {sent}
          </p>
          <p className="text-slate">
            No message after a few minutes? Sign in with Google if you use a Gmail address, or write to{' '}
            <a href="mailto:support@ratingbadhao.in" className="font-semibold text-brand-ink underline underline-offset-4">
              support@ratingbadhao.in
            </a>
            .
          </p>
        </div>
      ) : (
        <>
          <p className="mt-1 text-slate">We&rsquo;ll send a reset link on WhatsApp to the number on your account.</p>
          <form className="mt-6 space-y-4" onSubmit={onSubmit} noValidate>
            <FormError message={error} />
            <Field label="Email" name="email" type="email" autoComplete="email" required error={fields.email} />
            <button className="btn-primary w-full" disabled={busy}>
              {busy ? 'Sending…' : 'Send reset link'}
            </button>
          </form>
        </>
      )}
      <p className="mt-6 text-slate">
        Remembered it?{' '}
        <Link href="/login" className="font-semibold text-brand-ink underline underline-offset-4">
          Back to sign in
        </Link>
      </p>
    </>
  );
}
