'use client';

import { usePathname } from 'next/navigation';

const STEPS = [
  { href: '/onboarding', label: 'Business' },
  { href: '/onboarding/google', label: 'Google profile' },
  { href: '/onboarding/team', label: 'Branches & staff' },
];

/** Onboarding progress. Numbered because it is a real sequence. */
export function Steps() {
  const path = usePathname();
  const current = STEPS.findIndex((s) => s.href === path);
  return (
    <ol className="flex gap-2 text-sm sm:gap-6" aria-label="Setup progress">
      {STEPS.map((s, i) => {
        const state = i < current ? 'done' : i === current ? 'current' : 'todo';
        return (
          <li key={s.href} className="flex items-center gap-2" aria-current={state === 'current' ? 'step' : undefined}>
            <span
              className={`grid size-6 place-items-center rounded-full text-xs font-bold ${
                state === 'todo' ? 'bg-line text-slate' : state === 'done' ? 'bg-leaf text-on-ink' : 'bg-brand text-on-brand shadow-sm'
              }`}
            >
              {state === 'done' ? '✓' : i + 1}
            </span>
            <span className={state === 'current' ? 'font-semibold' : 'hidden text-slate sm:inline'}>{s.label}</span>
          </li>
        );
      })}
    </ol>
  );
}
