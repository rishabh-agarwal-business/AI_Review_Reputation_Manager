import type { NextConfig } from 'next';

// The browser only ever talks to this origin; /api/* is proxied to the NestJS API so auth
// cookies are first-party and no CORS is needed.
const API_ORIGIN = process.env.API_ORIGIN ?? 'http://localhost:4000';

const config: NextConfig = {
  output: 'standalone',
  transpilePackages: ['@platform/shared'],
  async rewrites() {
    return [{ source: '/api/:path*', destination: `${API_ORIGIN}/api/:path*` }];
  },
};

export default config;
