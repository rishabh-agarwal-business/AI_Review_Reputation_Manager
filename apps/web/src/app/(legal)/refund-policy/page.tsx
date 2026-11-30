import type { Metadata } from 'next';
import { LegalLayout } from '@/components/LegalLayout';
import { COMPANY } from '@/lib/company';

export const metadata: Metadata = { title: 'Refund & cancellation policy', alternates: { canonical: '/refund-policy' } };

export default function RefundPage() {
  const c = COMPANY;
  return (
    <LegalLayout
      title="Refund & cancellation policy"
      intro="Try everything free for 14 days, cancel whenever you like, and get your money back if we charged you by mistake."
    >
      <h2>Free trial</h2>
      <p>Every new business gets 14 days free on the Growth plan. No card is needed, and nothing is charged unless you choose a plan.</p>

      <h2>Cancelling</h2>
      <ul>
        <li>Cancel any time from <strong>Billing</strong> in the app, or email <a href={`mailto:${c.billingEmail}`}>{c.billingEmail}</a>.</li>
        <li>Your plan stays active until the end of the period you have paid for. You won&rsquo;t be charged again.</li>
        <li>After it ends, review requests and AI replies stop. Your account, data and public review page stay available, so you can come back any time.</li>
        <li>You can also cancel the UPI AutoPay mandate from your UPI app; that cancels the renewal too.</li>
      </ul>

      <h2>Refunds</h2>
      <ul>
        <li><strong>Monthly plans:</strong> no refunds for a month that has already started, since you can cancel before the next one.</li>
        <li><strong>Yearly plans:</strong> full refund if you ask within 7 days of your first yearly payment. After that, no partial refunds.</li>
        <li><strong>Charged by mistake</strong> (a duplicate charge, a charge after you cancelled, or the wrong amount): full refund of the extra amount, whenever you tell us.</li>
        <li><strong>One-time setup fee</strong> (QR stand, NFC card, profile clean-up): refundable only if we haven&rsquo;t started the setup yet.</li>
      </ul>

      <h2>How refunds are paid</h2>
      <p>
        Approved refunds go back to the original payment method through Razorpay within 5&ndash;7 working days of approval. Your
        bank may take a few more days to show it. We issue a GST credit note for every refund.
      </p>

      <h2>Asking for a refund</h2>
      <p>
        Email <a href={`mailto:${c.billingEmail}`}>{c.billingEmail}</a> from your account email with your business name and the
        invoice number. We reply within 2 working days.
      </p>

      <p className="text-sm text-slate">
        {c.legalName}, {c.address}.
      </p>
    </LegalLayout>
  );
}
