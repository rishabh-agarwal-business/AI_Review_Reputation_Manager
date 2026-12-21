import type { MetadataRoute } from 'next';

/** Lets owners add the dashboard to their phone's home screen like an app. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Rating Badhao',
    short_name: 'Rating Badhao',
    description: 'More Google reviews, every one answered.',
    start_url: '/dashboard',
    display: 'standalone',
    background_color: '#f7f6f2',
    theme_color: '#17172b',
    icons: [{ src: '/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' }],
  };
}
