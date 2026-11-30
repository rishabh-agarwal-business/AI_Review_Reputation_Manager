'use client';

import Link from 'next/link';
import { use } from 'react';
import useSWR from 'swr';
import { fetcher } from '@/lib/api';
import { rupees, stateName } from '@/lib/gst';
import { PageLoader } from '@/components/ui';

interface Invoice {
  number: string;
  description: string;
  periodStart: string | null;
  periodEnd: string | null;
  total: number;
  taxable: number;
  cgst: number;
  sgst: number;
  igst: number;
  gstRate: number;
  placeOfSupply: string;
  seller: Record<string, string>;
  buyer: Record<string, string | null>;
  issuedAt: string;
  razorpayPaymentId: string;
}

const d = (s: string | null) => (s ? new Date(s).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '');
const r = (p: number) => rupees(p, { decimals: true });

/** GST tax invoice. Print or "Save as PDF" from the browser. SAC 998314 (IT design & development services). */
export default function InvoicePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { data: inv } = useSWR<Invoice>(`/billing/invoices/${id}`, fetcher);
  if (!inv) return <PageLoader />;
  const intra = inv.igst === 0;

  return (
    <div className="max-w-3xl">
      <div className="mb-6 flex gap-3 print:hidden">
        <Link href="/dashboard/billing" className="btn-ghost -ml-2">
          Back to billing
        </Link>
        <button className="btn-primary" onClick={() => window.print()}>
          Print or save as PDF
        </button>
      </div>
      <article className="theme-light panel bg-white p-8 text-sm print:border-0 print:p-0">
        <header className="flex flex-wrap justify-between gap-6 border-b border-line pb-6">
          <div>
            <h1 className="text-2xl">Tax invoice</h1>
            <p className="mt-1">
              <span className="text-slate">Invoice no.</span> <strong>{inv.number}</strong>
            </p>
            <p>
              <span className="text-slate">Date</span> {d(inv.issuedAt)}
            </p>
          </div>
          <div className="text-right">
            <p className="font-bold">{inv.seller.name}</p>
            <p className="max-w-xs whitespace-pre-line text-slate">{inv.seller.address}</p>
            {inv.seller.gstin && <p>GSTIN {inv.seller.gstin}</p>}
            {inv.seller.email && <p className="text-slate">{inv.seller.email}</p>}
          </div>
        </header>
        <section className="grid gap-6 border-b border-line py-6 sm:grid-cols-2">
          <div>
            <p className="text-slate">Billed to</p>
            <p className="font-bold">{inv.buyer.name}</p>
            {inv.buyer.address && <p className="whitespace-pre-line">{inv.buyer.address}</p>}
            {inv.buyer.gstin && <p>GSTIN {inv.buyer.gstin}</p>}
          </div>
          <div className="sm:text-right">
            <p>
              <span className="text-slate">Place of supply</span> {stateName(inv.placeOfSupply)} ({inv.placeOfSupply})
            </p>
            <p>
              <span className="text-slate">Payment ref.</span> {inv.razorpayPaymentId}
            </p>
          </div>
        </section>
        <table className="mt-6 w-full">
          <thead className="text-left text-slate">
            <tr>
              <th className="pb-2 font-semibold">Description</th>
              <th className="pb-2 font-semibold">SAC</th>
              <th className="pb-2 text-right font-semibold">Taxable value</th>
            </tr>
          </thead>
          <tbody>
            <tr className="border-t border-line">
              <td className="py-2">
                {inv.description}
                {inv.periodStart && (
                  <span className="block text-slate">
                    {d(inv.periodStart)} to {d(inv.periodEnd)}
                  </span>
                )}
              </td>
              <td className="py-2">998314</td>
              <td className="py-2 text-right tabular-nums">{r(inv.taxable)}</td>
            </tr>
          </tbody>
          <tfoot className="tabular-nums">
            {intra ? (
              <>
                <Row label={`CGST ${inv.gstRate / 2}%`} value={r(inv.cgst)} />
                <Row label={`SGST ${inv.gstRate / 2}%`} value={r(inv.sgst)} />
              </>
            ) : (
              <Row label={`IGST ${inv.gstRate}%`} value={r(inv.igst)} />
            )}
            <tr className="border-t-2 border-ink font-bold">
              <td colSpan={2} className="py-2">
                Total (paid)
              </td>
              <td className="py-2 text-right">{r(inv.total)}</td>
            </tr>
          </tfoot>
        </table>
        <p className="mt-8 text-slate">This is a computer-generated invoice and does not need a signature.</p>
      </article>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <tr>
      <td colSpan={2} className="py-1 text-slate">
        {label}
      </td>
      <td className="py-1 text-right">{value}</td>
    </tr>
  );
}
