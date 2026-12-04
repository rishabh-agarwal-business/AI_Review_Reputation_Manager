'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { FormEvent, Suspense, useState } from 'react';
import { Field, FormError } from '@/components/Field';
import { api, ApiError, fieldErrors } from '@/lib/api';

function ResetForm() {
  const router = useRouter();
  const params = useSearchParams();
  const token = params.get('token') ?? '';
  const welcome = params.get('welcome') === '1';
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const password = String(f.get('password') ?? '');
    if (password !== f.get('confirm')) {
      setFields({ confirm: 'The two passwords don’t match' });
      return;
    }
    setBusy(true);
    setError(null);
    setFields({});
    try {
      await api('/auth/reset-password', { body: { token, password } });
      router.replace('/dashboard');
    } catch (err) {
      setFields(fieldErrors(err));
      setError(err instanceof ApiError && !err.issues ? err.message : 'Couldn’t reset the password. Check your connection.');
      setBusy(false);
    }
  }

  if (!token) {
    return (
      <>
        <h1 className="text-[1.75rem] leading-tight">This link is incomplete</h1>
        <p className="mt-2 text-slate">Open the link from the WhatsApp message again, or ask for a new one.</p>
        <Link href="/forgot-password" className="btn-primary mt-6 w-full">
          Get a new link
        </Link>
      </>
    );
  }

  return (
    <>
      <h1 className="text-[1.75rem] leading-tight">{welcome ? 'Welcome to Rating Badhao' : 'Choose a new password'}</h1>
      <p className="mt-1 text-slate">{welcome ? 'Your account is ready. Choose a password to sign in.' : <>You&rsquo;ll be signed in, and signed out everywhere else.</>}</p>
      <form className="mt-6 space-y-4" onSubmit={onSubmit} noValidate>
        <FormError message={error} />
        <Field label="New password" name="password" type="password" autoComplete="new-password" required hint="At least 8 characters" error={fields.password} />
        <Field label="Type it again" name="confirm" type="password" autoComplete="new-password" required error={fields.confirm} />
        <button className="btn-primary w-full" disabled={busy}>
          {busy ? 'Saving…' : 'Save and sign in'}
        </button>
      </form>
      {error && (
        <p className="mt-4 text-slate">
          <Link href="/forgot-password" className="font-semibold text-brand-ink underline underline-offset-4">
            Send a new link
          </Link>
        </p>
      )}
    </>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense>
      <ResetForm />
    </Suspense>
  );
}
