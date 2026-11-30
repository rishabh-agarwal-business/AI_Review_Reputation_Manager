import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { Steps } from '@/components/Steps';
import { Mark } from '@/components/Stars';
import { ThemeToggle } from '@/components/ThemeToggle';
import { SessionProvider } from '@/lib/session';

/** The app is private: keep it out of search results. */
export const metadata: Metadata = { robots: { index: false, follow: false } };

export default function OnboardingLayout({ children }: { children: ReactNode }) {
  return (
    <SessionProvider requireTenant={false}>
      <div className="mx-auto min-h-dvh max-w-2xl px-4 sm:px-6 py-8">
        <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-5">
          <Mark />
          <div className="order-last w-full sm:order-none sm:w-auto">
            <Steps />
          </div>
          <ThemeToggle />
        </header>
        <main id="main" className="mt-10">{children}</main>
      </div>
    </SessionProvider>
  );
}
