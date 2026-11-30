'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { FormEvent, useState } from 'react';
import { Field, FormError } from '@/components/Field';
import { api, ApiError, fieldErrors } from '@/lib/api';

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
      router.replace('/onboarding');
    } catch (err) {
      setFields(fieldErrors(err));
      setError(err instanceof ApiError && !err.issues ? err.message : null);
      setBusy(false);
    }
  }

  return (
    <>
      <h1 className="text-3xl">Start your free trial</h1>
      <p className="mt-1 text-slate">14 days free. No card needed.</p>
      <form className="mt-8 space-y-4" onSubmit={onSubmit} noValidate>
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
      <p className="mt-6 text-slate">
        Already have an account?{' '}
        <Link href="/login" className="font-semibold text-ink underline underline-offset-4">
          Sign in
        </Link>
      </p>
    </>
  );
}
