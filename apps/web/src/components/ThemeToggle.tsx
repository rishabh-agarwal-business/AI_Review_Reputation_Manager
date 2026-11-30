'use client';

import { useEffect, useState } from 'react';

/** What the user picked. "system" follows the device's light/dark setting. */
export type ThemeChoice = 'light' | 'dark' | 'system';
const KEY = 'theme';

/** Runs in <head> before paint so there is no flash of the wrong theme. Keep it tiny and dependency-free. */
export const themeInitScript = `(function(){try{var c=localStorage.getItem('${KEY}');var d=c==='dark'||(c!=='light'&&window.matchMedia('(prefers-color-scheme: dark)').matches);document.documentElement.dataset.theme=d?'dark':'light'}catch(e){document.documentElement.dataset.theme='light'}document.documentElement.classList.add('js')})();`;

const systemDark = () => window.matchMedia('(prefers-color-scheme: dark)').matches;

function readChoice(): ThemeChoice {
  try {
    const c = localStorage.getItem(KEY);
    return c === 'light' || c === 'dark' ? c : 'system';
  } catch {
    return 'system';
  }
}

function apply(choice: ThemeChoice, animate: boolean) {
  const root = document.documentElement;
  if (animate) root.classList.add('theme-switching');
  root.dataset.theme = choice === 'dark' || (choice === 'system' && systemDark()) ? 'dark' : 'light';
  if (animate) window.setTimeout(() => root.classList.remove('theme-switching'), 400);
}

export function setThemeChoice(choice: ThemeChoice) {
  try {
    if (choice === 'system') localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, choice);
  } catch {
    /* private mode: the choice just won't persist */
  }
  apply(choice, true);
  window.dispatchEvent(new CustomEvent('themechange'));
}

export function useThemeChoice(): [ThemeChoice, (c: ThemeChoice) => void] {
  const [choice, set] = useState<ThemeChoice>('system');
  useEffect(() => {
    set(readChoice());
    const onChange = () => set(readChoice());
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onSystem = () => readChoice() === 'system' && apply('system', true);
    window.addEventListener('themechange', onChange);
    window.addEventListener('storage', onChange); // another tab changed it
    mq.addEventListener('change', onSystem);
    return () => {
      window.removeEventListener('themechange', onChange);
      window.removeEventListener('storage', onChange);
      mq.removeEventListener('change', onSystem);
    };
  }, []);
  return [choice, setThemeChoice];
}

const ICONS: Record<ThemeChoice, string> = {
  light: 'M12 3v1.5M12 19.5V21M4.6 4.6l1.1 1.1M18.3 18.3l1.1 1.1M3 12h1.5M19.5 12H21M4.6 19.4l1.1-1.1M18.3 5.7l1.1-1.1M12 16.5a4.5 4.5 0 100-9 4.5 4.5 0 000 9z',
  dark: 'M20.5 13.4A8.5 8.5 0 1110.6 3.5a6.6 6.6 0 009.9 9.9z',
  system: 'M3.5 5.5h17v11h-17zM9 20.5h6M12 16.5v4',
};
const LABELS: Record<ThemeChoice, string> = { light: 'Light', dark: 'Dark', system: 'System' };
const ORDER: ThemeChoice[] = ['light', 'dark', 'system'];

/**
 * Light / Dark / System switch as a three-segment control.
 * `variant="inverted"` sits on the dark brand surfaces (landing nav).
 */
export function ThemeToggle({ className = '', variant = 'default' }: { className?: string; variant?: 'default' | 'inverted' }) {
  const [choice, set] = useThemeChoice();
  const inv = variant === 'inverted';
  return (
    <div
      role="radiogroup"
      aria-label="Theme"
      className={`relative inline-grid grid-cols-3 rounded-full border p-0.5 ${inv ? 'border-white/15 bg-white/[0.06]' : 'border-line bg-paper'} ${className}`}
    >
      {/* Sliding thumb behind the selected icon */}
      <span
        aria-hidden="true"
        className={`absolute top-0.5 bottom-0.5 left-0.5 w-[calc((100%-4px)/3)] rounded-full shadow-sm transition-transform duration-300 ease-out ${
          inv ? 'bg-white/15' : 'bg-card ring-1 ring-line'
        }`}
        style={{ transform: `translateX(${ORDER.indexOf(choice) * 100}%)` }}
      />
      {ORDER.map((c) => (
        <button
          key={c}
          type="button"
          role="radio"
          aria-checked={choice === c}
          aria-label={`${LABELS[c]} theme`}
          title={`${LABELS[c]} theme`}
          onClick={() => set(c)}
          className={`relative z-10 grid size-8 place-items-center rounded-full transition-colors ${
            choice === c ? (inv ? 'text-white' : 'text-ink') : inv ? 'text-white/55 hover:text-white' : 'text-slate hover:text-ink'
          }`}
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d={ICONS[c]} />
          </svg>
        </button>
      ))}
    </div>
  );
}
