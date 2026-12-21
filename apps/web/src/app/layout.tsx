import './globals.css';
import localFont from 'next/font/local';
import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { themeInitScript } from '@/components/ThemeToggle';
import { Tracker } from '@/components/Tracker';
import { COMPANY } from '@/lib/company';
import { prefetchScript } from '@/lib/fast';

/**
 * Latin Mukta through next/font: preloaded, self-hosted, and with a size-matched fallback so text
 * doesn't jump when the font arrives (better LCP and no layout shift). SIL Open Font License.
 */
const mukta = localFont({
  src: [
    { path: './fonts/mukta-latin-400-normal.woff2', weight: '400', style: 'normal' },
    { path: './fonts/mukta-latin-600-normal.woff2', weight: '600', style: 'normal' },
    { path: './fonts/mukta-latin-700-normal.woff2', weight: '700', style: 'normal' },
  ],
  variable: '--font-mukta',
  display: 'swap',
  fallback: ['system-ui', 'Arial', 'sans-serif'],
});

const DESCRIPTION =
  'Get more 5-star Google reviews over WhatsApp, reply to every review with AI in English, Hindi or Hinglish, and hear about bad reviews in minutes. For clinics, salons, restaurants and every local business in India.';

export const metadata: Metadata = {
  metadataBase: new URL(COMPANY.website),
  title: { default: 'Rating Badhao: more Google reviews for local businesses', template: '%s | Rating Badhao' },
  description: DESCRIPTION,
  applicationName: 'Rating Badhao',
  keywords: ['Google reviews', 'get more Google reviews', 'review management India', 'WhatsApp review request', 'reply to Google reviews', 'online reputation', 'clinic reviews', 'Rating Badhao'],
  openGraph: {
    type: 'website',
    locale: 'en_IN',
    siteName: 'Rating Badhao',
    url: '/',
    title: 'Rating Badhao: more Google reviews, every one answered',
    description: DESCRIPTION,
  },
  twitter: { card: 'summary_large_image', title: 'Rating Badhao: more Google reviews, every one answered', description: DESCRIPTION },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#1e1b4b' },
    { media: '(prefers-color-scheme: dark)', color: '#0d0f1c' },
  ],
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={mukta.variable} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
        {/* On dashboard pages, starts the account and business requests before the JavaScript arrives. */}
        <script dangerouslySetInnerHTML={{ __html: prefetchScript }} />
      </head>
      <body>
        <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[100] focus:rounded-full focus:bg-brand focus:px-4 focus:py-2 focus:font-semibold focus:text-on-brand">
          Skip to main content
        </a>
        {children}
        <Tracker />
      </body>
    </html>
  );
}
