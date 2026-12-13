'use client';

import { type InputHTMLAttributes, type ReactNode, useEffect, useState } from 'react';

interface Props extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  name: string;
  hint?: ReactNode;
  error?: string;
}

export function Field({ label, name, hint, error: serverError, onChange, ...input }: Props) {
  // Hide the error as soon as the person edits the field; a new submit can bring it back.
  const [edited, setEdited] = useState(false);
  useEffect(() => setEdited(false), [serverError]);
  const error = edited ? undefined : serverError;
  const describedBy = error ? `${name}-error` : hint ? `${name}-hint` : undefined;
  return (
    <div>
      <label htmlFor={name} className="label">
        {label}
      </label>
      <input
        id={name}
        name={name}
        className="field"
        aria-invalid={!!error}
        aria-describedby={describedBy}
        onChange={(e) => {
          if (error) setEdited(true);
          onChange?.(e);
        }}
        {...input}
      />
      {error ? (
        <p id={`${name}-error`} className="mt-1 text-sm text-chilli">
          {error}
        </p>
      ) : hint ? (
        <p id={`${name}-hint`} className="hint">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

export function FormError({ message }: { message?: string | null }) {
  if (!message) return null;
  return (
    <p role="alert" className="rounded-[var(--radius-field)] bg-chilli-soft px-3 py-2 text-sm text-chilli">
      {message}
    </p>
  );
}
