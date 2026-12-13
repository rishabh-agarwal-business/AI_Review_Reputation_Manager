import type { NextConfig } from 'next';
import path from 'node:path';

// The browser only ever talks to this origin; /api/* is proxied to the NestJS API so auth
// cookies are first-party and no CORS is needed.
const API_ORIGIN = process.env.API_ORIGIN ?? 'http://localhost:4000';
const dev = process.env.NODE_ENV !== 'production';

/**
 * Content Security Policy. Scripts and connections: this site, Cashfree Checkout and Cloudflare's analytics beacon.
 * 'unsafe-inline' for scripts covers Next's inline bootstrap and the no-flash theme script (no third-party inline code).
 * Images allow any https source: business logos and Google reviewer photos.
 */
const CSP = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ''} https://sdk.cashfree.com https://static.cloudflareinsights.com`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  `connect-src 'self' https://*.cashfree.com https://cloudflareinsights.com${dev ? ' ws: http://localhost:*' : ''}`,
  'frame-src https://*.cashfree.com',
  "frame-ancestors 'none'",
  "base-uri 'self'",
  // Cashfree's checkout may post a form to its own pages to approve the payment mandate.
  "form-action 'self' https://*.cashfree.com",
  "object-src 'none'",
  ...(dev ? [] : ['upgrade-insecure-requests']),
].join('; ');

const SECURITY_HEADERS = [
  { key: 'Content-Security-Policy', value: CSP },
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains; preload' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=(self "https://sdk.cashfree.com" "https://payments.cashfree.com" "https://sandbox.cashfree.com" "https://api.cashfree.com")' },
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin-allow-popups' },
];

const config: NextConfig = {
  output: 'standalone',
  // Monorepo: trace workspace packages from the repo root into the standalone bundle.
  outputFileTracingRoot: path.join(__dirname, '../../'),
  poweredByHeader: false,
  reactStrictMode: true,
  compress: true,
  transpilePackages: ['@platform/shared'],
  // Inline the (small, Tailwind) stylesheet into each page: no render-blocking CSS request before first paint.
  experimental: { inlineCss: true },
  async rewrites() {
    return [{ source: '/api/:path*', destination: `${API_ORIGIN}/api/:path*` }];
  },
  async headers() {
    return [
      { source: '/:path*', headers: SECURITY_HEADERS },
      // Fonts and hashed build files never change: cache them for a year.
      { source: '/_next/static/:path*', headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }] },
    ];
  },
};

export default config;
