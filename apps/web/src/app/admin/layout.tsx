import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { AdminShell } from '@/components/admin/AdminShell';
import { SessionProvider } from '@/lib/session';

export const metadata: Metadata = { title: 'Admin', robots: { index: false, follow: false } };

export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <SessionProvider requireTenant={false}>
      <AdminShell>{children}</AdminShell>
    </SessionProvider>
  );
}
