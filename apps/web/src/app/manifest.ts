import type { MetadataRoute } from 'next';

/** Lets owners add the dashboard to their phone's home screen like an app. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Rating Badhao',
    short_name: 'Rating Badhao',
    description: 'More Google reviews, every one answered.',
    start_url: '/dashboard',
    display: 'standalone',
    background_color: '#f5f6fb',
    theme_color: '#4f46e5',
    icons: [{ src: '/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' }],
  };
}
