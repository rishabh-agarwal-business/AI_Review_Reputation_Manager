import type { Metadata } from 'next';
import { LegalLayout } from '@/components/LegalLayout';
import { COMPANY } from '@/lib/company';

export const metadata: Metadata = { title: 'Contact us', alternates: { canonical: '/contact' } };

export default function ContactPage() {
  const c = COMPANY;
  const rows: [string, React.ReactNode][] = [
    ['Email (help, billing, refunds and privacy)', <a key="s" href={`mailto:${c.supportEmail}`}>{c.supportEmail}</a>],
  ];
  if (c.phone) rows.push(['Phone and WhatsApp', <a key="ph" href={`tel:${c.phone.replace(/\s/g, '')}`}>{c.phone}</a>]);

  return (
    <LegalLayout title="Contact us" intro="We reply within one working day, usually much sooner. Monday to Saturday, 10 am to 7 pm IST." updated={false}>
      <dl className="panel divide-y divide-line not-prose">
        {rows.map(([label, value]) => (
          <div key={label} className="grid gap-1 p-4 sm:grid-cols-[16rem_1fr]">
            <dt className="text-slate">{label}</dt>
            <dd className="font-semibold">{value}</dd>
          </div>
        ))}
      </dl>

      <h2>Business details</h2>
      <p>
        {c.legalName}
        <br />
        {c.address}
        {c.gstin && (
          <>
            <br />
            GSTIN {c.gstin}
          </>
        )}
      </p>

      <h2>Grievance Officer</h2>
      <p>
        {c.grievanceOfficer}, at the address above. Email <a href={`mailto:${c.privacyEmail}`}>{c.privacyEmail}</a>.
      </p>
    </LegalLayout>
  );
}
