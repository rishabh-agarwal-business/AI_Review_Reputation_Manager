'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { FormEvent, useState } from 'react';
import { Field, FormError } from '@/components/Field';
import { GoogleButton, OrDivider } from '@/components/GoogleButton';
import { api, ApiError, fieldErrors } from '@/lib/api';
import { clearClientCache } from '@/lib/fast';
import { track } from '@/lib/track';

export default function SignupPage() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setBusy(true);
    setError(null);
    setFields({});
    try {
      await api('/auth/signup', {
        body: { name: form.get('name'), email: form.get('email'), password: form.get('password') },
      });
      track('signup');
      clearClientCache();
      router.replace('/onboarding');
    } catch (err) {
      setFields(fieldErrors(err));
      setError(err instanceof ApiError && !err.issues ? err.message : null);
      setBusy(false);
    }
  }

  return (
    <>
      <h1 className="text-[1.75rem] leading-tight">Start your free trial</h1>
      <p className="mt-1 text-slate">14 days free. No card needed.</p>
      <div className="mt-5 short:mt-3">
        <GoogleButton label="Sign up with Google" />
      </div>
      <OrDivider />
      <form className="space-y-3 short:space-y-2.5" onSubmit={onSubmit} noValidate>
        <FormError message={error} />
        <Field label="Your name" name="name" autoComplete="name" required error={fields.name} />
        <Field label="Email" name="email" type="email" autoComplete="email" required error={fields.email} />
        <Field
          label="Password"
          name="password"
          type="password"
          autoComplete="new-password"
          required
          hint="At least 8 characters"
          error={fields.password}
        />
        <button className="btn-primary w-full" disabled={busy}>
          {busy ? 'Creating account…' : 'Create account'}
        </button>
      </form>
      <p className="mt-3 text-sm text-slate">
        By creating an account you agree to our{' '}
        <Link href="/terms" className="underline underline-offset-4">
          Terms
        </Link>{' '}
        and{' '}
        <Link href="/privacy" className="underline underline-offset-4">
          Privacy policy
        </Link>
        .
      </p>
      <p className="mt-4 border-t border-line pt-4 text-center text-slate">
        Already have an account?{' '}
        <Link href="/login" className="font-semibold text-brand-ink underline underline-offset-4">
          Sign in
        </Link>
      </p>
    </>
  );
}
