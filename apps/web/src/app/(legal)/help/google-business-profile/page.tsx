import type { Metadata } from 'next';
import Link from 'next/link';
import { LegalLayout } from '@/components/LegalLayout';

export const metadata: Metadata = {
  title: 'How to put your business on Google Maps',
  description: 'Step-by-step help to create and verify a free Google Business Profile for your shop, clinic or salon.',
  alternates: { canonical: '/help/google-business-profile' },
};

export default function GoogleBusinessHelp() {
  return (
    <LegalLayout
      title="How to put your business on Google Maps"
      intro="A Google Business Profile is free. It puts your shop on Google Maps and Search, and it is where your customers leave reviews. It takes about 15 minutes, then Google checks it."
    >
      <h2>Before you start</h2>
      <ul>
        <li>Your phone, with the Gmail you will keep using for the business. Write it down; you will need it later.</li>
        <li>Your shop’s name exactly as it is on your signboard or bill. Don’t add extra words like “best” or the city.</li>
        <li>A proof of business, like your GST certificate, shop licence, or a bill with the shop’s name and address.</li>
        <li>Google only lists businesses that meet customers in person: a shop or clinic people visit, or a service where you go to the customer.</li>
      </ul>

      <h2>Step 1: Check you’re not already on Google</h2>
      <p>
        Search your shop’s name and city on Google Maps. If it already shows up, don’t make a new one. Open it and tap <strong>Claim this
        business</strong> or <strong>Own this business?</strong>, then follow the steps from Step 4.
      </p>

      <h2>Step 2: Create the profile</h2>
      <ol>
        <li>
          Open <a href="https://business.google.com/create" target="_blank" rel="noopener noreferrer">business.google.com/create</a> and sign
          in with your business Gmail.
        </li>
        <li>Type your business name and pick the closest category, for example “Dentist”, “Beauty salon” or “Restaurant”.</li>
        <li>
          Choose <strong>Yes</strong> for a place customers can visit, and put the pin exactly on your shop. If you only visit customers
          (like a plumber or a car-wash at home), choose the areas you serve instead.
        </li>
        <li>Add your phone number and website (skip the website if you don’t have one).</li>
      </ol>

      <h2>Step 3: Add the basics</h2>
      <ul>
        <li>Opening hours, including lunch breaks and holidays.</li>
        <li>A few clear photos: the signboard, the shop from outside, and inside.</li>
        <li>A short description of what you do, in simple words.</li>
      </ul>

      <h2>Step 4: Verify with Google</h2>
      <p>Google needs to check that your business is real. It shows you which way to verify; most shops in India are asked for a short video:</p>
      <ul>
        <li>Start outside so your signboard and the street are seen.</li>
        <li>Walk inside and show where you work: the counter, equipment, or products.</li>
        <li>Show your proof of business, like the GST certificate or shop licence.</li>
        <li>Record it in one go, without editing.</li>
      </ul>
      <p>
        Sometimes Google offers a phone call, SMS or email code instead. Google usually reviews it within a few days. When it’s done, your
        profile shows <strong>Verified</strong>.
      </p>

      <h2>Step 5: Connect it to Rating Badhao</h2>
      <ul>
        <li>
          When you sign up on Rating Badhao, use <strong>Find your business on Google Maps</strong> to pick your shop. This adds your
          review link and the Directions button for you.
        </li>
        <li>
          Already signed up? Search your shop on Google, tap <strong>Ask for reviews</strong> (or <strong>Get more reviews</strong>), copy
          the link, and paste it under <strong>Branches → Edit</strong>.
        </li>
      </ul>

      <h2>Things that get a profile suspended</h2>
      <ul>
        <li>Keywords or the city in the business name.</li>
        <li>A home address shown publicly when customers don’t come there.</li>
        <li>Two profiles for the same shop.</li>
        <li>Buying reviews, or giving discounts in return for reviews.</li>
      </ul>

      <p>
        Stuck? <Link href="/contact">Contact us</Link> and we’ll help you set it up.
      </p>
    </LegalLayout>
  );
}
