/**
 * Business details shown on the legal, contact and pricing pages.
 * Google, Meta and Razorpay check these during verification: keep them identical to your GST/PAN records.
 */
export const COMPANY = {
  brand: 'Rating Badhao',
  /** Legal name of the business that runs Rating Badhao, exactly as on GST/PAN. */
  legalName: 'Rishabh Agarwal (sole proprietor), trading as Rating Badhao',
  /** Full postal address as on GST registration. Add street and PIN before launch. */
  address: 'Rudrapur, Udham Singh Nagar, Uttarakhand, India',
  /** Leave empty to hide. Razorpay asks for a phone number on the contact page. */
  phone: '' as string,
  gstin: '' as string,
  /** The one address for help, billing, refunds and privacy requests. */
  supportEmail: 'support@ratingbadhao.in',
  billingEmail: 'support@ratingbadhao.in',
  privacyEmail: 'support@ratingbadhao.in',
  /** Grievance Officer under India's IT Rules and the DPDP Act. */
  grievanceOfficer: 'Rishabh Agarwal',
  website: 'https://ratingbadhao.in',
  /** Courts with jurisdiction in the Terms. */
  jurisdiction: 'Udham Singh Nagar, Uttarakhand',
  lastUpdated: '30 November 2026',
} as const;
