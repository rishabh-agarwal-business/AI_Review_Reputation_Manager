import '@fontsource/mukta/400.css';
import '@fontsource/mukta/600.css';
import '@fontsource/mukta/700.css';
import './globals.css';
import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { themeInitScript } from '@/components/ThemeToggle';
import { Tracker } from '@/components/Tracker';

export const metadata: Metadata = {
  title: { default: 'Rating Badhao', template: '%s · Rating Badhao' },
  description: 'Get more 5-star Google reviews over WhatsApp, reply to every review with AI in your voice, and hear about bad reviews in minutes.',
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
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body>
        {children}
        <Tracker />
      </body>
    </html>
  );
}
