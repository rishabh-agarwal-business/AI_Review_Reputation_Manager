'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { FormEvent, useState } from 'react';
import { Field, FormError } from '@/components/Field';
import { GoogleButton, OrDivider, useGoogleError } from '@/components/GoogleButton';
import { api, ApiError } from '@/lib/api';

export default function LoginPage() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const googleError = useGoogleError();

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setBusy(true);
    setError(null);
    try {
      await api('/auth/login', { body: { email: form.get('email'), password: form.get('password') } });
      router.replace('/dashboard');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not sign in. Check your connection.');
      setBusy(false);
    }
  }

  return (
    <>
      <h1 className="text-3xl">Sign in</h1>
      <p className="mt-1 text-slate">Welcome back.</p>
      <div className="mt-8 space-y-3">
        <FormError message={googleError} />
        <GoogleButton />
      </div>
      <OrDivider />
      <form className="space-y-4" onSubmit={onSubmit} noValidate>
        <FormError message={error} />
        <Field label="Email" name="email" type="email" autoComplete="email" required />
        <div>
          <Field label="Password" name="password" type="password" autoComplete="current-password" required />
          <Link href="/forgot-password" className="mt-1.5 inline-block text-sm text-slate underline underline-offset-4 hover:text-ink">
            Forgot password?
          </Link>
        </div>
        <button className="btn-primary w-full" disabled={busy}>
          {busy ? 'Signing in…' : 'Sign in'}
        </button>
      </form>
      <p className="mt-6 text-slate">
        New here?{' '}
        <Link href="/signup" className="font-semibold text-ink underline underline-offset-4">
          Start your 14-day free trial
        </Link>
      </p>
    </>
  );
}
