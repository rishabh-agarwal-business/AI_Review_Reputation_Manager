import type { Metadata } from 'next';
import type { ReactNode } from 'react';

export const metadata: Metadata = {
  title: 'Sign in',
  description: 'Sign in to Rating Badhao to see your Google reviews, review requests and customer feedback.',
  alternates: { canonical: '/login' },
};

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
