import path from 'node:path';
import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // Standalone output is required for the self-hosted Docker deploy; Vercel
  // manages its own output tracing and this must stay off during Vercel builds.
  ...(process.env.VERCEL
    ? {}
    : { output: 'standalone', outputFileTracingRoot: path.join(__dirname, '../../') }),
  // tsc runs locally before every commit; skip the redundant Vercel check
  // (otplib v12 / qrcode types cause the checker to hang on build machines)
  typescript: { ignoreBuildErrors: true },
  reactStrictMode: true,
  poweredByHeader: false,
  productionBrowserSourceMaps: false,

  serverExternalPackages: ['@react-pdf/renderer', 'occt-import-js', 'pcb-stackup'],

  experimental: {
    optimizePackageImports: [
      'lucide-react',
      '@radix-ui/react-icons',
      'date-fns',
      '@tanstack/react-query',
    ],
    serverActions: {
      bodySizeLimit: '5mb',
    },
  },

  images: {
    formats: ['image/avif', 'image/webp'],
    remotePatterns: [],
  },

  async headers() {
    return [
      {
        source: '/branding/:path*',
        headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }],
      },
      {
        source: '/icons/:path*',
        headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }],
      },
    ];
  },

  transpilePackages: [
    '@rapidcircuitry/gst',
    '@rapidcircuitry/ui',
    '@rapidcircuitry/company-config',
  ],

  // Next.js 16: Turbopack is on by default. Empty config opts in explicitly
  // and suppresses the "has webpack config but no turbopack config" error.
  turbopack: {},

  // Kept for `next build --webpack` mode; Turbopack ignores this block.
  webpack(config) {
    config.resolve.extensionAlias = {
      '.js': ['.ts', '.tsx', '.js'],
      '.mjs': ['.mts', '.mjs'],
      '.cjs': ['.cts', '.cjs'],
    };
    return config;
  },
};

export default nextConfig;
