import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { Steps } from '@/components/Steps';
import { Mark } from '@/components/Stars';
import { ThemeToggle } from '@/components/ThemeToggle';
import { SessionProvider } from '@/lib/session';

/** The app is private: keep it out of search results. */
export const metadata: Metadata = { robots: { index: false, follow: false } };

/**
 * Full-screen setup: a top bar, the steps in a left rail on laptops (a compact row on phones),
 * and the form in a wide column beside them.
 */
export default function OnboardingLayout({ children }: { children: ReactNode }) {
  return (
    <SessionProvider requireTenant={false}>
      <div className="min-h-dvh bg-paper">
        <header className="sticky top-0 z-20 border-b border-line bg-card/90 backdrop-blur">
          <div className="flex h-16 items-center justify-between gap-4 px-4 sm:px-8">
            <Mark />
            <div className="flex items-center gap-4">
              <p className="hidden text-sm text-slate md:block">Setup takes about 5 minutes. You can change everything later.</p>
              <ThemeToggle />
            </div>
          </div>
        </header>
        <div className="lg:grid lg:grid-cols-[300px_1fr] xl:grid-cols-[340px_1fr]">
          <aside className="border-b border-line bg-card px-4 py-4 sm:px-8 lg:sticky lg:top-16 lg:h-[calc(100dvh-4rem)] lg:overflow-y-auto lg:border-r lg:border-b-0 lg:py-10">
            <p className="mb-6 hidden text-sm font-semibold text-slate lg:block">Set up Rating Badhao</p>
            <Steps />
          </aside>
          <main id="main" className="px-4 py-8 sm:px-8 lg:px-12 lg:py-12 xl:px-16">
            <div className="max-w-4xl">{children}</div>
          </main>
        </div>
      </div>
    </SessionProvider>
  );
}
