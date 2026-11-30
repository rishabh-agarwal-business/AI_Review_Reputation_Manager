import type { ReactNode } from 'react';
import { Steps } from '@/components/Steps';
import { Mark } from '@/components/Stars';
import { ThemeToggle } from '@/components/ThemeToggle';
import { SessionProvider } from '@/lib/session';

export default function OnboardingLayout({ children }: { children: ReactNode }) {
  return (
    <SessionProvider requireTenant={false}>
      <div className="mx-auto min-h-dvh max-w-2xl px-5 py-8">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <Mark />
          <div className="flex items-center gap-3">
            <Steps />
            <ThemeToggle />
          </div>
        </header>
        <main className="mt-10">{children}</main>
      </div>
    </SessionProvider>
  );
}
