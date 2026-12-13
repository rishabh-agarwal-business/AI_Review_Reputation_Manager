import type { Metadata } from 'next';
import Link from 'next/link';
import { LegalLayout } from '@/components/LegalLayout';
import { COMPANY } from '@/lib/company';

export const metadata: Metadata = { title: 'Terms of service', alternates: { canonical: '/terms' } };

export default function TermsPage() {
  const c = COMPANY;
  return (
    <LegalLayout
      title="Terms of service"
      intro={`These terms are an agreement between your business and ${c.legalName} for using ${c.brand}. By creating an account you accept them.`}
    >
      <h2>1. The service</h2>
      <p>
        {c.brand} helps local businesses ask customers for Google reviews over WhatsApp, SMS, QR codes and NFC cards, read and
        reply to Google reviews with AI-written drafts, get alerts about negative reviews and private feedback, and see reports.
        Features depend on your plan, shown on our pricing section and in the app.
      </p>

      <h2>2. Your account</h2>
      <ul>
        <li>You must be at least 18 and able to act for the business you sign up.</li>
        <li>Keep your login details safe; you are responsible for activity on your account and on staff links you share.</li>
        <li>Give us accurate business and billing details, including your GSTIN if you want to claim input tax credit.</li>
      </ul>

      <h2>3. Using it fairly</h2>
      <p>You agree that you will:</p>
      <ul>
        <li>Only message customers who have done business with you and who have agreed to hear from you, and stop when they ask.</li>
        <li>Follow Google&rsquo;s review policies: do not offer money, discounts or gifts for reviews, do not write or buy fake reviews, and do not stop unhappy customers from posting publicly. Our rating page always shows the Google option to every customer.</li>
        <li>Follow WhatsApp&rsquo;s Business and Commerce policies and Indian telecom (TRAI/DLT) rules for SMS.</li>
        <li>Not use {c.brand} to send spam, harass anyone, or break any law.</li>
      </ul>
      <p>We may pause messages or suspend an account that breaks these rules or puts our WhatsApp, SMS or Google access at risk.</p>

      <h2>4. AI-written replies</h2>
      <p>
        Reply drafts and summaries are written by AI from your reviews and settings. Read them before you post them. If you turn
        on automatic replies to 4&ndash;5 star reviews, you are responsible for what is posted under your business name. AI
        output can contain mistakes; we do not guarantee it is accurate or right for every situation.
      </p>

      <h2>5. Plans, trial and payment</h2>
      <ul>
        <li>New businesses get a 14-day free trial; no card is needed.</li>
        <li>Paid plans are billed monthly or yearly in advance, in Indian rupees, plus 18% GST, through Cashfree Payments (UPI AutoPay, card or bank mandate). Your plan renews automatically until you cancel.</li>
        <li>If a payment fails, we retry for a few days. If it still fails, review requests and AI replies pause; your data and your public review page keep working.</li>
        <li>We may change prices with at least 30 days&rsquo; notice; changes apply from your next billing period.</li>
        <li>Message, request and location limits for each plan are shown in the app.</li>
      </ul>
      <p>
        Cancellation and refunds are covered in our <Link href="/refund-policy">Refund &amp; cancellation policy</Link>.
      </p>

      <h2>6. Your data</h2>
      <p>
        Your business data and your customers&rsquo; details belong to you. You give us permission to use them only to run the
        service for you, as described in our <Link href="/privacy">Privacy policy</Link>. You can export or delete your data by
        writing to us.
      </p>

      <h2>7. Third-party services</h2>
      <p>
        {c.brand} depends on Google, Meta/WhatsApp, SMS operators, Cashfree and our hosting and AI providers. If one of them
        changes its rules, limits access or has an outage, some features may stop working for a while. We are not responsible
        for their services, but we will tell you and work to restore things as quickly as we can.
      </p>

      <h2>8. Availability</h2>
      <p>
        We work to keep {c.brand} available at all times, but there may be planned maintenance or unexpected downtime. We do
        not promise a specific uptime.
      </p>

      <h2>9. Liability</h2>
      <p>
        {c.brand} is provided &ldquo;as is&rdquo;. We do not guarantee any particular number of reviews, rating or business
        result. To the extent the law allows, our total liability for any claim is limited to the amount you paid us in the 3
        months before the claim, and we are not liable for indirect losses such as lost profits or reputation.
      </p>

      <h2>10. Ending the agreement</h2>
      <p>
        You can cancel any time from the Billing page. We may end or suspend your account for serious or repeated breaches of
        these terms, or for non-payment, after notice where reasonable. After an account closes, we delete its data as
        described in the Privacy policy.
      </p>

      <h2>11. Law and disputes</h2>
      <p>
        These terms are governed by the laws of India. Courts in {c.jurisdiction} have exclusive jurisdiction. Please contact us
        first; most problems can be solved quickly.
      </p>

      <h2>12. Changes</h2>
      <p>
        We may update these terms. For important changes, we will tell account owners at least 15 days before they take effect.
        Continuing to use {c.brand} after that means you accept the new terms.
      </p>

      <h2>13. Contact</h2>
      <p>
        {c.legalName}, {c.address}. Email <a href={`mailto:${c.supportEmail}`}>{c.supportEmail}</a>.
      </p>
    </LegalLayout>
  );
}
