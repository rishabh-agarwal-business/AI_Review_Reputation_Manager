'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useSession } from '@/lib/session';

const STEPS = [
  { href: '/onboarding', label: 'Business' },
  { href: '/onboarding/google', label: 'Google profile' },
  { href: '/onboarding/team', label: 'Branches & staff' },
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
    <ol className="flex gap-2 text-sm sm:gap-6" aria-label="Setup progress">
      {STEPS.map((s, i) => {
        const state = i < current ? 'done' : i === current ? 'current' : 'todo';
        const reachable = i === 0 || hasBusiness;
        const body = (
          <>
            <span
              className={`grid size-6 shrink-0 place-items-center rounded-full text-xs font-bold transition-transform ${
                state === 'todo' ? 'bg-line text-slate' : state === 'done' ? 'bg-leaf text-on-ink' : 'bg-brand text-on-brand shadow-sm'
              }`}
            >
              {state === 'done' ? '✓' : i + 1}
            </span>
            <span className={state === 'current' ? 'font-semibold' : 'hidden text-slate sm:inline'}>{s.label}</span>
          </>
        );
        return (
          <li key={s.href} aria-current={state === 'current' ? 'step' : undefined}>
            {reachable && state !== 'current' ? (
              <Link
                href={s.href}
                className="group -m-1.5 flex items-center gap-2 rounded-full p-1.5 hover:bg-brand-soft [&>span:first-child]:group-hover:scale-110"
                aria-label={`Step ${i + 1}: ${s.label}`}
              >
                {body}
              </Link>
            ) : (
              <span className={`flex items-center gap-2 ${reachable ? '' : 'cursor-not-allowed opacity-70'}`} title={reachable ? undefined : 'Save your business details first'}>
                {body}
              </span>
            )}
          </li>
        );
      })}
    </ol>
  );
}
