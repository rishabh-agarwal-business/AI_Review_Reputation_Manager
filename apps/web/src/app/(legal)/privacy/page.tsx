import type { Metadata } from 'next';
import { LegalLayout } from '@/components/LegalLayout';
import { COMPANY } from '@/lib/company';

export const metadata: Metadata = { title: 'Privacy policy', alternates: { canonical: '/privacy' } };

export default function PrivacyPage() {
  const c = COMPANY;
  return (
    <LegalLayout
      title="Privacy policy"
      intro={`How ${c.brand} collects, uses and protects information about the businesses that use it and the customers those businesses contact.`}
    >
      <h2>Who we are</h2>
      <p>
        {c.brand} ({c.website}) is run by {c.legalName}, {c.address}. In this policy, &ldquo;we&rdquo; means {c.brand}, a
        &ldquo;business&rdquo; means a company that signs up to use it, and a &ldquo;customer&rdquo; means a person a business
        asks for a review.
      </p>

      <h2>Two kinds of data, two roles</h2>
      <ul>
        <li>
          <strong>Business accounts.</strong> For your account, billing and support, we decide how the data is used.
        </li>
        <li>
          <strong>Customer details a business adds</strong> (names, mobile numbers, ratings and private feedback). We
          process these only on the business&rsquo;s instructions, to send review requests and show results to that business.
          The business is responsible for having its customers&rsquo; permission to message them.
        </li>
      </ul>

      <h2>What we collect</h2>
      <ul>
        <li>Account details: name, email address, password (stored only as a secure hash) or Google sign-in identity, and phone number.</li>
        <li>Business details: business name, category, city, branch addresses, WhatsApp number for alerts, logo, GSTIN and billing address.</li>
        <li>Staff details you add: name, phone number and branch.</li>
        <li>Customer details you add or that customers give on the rating page: name, mobile number, star rating and feedback message.</li>
        <li>Google Business Profile data, once you connect it: your locations, reviews and replies (see the Google section below).</li>
        <li>Billing records: plan, payment status and invoices. Card, UPI and bank details are handled by Cashfree Payments; we never see or store them.</li>
        <li>Technical data: IP address, browser type and logs needed to keep the service secure and working.</li>
      </ul>

      <h2>How we use it</h2>
      <ul>
        <li>To run the service: send review requests and alerts, sync and reply to Google reviews, write AI reply drafts, and build reports.</li>
        <li>To bill you and issue GST invoices.</li>
        <li>To keep the service secure, prevent abuse and fix problems.</li>
        <li>To contact you about your account, including service and billing messages.</li>
      </ul>
      <p>We do not sell personal data and do not use customer data to advertise to anyone.</p>

      <h2>Google user data</h2>
      <p>
        When you connect your Google account, we ask for permission to manage your Business Profile so we can read your
        locations and reviews and post the replies you approve (or that you set to post automatically). Sign-in with Google
        shares your name and email address only.
      </p>
      <p>
        {c.brand}&rsquo;s use and transfer of information received from Google APIs follows the{' '}
        <a href="https://developers.google.com/terms/api-services-user-data-policy" target="_blank" rel="noreferrer">
          Google API Services User Data Policy
        </a>
        , including the Limited Use requirements. We use Google data only to provide the features you see in the app; we do
        not use it for advertising, do not sell it, and do not let people read it except with your permission, for security,
        or where the law requires. Review text may be sent to our AI provider only to write reply drafts and labels for you,
        and is not used to train general AI models. You can disconnect Google at any time in the app or from your Google
        account&rsquo;s security settings.
      </p>

      <h2>Who we share data with</h2>
      <p>Only with service providers that help us run {c.brand}, under contracts that limit their use of it:</p>
      <ul>
        <li>Amazon Web Services (hosting and database, Mumbai region, India).</li>
        <li>Cloudflare (website delivery and security).</li>
        <li>Meta / WhatsApp and MSG91 (sending WhatsApp and SMS messages).</li>
        <li>Cashfree Payments (payments).</li>
        <li>Our AI provider (writing reply drafts, labels and monthly summaries).</li>
        <li>Google (Business Profile and sign-in, when you connect them).</li>
      </ul>
      <p>We may also share information if the law requires it or to protect the rights and safety of our users.</p>

      <h2>How long we keep it</h2>
      <ul>
        <li>Account and business data: while your account is open, then deleted within 90 days of closing it.</li>
        <li>Invoices and billing records: as long as Indian tax law requires (normally 8 years).</li>
        <li>Customer details and feedback: while the business&rsquo;s account is open, or until the business deletes them.</li>
        <li>Security logs: up to 90 days.</li>
      </ul>

      <h2>Security</h2>
      <p>
        Data is encrypted in transit (HTTPS) and stored in AWS in India. Google access tokens are encrypted at rest,
        passwords are hashed, and access to production systems is limited to the people who run the service.
      </p>

      <h2>Your choices and rights</h2>
      <p>
        You can see and change most of your data in the app. You can ask us to access, correct or delete your personal data,
        or withdraw consent, by writing to <a href={`mailto:${c.privacyEmail}`}>{c.privacyEmail}</a>. If you are a customer
        of a business that uses {c.brand}, please contact that business first; we will help them handle your request.
        We reply within 30 days.
      </p>

      <h2>Cookies and site statistics</h2>
      <p>
        We use only the cookies needed to keep you signed in and to protect sign-in with Google. Your light or dark theme
        choice is saved in your browser. We do not use advertising or tracking cookies.
      </p>
      <p>
        To understand how people find and use {c.brand}, we count page views and clicks on our own buttons. Each browser gets
        a random ID kept in its local storage. We record the page, the button, the website or campaign that sent you, your
        device type and country. We don’t record names, numbers or anything you type, and we don’t share these numbers with anyone.
      </p>

      <h2>Children</h2>
      <p>{c.brand} is a business tool and is not meant for anyone under 18.</p>

      <h2>Grievance Officer</h2>
      <p>
        {c.grievanceOfficer}, {c.address}. Email <a href={`mailto:${c.privacyEmail}`}>{c.privacyEmail}</a>. We acknowledge
        complaints within 48 hours and aim to resolve them within 30 days.
      </p>

      <h2>Changes</h2>
      <p>
        If we change this policy in a way that matters, we will tell account owners by email or in the app before the change
        takes effect. The date at the top shows the latest version.
      </p>
    </LegalLayout>
  );
}
