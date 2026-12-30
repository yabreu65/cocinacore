import type { NextConfig } from 'next';
import { PRIVATE_PDF_REQUEST_MAX_BYTES } from './src/lib/private-pdf/validation';
import { withSentryConfig } from '@sentry/nextjs/config';
import bundleAnalyzer from '@next/bundle-analyzer';

const e2eDistDir = process.env.COCINACORE_E2E_NEXT_DIST_DIR;
if (e2eDistDir && !/^\.next-e2e-[A-Za-z0-9_-]{1,96}$/.test(e2eDistDir)) {
  throw new Error('COCINACORE_E2E_NEXT_DIST_DIR must be a safe isolated output directory.');
}

const nextConfig: NextConfig = {
  output: 'standalone',
  distDir: e2eDistDir ?? '.next',

  // Nginx retains route-specific caps: private PDFs 64 MiB, global PDFs
  // 50 MiB, other requests 2 MiB. Keep authenticated proxy enabled.
  // Its body-clone limit must cover the largest permitted multipart body.
  experimental: {
    proxyClientMaxBodySize: PRIVATE_PDF_REQUEST_MAX_BYTES,
  },

  async headers() {
    const isDev = process.env.NODE_ENV !== 'production';

    const headers = [
      {
        key: 'X-Frame-Options',
        value: 'DENY',
      },
      {
        key: 'X-Content-Type-Options',
        value: 'nosniff',
      },
      {
        key: 'Referrer-Policy',
        value: 'strict-origin-when-cross-origin',
      },
      {
        key: 'Permissions-Policy',
        value: 'camera=(), microphone=(), geolocation=()',
      },
    ];

    // CSP only in production; too restrictive for local dev
    if (!isDev) {
      headers.push({
        key: 'Strict-Transport-Security',
        value: 'max-age=63072000; includeSubDomains; preload',
      });
      headers.push({
        key: 'Content-Security-Policy',
        value:
          "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self' https://generativelanguage.googleapis.com; frame-ancestors 'none';",
      });
      // PC04.2: Report-Only measurement of a stricter script policy without
      // 'unsafe-inline'. Violations are advisory; nothing is blocked. Remove
      // after validating no reports in production and enforce it.
      headers.push({
        key: 'Content-Security-Policy-Report-Only',
        value:
          "default-src 'self'; script-src 'self' 'strict-dynamic' https:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self' https://generativelanguage.googleapis.com; frame-ancestors 'none';",
      });
    }

    return [
      {
        source: '/:path*',
        headers,
      },
      { source: '/cocinacore-sw.js', headers: [{ key: 'Cache-Control', value: 'no-store, max-age=0' }] },
      // Later matching rules override the catch-all CSP for receipt downloads.
      ...(!isDev ? ['/api/billing/receipt/:id', '/api/owner/billing/receipt/:id'].map((source) => ({
        source,
        headers: [{ key: 'Content-Security-Policy', value: "default-src 'none'; frame-ancestors 'none'; sandbox" }],
      })) : []),
    ];
  },
};

const sentryWrapped = withSentryConfig(nextConfig, {
  // For all available options, see:
  // https://docs.sentry.io/platforms/javascript/guides/nextjs/manual-setup/

  org: process.env.SENTRY_ORG,
  project: process.env.SENTRY_PROJECT,

  // Only print logs for uploading source maps in CI
  silent: !process.env.CI,

  // Upload a larger set of source maps for better stack traces
  widenClientFileUpload: true,

  // Hides source maps from generated client bundles
  sourcemaps: {
    deleteSourcemapsAfterUpload: true,
  },

  telemetry: false,
});

// Bundle analyzer wrapper: only active when ANALYZE=true
const withBundleAnalyzer =
  process.env.ANALYZE === 'true'
    ? bundleAnalyzer({ enabled: true })
    : (config: NextConfig) => config;

export default withBundleAnalyzer(sentryWrapped);
