'use client';

import { KeyboardEvent, ReactNode, useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';

export interface SelectOption {
  value: string;
  label: string;
  /** Second line under the label, e.g. an address. */
  hint?: string;
  disabled?: boolean;
  /** Optional leading visual (stars, a coloured dot). */
  icon?: ReactNode;
}

interface Props {
  options: SelectOption[];
  /** Controlled value. Leave unset and use `defaultValue` inside plain forms. */
  value?: string;
  defaultValue?: string;
  onChange?: (value: string) => void;
  /** Submitted with the form through a hidden input, so FormData keeps working. */
  name?: string;
  id?: string;
  placeholder?: string;
  disabled?: boolean;
  size?: 'md' | 'sm';
  className?: string;
  'aria-label'?: string;
  /** Adds a filter box; on by default for long lists. */
  searchable?: boolean;
  /** Align the menu to the right edge of the button (for selects at the end of a row). */
  align?: 'left' | 'right';
}

const CHEVRON = 'M6 9l6 6 6-6';
const CHECK = 'M5 12l5 5L20 7';

/**
 * Accessible dropdown that looks the same in every browser and in both themes
 * (native <select> menus ignore the app's colours, especially in dark mode).
 * Keyboard: arrows, Home/End, Enter/Space to pick, Esc to close, type letters to jump.
 */
export function Select({
  options,
  value,
  defaultValue,
  onChange,
  name,
  id,
  placeholder = 'Choose…',
  disabled,
  size = 'md',
  className = '',
  searchable,
  align = 'left',
  'aria-label': ariaLabel,
}: Props) {
  const autoId = useId();
  const buttonId = id ?? `sel-${autoId}`;
  const listId = `${buttonId}-list`;
  const [inner, setInner] = useState(defaultValue ?? '');
  const current = value ?? inner;
  const selected = options.find((o) => o.value === current);

  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [query, setQuery] = useState('');
  const [dropUp, setDropUp] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const typeahead = useRef({ text: '', at: 0 });
  const withSearch = searchable ?? options.length > 10;

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? options.filter((o) => o.label.toLowerCase().includes(q) || o.hint?.toLowerCase().includes(q)) : options;
  }, [options, query]);

  const choose = useCallback(
    (o: SelectOption | undefined) => {
      if (!o || o.disabled) return;
      if (value === undefined) setInner(o.value);
      onChange?.(o.value);
      setOpen(false);
      buttonRef.current?.focus();
    },
    [onChange, value],
  );

  function openMenu() {
    if (disabled) return;
    setQuery('');
    const idx = Math.max(0, options.findIndex((o) => o.value === current));
    setActive(idx);
    setOpen(true);
  }

  // Close on outside click.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  // Open upwards when there isn't room below; focus search; keep active option in view.
  useLayoutEffect(() => {
    if (!open) return;
    const r = buttonRef.current?.getBoundingClientRect();
    if (r) setDropUp(window.innerHeight - r.bottom < 300 && r.top > window.innerHeight - r.bottom);
    if (withSearch) searchRef.current?.focus();
  }, [open, withSearch]);

  useEffect(() => {
    if (!open) return;
    listRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [active, open]);

  function move(delta: number) {
    if (!visible.length) return;
    let i = active;
    for (let n = 0; n < visible.length; n++) {
      i = (i + delta + visible.length) % visible.length;
      if (!visible[i]!.disabled) break;
    }
    setActive(i);
  }

  function onKey(e: KeyboardEvent) {
    if (!open) {
      if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) {
        e.preventDefault();
        openMenu();
      }
      return;
    }
    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault();
        move(1);
        break;
      case 'ArrowUp':
        e.preventDefault();
        move(-1);
        break;
      case 'Home':
        e.preventDefault();
        setActive(0);
        break;
      case 'End':
        e.preventDefault();
        setActive(visible.length - 1);
        break;
      case 'Enter':
        e.preventDefault();
        choose(visible[active]);
        break;
      case ' ':
        if (!withSearch) {
          e.preventDefault();
          choose(visible[active]);
        }
        break;
      case 'Escape':
        e.preventDefault();
        setOpen(false);
        buttonRef.current?.focus();
        break;
      case 'Tab':
        setOpen(false);
        break;
      default:
        // Type-ahead when there's no search box.
        if (!withSearch && e.key.length === 1 && /\S/.test(e.key)) {
          const now = Date.now();
          const t = typeahead.current;
          t.text = now - t.at > 700 ? e.key.toLowerCase() : t.text + e.key.toLowerCase();
          t.at = now;
          const i = visible.findIndex((o) => !o.disabled && o.label.toLowerCase().startsWith(t.text));
          if (i >= 0) setActive(i);
        }
    }
  }

  const pad = size === 'sm' ? 'py-1.5 pl-3 pr-2 text-sm' : 'py-2.5 pl-3 pr-2.5 text-base';

  return (
    <div ref={rootRef} className={`relative ${className}`} onKeyDown={onKey}>
      {name && <input type="hidden" name={name} value={current} />}
      <button
        ref={buttonRef}
        id={buttonId}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-label={ariaLabel}
        aria-activedescendant={open && visible[active] ? `${listId}-${active}` : undefined}
        disabled={disabled}
        onClick={() => (open ? setOpen(false) : openMenu())}
        className={`flex w-full items-center justify-between gap-2 rounded-[var(--radius-field)] border bg-card text-left text-ink transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-ink/15 disabled:cursor-not-allowed disabled:opacity-60 ${pad} ${
          open ? 'border-brand ring-2 ring-brand/15' : 'border-line hover:border-brand/40'
        }`}
      >
        <span className={`flex min-w-0 items-center gap-2 truncate ${selected ? '' : 'text-slate'}`}>
          {selected?.icon}
          <span className="truncate">{selected?.label ?? placeholder}</span>
        </span>
        <svg
          className={`shrink-0 text-slate transition-transform duration-200 ${open ? 'rotate-180' : ''}`}
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d={CHEVRON} />
        </svg>
      </button>

      {open && (
        <div
          className={`absolute z-40 min-w-full overflow-hidden rounded-[var(--radius-field)] border border-line bg-card shadow-[0_16px_40px_-12px_rgba(0,0,0,0.35)] ${
            dropUp ? 'bottom-full mb-1.5' : 'top-full mt-1.5'
          } ${align === 'right' ? 'right-0' : 'left-0'}`}
        >
          {withSearch && (
            <div className="border-b border-line p-2">
              <input
                ref={searchRef}
                className="w-full rounded-md bg-paper px-2.5 py-1.5 text-sm text-ink placeholder:text-slate focus:outline-none"
                placeholder="Type to filter"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setActive(0);
                }}
                aria-label="Filter options"
                aria-controls={listId}
              />
            </div>
          )}
          <ul ref={listRef} id={listId} role="listbox" aria-labelledby={buttonId} className="max-h-64 overflow-y-auto overscroll-contain p-1">
            {visible.length === 0 && <li className="px-3 py-2 text-sm text-slate">No matches</li>}
            {visible.map((o, i) => {
              const isSel = o.value === current;
              return (
                <li
                  key={o.value}
                  id={`${listId}-${i}`}
                  data-index={i}
                  role="option"
                  aria-selected={isSel}
                  aria-disabled={o.disabled || undefined}
                  onMouseEnter={() => setActive(i)}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => choose(o)}
                  className={`flex cursor-pointer items-start gap-2 rounded-md px-2.5 py-2 text-sm ${
                    o.disabled ? 'cursor-not-allowed opacity-50' : ''
                  } ${i === active ? 'bg-paper text-ink' : 'text-ink'}`}
                >
                  <span className="mt-0.5 grid size-4 shrink-0 place-items-center text-ink">
                    {isSel && (
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d={CHECK} />
                      </svg>
                    )}
                  </span>
                  {o.icon && <span className="mt-0.5 shrink-0">{o.icon}</span>}
                  <span className="min-w-0">
                    <span className={`block whitespace-nowrap ${isSel ? 'font-semibold' : ''}`}>{o.label}</span>
                    {o.hint && <span className="block truncate text-xs text-slate">{o.hint}</span>}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
