'use client';

import { type ChangeEvent, type InputHTMLAttributes, type ReactNode, useEffect, useState } from 'react';

/** "+919876543210" or "919876543210" → "98765 43210", for showing an Indian number after the +91 prefix. */
export function localIndian(v: string | null | undefined): string {
  if (!v) return '';
  const d = v.replace(/\D/g, '');
  const local = d.length === 12 && d.startsWith('91') ? d.slice(2) : d.length === 11 && d.startsWith('0') ? d.slice(1) : null;
  if (local) return `${local.slice(0, 5)} ${local.slice(5)}`;
  return v; // a number from another country stays as it is, with its own +code
}

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'defaultValue' | 'onChange' | 'type'> & {
  label: ReactNode;
  name: string;
  hint?: ReactNode;
  error?: string;
  value?: string;
  defaultValue?: string | null;
  onChange?: (value: string) => void;
  /** Bigger input, for the staff page. */
  large?: boolean;
};

/**
 * Mobile number with a fixed +91 in front: people type the 10 digits they know. The server reads
 * a 10-digit number as Indian; anyone outside India can type + and their own country code instead.
 */
export function PhoneField({ label, name, hint, error: serverError, value, defaultValue, onChange, large, id, className, ...input }: Props) {
  const controlled = value !== undefined;
  const [own, setOwn] = useState(() => localIndian(defaultValue));
  const shown = controlled ? localIndian(value) : own;
  const [edited, setEdited] = useState(false);
  useEffect(() => setEdited(false), [serverError]);
  const error = edited ? undefined : serverError;
  const foreign = shown.trim().startsWith('+');
  const inputId = id ?? name;
  const describedBy = error ? `${inputId}-error` : hint ? `${inputId}-hint` : undefined;

  function change(e: ChangeEvent<HTMLInputElement>) {
    // Keep digits, spaces and a leading +; pasting "+91 98765 43210" leaves just the local part.
    let v = e.target.value.replace(/[^\d+\s-]/g, '');
    if (/^\+91[\s-]?\d/.test(v)) v = v.replace(/^\+91[\s-]?/, '');
    if (error) setEdited(true);
    if (!controlled) setOwn(v);
    onChange?.(v);
  }

  return (
    <div className={className}>
      <label htmlFor={inputId} className="label">
        {label}
      </label>
      <div
        className={`field flex items-center gap-2 !p-0 focus-within:border-brand focus-within:ring-2 focus-within:ring-brand/15 ${error ? 'border-chilli' : ''}`}
      >
        {!foreign && (
          <span className={`border-r border-line pl-3 pr-2 font-semibold text-slate ${large ? 'text-lg' : ''}`} aria-hidden="true">
            +91
          </span>
        )}
        <input
          id={inputId}
          name={name}
          type="tel"
          inputMode="tel"
          autoComplete="tel-national"
          placeholder="98765 43210"
          aria-invalid={!!error}
          aria-describedby={describedBy}
          {...input}
          value={shown}
          onChange={change}
          className={`w-full min-w-0 bg-transparent py-2.5 pr-3 outline-none placeholder:text-slate/70 ${foreign ? 'pl-3' : ''} ${large ? 'py-3 text-lg' : ''}`}
        />
      </div>
      {error ? (
        <p id={`${inputId}-error`} className="mt-1 text-sm text-chilli">
          {error}
        </p>
      ) : hint ? (
        <p id={`${inputId}-hint`} className="hint">
          {hint}
        </p>
      ) : null}
    </div>
  );
}
