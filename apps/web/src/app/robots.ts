import type { MetadataRoute } from 'next';
import { COMPANY } from '@/lib/company';

/** Public marketing and legal pages are indexed; the app, customer review links and staff links are not. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        disallow: ['/dashboard', '/admin', '/onboarding', '/r/', '/s/', '/api/', '/reset-password', '/forgot-password'],
      },
    ],
    sitemap: `${COMPANY.website}/sitemap.xml`,
    host: COMPANY.website,
  };
}
