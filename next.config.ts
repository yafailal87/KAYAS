import type { NextConfig } from 'next';
import createNextIntlPlugin from 'next-intl/plugin';

const withNextIntl = createNextIntlPlugin('./src/i18n/request.ts');

const nextConfig: NextConfig = {
  // A second build directory for the e2e run, so building never touches the one a running dev server uses.
  distDir: process.env.NEXT_DIST_DIR ?? '.next',
  // Old driver workers cache dev chunks by URL. Give localhost fresh asset URLs on the first reload during the worker upgrade.
  deploymentId: process.env.NODE_ENV === 'development' ? 'kayas-local-v3' : undefined,
  poweredByHeader: false,
  devIndicators: false,
  reactStrictMode: true,
  outputFileTracingIncludes: {
    '/api/health/ready': ['./db/migrations/meta/_journal.json'],
    '/*': ['./src/modules/platform-security/data/common-passwords.txt'],
  },
  experimental: {
    // The synced workspace can create duplicate files in Turbopack's dev cache and prevent a restart.
    turbopackFileSystemCacheForDev: false,
    // Cached driver pages must hydrate without the development server's debug WebSocket.
    reactDebugChannel: false,
    // A Server Function accepts BL scans and invoice photos up to 8 MB.
    serverActions: { bodySizeLimit: '9mb' },
  },
  // Stop `next dev` from injecting its agent-rules block into CLAUDE.md/AGENTS.md.
  agentRules: false,
  // `next dev` prints every Server Function call with its arguments; never let that reach a terminal or a log file.
  logging: { serverFunctions: false },
  // Static assets bypass src/proxy.ts; give them the fixed hardening headers too.
  async headers() {
    return [
      {
        source: '/_next/static/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'same-origin' },
          { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
        ],
      },
    ];
  },
};

export default withNextIntl(nextConfig);
