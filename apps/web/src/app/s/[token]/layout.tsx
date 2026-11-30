import type { Metadata } from 'next';
import type { ReactNode } from 'react';

/** Personal links sent to customers and staff: never indexed or shown in search. */
export const metadata: Metadata = { title: 'Send a review request', robots: { index: false, follow: false }, referrer: 'no-referrer' };

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
