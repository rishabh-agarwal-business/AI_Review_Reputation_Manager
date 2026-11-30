import type { Metadata } from 'next';
import type { ReactNode } from 'react';

export const metadata: Metadata = {
  title: 'Start your free trial',
  description: 'Start a 14-day free trial of Rating Badhao. No card needed. Get more Google reviews over WhatsApp.',
  alternates: { canonical: '/signup' },
};

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
