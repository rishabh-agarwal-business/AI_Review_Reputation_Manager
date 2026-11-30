'use client';

import Link from 'next/link';
import { use } from 'react';
import useSWR from 'swr';
import { Stars } from '@/components/Stars';
import { fetcher } from '@/lib/api';
import type { Business, Location } from '@/lib/types';
import { PageLoader } from '@/components/ui';

/** Printable counter card with the branch's QR code. Also shows the URL to write onto NFC tap cards. */
export default function PrintCard({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { data: biz } = useSWR<Business>('/business', fetcher);
  const { data: branches } = useSWR<Location[]>('/locations', fetcher);
  const { data: nfc } = useSWR<{ url: string }>(`/locations/${id}/qr?format=url&src=nfc`, fetcher);
  const branch = branches?.find((b) => b.id === id);
  if (!biz || !branch) return <PageLoader />;

  return (
    <div className="max-w-3xl">
      <div className="print:hidden">
        <Link href="/dashboard/branches" className="btn-ghost -ml-2 text-sm">
          Back to branches
        </Link>
        <h1 className="text-3xl">QR card for {branch.name}</h1>
        <p className="mt-1 text-slate">Print this and keep it at the counter. Customers scan it to rate their visit.</p>
        <div className="mt-4 flex flex-wrap gap-3">
          <button className="btn-primary" onClick={() => window.print()}>
            Print card
          </button>
          <a className="btn-secondary" href={`/api/locations/${id}/qr?format=png`} download={`${branch.slug}-qr.png`}>
            Download QR as PNG
          </a>
        </div>
      </div>

      <article className="mx-auto mt-8 w-[90mm] rounded-[var(--radius-panel)] theme-light border-2 border-ink bg-white p-4 sm:p-6 text-center print:mt-0">
        <p className="text-xl font-bold leading-tight">{biz.name}</p>
        <div className="mt-3 flex justify-center">
          <Stars value={5} size={22} label="Five stars" />
        </div>
        <p className="mt-3 text-lg font-semibold">Happy with your visit?</p>
        <p lang="hi" className="text-slate">
          अपना अनुभव बताइए
        </p>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={`/api/locations/${id}/qr?format=svg`} alt="QR code linking to the review page" className="mx-auto mt-4 w-48" />
        <p className="mt-3 text-sm text-slate">Scan with your phone camera</p>
      </article>

      {nfc && (
        <section className="mt-10 print:hidden" aria-labelledby="nfc-h">
          <h2 id="nfc-h" className="text-xl">
            NFC tap card
          </h2>
          <p className="mt-1 max-w-prose text-slate">
            Write this link onto an NTAG213 card or sticker with any NFC writer app (for example NFC Tools). Customers tap their
            phone on it to open the review page. Taps are counted separately from QR scans.
          </p>
          <p className="mt-3 select-all break-all rounded-[var(--radius-field)] border border-line bg-card px-3 py-2">{nfc.url}</p>
        </section>
      )}
    </div>
  );
}
