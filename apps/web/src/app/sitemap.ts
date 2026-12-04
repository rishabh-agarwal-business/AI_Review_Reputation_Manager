import type { MetadataRoute } from 'next';
import { COMPANY } from '@/lib/company';

export default function sitemap(): MetadataRoute.Sitemap {
  const pages: [string, number, MetadataRoute.Sitemap[number]['changeFrequency']][] = [
    ['', 1, 'weekly'],
    ['/signup', 0.8, 'monthly'],
    ['/login', 0.5, 'monthly'],
    ['/contact', 0.5, 'yearly'],
    ['/privacy', 0.3, 'yearly'],
    ['/terms', 0.3, 'yearly'],
    ['/refund-policy', 0.3, 'yearly'],
    ['/help/google-business-profile', 0.5, 'monthly'],
  ];
  return pages.map(([path, priority, changeFrequency]) => ({ url: `${COMPANY.website}${path}`, lastModified: new Date(), changeFrequency, priority }));
}
