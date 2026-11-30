import type { ReactNode } from 'react';
import { Mark, Stars } from '@/components/Stars';

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[1fr_minmax(0,560px)]">
      <main className="flex flex-col px-6 py-8 sm:px-12">
        <Mark />
        <div className="flex flex-1 items-center">
          <div className="w-full max-w-sm">{children}</div>
        </div>
      </main>
      <aside className="hidden bg-ink p-12 text-white lg:flex lg:flex-col lg:justify-center" aria-label="Example">
        <p className="max-w-sm text-3xl font-bold leading-tight">
          Every review answered, in your voice, before the next customer walks in.
        </p>
        <figure className="mt-10 max-w-md rounded-[var(--radius-panel)] bg-white p-5 text-ink shadow-2xl shadow-black/30">
          <div className="flex items-center justify-between">
            <span className="font-semibold">Neha Rawat</span>
            <Stars value={5} size={16} />
          </div>
          <blockquote className="mt-2 text-slate">Dr. Sharma ne bahut aaram se root canal kiya. Bilkul dard nahi hua!</blockquote>
          <div className="mt-4 border-l-2 border-marigold pl-3">
            <p className="text-sm font-semibold">Draft reply</p>
            <p className="text-sm">
              Thank you Neha ji! Aapka bharosa hamare liye sab kuch hai. Next check-up pe milte hain. — Sharma Dental
            </p>
          </div>
        </figure>
      </aside>
    </div>
  );
}
