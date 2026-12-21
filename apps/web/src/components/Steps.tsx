'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useSession } from '@/lib/session';

const STEPS = [
  { href: '/onboarding', label: 'Business', hint: 'Name, type and city' },
  { href: '/onboarding/google', label: 'Google profile', hint: 'Link your listing on Google Maps' },
  { href: '/onboarding/team', label: 'Branches & staff', hint: 'Who asks customers for reviews' },
];

/**
 * Onboarding progress. Numbered because it is a real sequence. Each step opens its form; the later
 * steps open once the business exists, since they belong to it.
 */
export function Steps() {
  const path = usePathname();
  const { me } = useSession();
  const hasBusiness = !!me.activeTenantId;
  const current = STEPS.findIndex((s) => s.href === path);
  return (
    <ol className="flex gap-3 text-sm sm:gap-6 lg:flex-col lg:gap-0" aria-label="Setup progress">
      {STEPS.map((s, i) => {
        const state = i < current ? 'done' : i === current ? 'current' : 'todo';
        const reachable = i === 0 || hasBusiness;
        const last = i === STEPS.length - 1;
        const body = (
          <>
            <span className="relative flex flex-col items-center self-stretch">
              <span
                className={`grid size-7 shrink-0 place-items-center rounded-full text-xs font-bold transition-transform lg:size-8 lg:text-sm ${
                  state === 'todo' ? 'bg-line text-slate' : state === 'done' ? 'bg-leaf text-on-ink' : 'bg-brand text-on-brand shadow-sm ring-4 ring-brand-soft'
                }`}
              >
                {state === 'done' ? '✓' : i + 1}
              </span>
              {/* The line joining the steps, on the vertical rail only. */}
              {!last && <span className={`mt-1 hidden w-0.5 flex-1 rounded-full lg:block ${state === 'done' ? 'bg-leaf' : 'bg-line'}`} aria-hidden="true" />}
            </span>
            <span className={`min-w-0 lg:pb-8 ${state === 'current' ? '' : 'hidden sm:block'}`}>
              <span className={`block lg:text-base ${state === 'current' ? 'font-semibold text-ink' : 'text-slate'}`}>{s.label}</span>
              <span className="hidden text-sm text-slate lg:block">{s.hint}</span>
            </span>
          </>
        );
        return (
          <li key={s.href} aria-current={state === 'current' ? 'step' : undefined}>
            {reachable && state !== 'current' ? (
              <Link
                href={s.href}
                className="group -m-1.5 flex items-center gap-3 rounded-[var(--radius-field)] p-1.5 hover:bg-brand-soft lg:items-stretch"
                aria-label={`Step ${i + 1}: ${s.label}`}
              >
                {body}
              </Link>
            ) : (
              <span
                className={`-m-1.5 flex items-center gap-3 p-1.5 lg:items-stretch ${reachable ? '' : 'cursor-not-allowed opacity-70'}`}
                title={reachable ? undefined : 'Save your business details first'}
              >
                {body}
              </span>
            )}
          </li>
        );
      })}
    </ol>
  );
}
