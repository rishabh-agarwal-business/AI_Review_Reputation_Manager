'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { FormEvent, useState } from 'react';
import { Field, FormError } from '@/components/Field';
import { GoogleButton, OrDivider, useGoogleError } from '@/components/GoogleButton';
import { api, ApiError } from '@/lib/api';
import { clearClientCache } from '@/lib/fast';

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
      clearClientCache();
      router.replace('/dashboard');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not sign in. Check your connection.');
      setBusy(false);
    }
  }

  return (
    <>
      <h1 className="text-[1.75rem] leading-tight">Welcome back</h1>
      <p className="mt-1 text-slate">Sign in to see your reviews and requests.</p>
      <div className="mt-5 space-y-3 short:mt-3">
        <FormError message={googleError} />
        <GoogleButton />
      </div>
      <OrDivider />
      <form className="space-y-3 short:space-y-2.5" onSubmit={onSubmit} noValidate>
        <FormError message={error} />
        <Field label="Email" name="email" type="email" autoComplete="email" required />
        <div>
          <Field label="Password" name="password" type="password" autoComplete="current-password" required />
          <div className="mt-1.5 flex justify-end">
            <Link href="/forgot-password" className="inline-block py-1 text-sm font-semibold text-brand-ink underline-offset-4 hover:underline">
              Forgot password?
            </Link>
          </div>
        </div>
        <button className="btn-primary w-full" disabled={busy}>
          {busy ? 'Signing in…' : 'Sign in'}
        </button>
      </form>
      <p className="mt-5 border-t border-line pt-4 text-center text-slate">
        New here?{' '}
        <Link href="/signup" className="font-semibold text-brand-ink underline underline-offset-4">
          Start your 14-day free trial
        </Link>
      </p>
    </>
  );
}
