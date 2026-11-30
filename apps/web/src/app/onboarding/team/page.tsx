'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { BranchesEditor } from '@/components/BranchesEditor';
import { StaffEditor } from '@/components/StaffEditor';
import { api } from '@/lib/api';

export default function TeamStep() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function finish() {
    setBusy(true);
    await api('/business/complete-onboarding', { method: 'POST' });
    router.replace('/dashboard');
  }

  return (
    <>
      <h1 className="text-3xl">Add your branches and staff</h1>
      <p className="mt-1 text-slate">You can change these any time from Settings.</p>
      <div className="mt-8 space-y-10">
        <BranchesEditor />
        <StaffEditor />
        <button className="btn-primary" onClick={finish} disabled={busy}>
          {busy ? 'Finishing…' : 'Finish setup'}
        </button>
      </div>
    </>
  );
}
