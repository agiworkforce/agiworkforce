import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { NextConfig } from 'next';
import bundleAnalyzer from '@next/bundle-analyzer';
import { withBotId } from 'botid/next/config';
import { withWorkflow } from 'workflow/next';
import { withSentryConfig } from '@sentry/nextjs/config';
import { API_HOST_REWRITE_ROUTES } from './lib/api-host-route-contract';
import {
  BOT_PROTECTION_MODES,
  BOT_PROTECTION_PUBLIC_ENV_VAR,
  resolveBotProtectionMode,
} from './lib/security/bot-protection';
import { isPlatformHosted } from './lib/server/hosting';
import { NEWEST_MIGRATION_ENV_VAR, newestMigrationIn } from './lib/server/newest-migration';
import { builtWebVersion } from './lib/feedback/web-version';
import { writeRouteIsolationCounts } from './lib/legal/route-isolation-counts';

const configDir = path.dirname(fileURLToPath(import.meta.url));
const workspaceRoot = path.resolve(configDir, '../..');

const STANDALONE_ENV_VAR = 'AGI_WEB_STANDALONE';
const STANDALONE_ENABLED_VALUE = '1';
const STANDALONE_OUTPUT = 'standalone';

const standaloneEnabled = process.env[STANDALONE_ENV_VAR]?.trim() === STANDALONE_ENABLED_VALUE;

const standaloneOutput = standaloneEnabled ? ({ output: STANDALONE_OUTPUT } as const) : {};

const DIST_DIR_ENV_VAR = 'AGI_NEXT_DIST_DIR';
const distDirOverride = process.env[DIST_DIR_ENV_VAR]?.trim();
const distDir = distDirOverride ? { distDir: distDirOverride } : {};

// A tab opened on an older deployment reloads when it meets this id changed, instead of asking for
// page parts that are gone. The platform's own id wins. Unset, as in a local build, Next has none.
const BUILD_MARK_ENV_VAR = 'AGI_BUILD_MARK';
const buildMark = process.env[BUILD_MARK_ENV_VAR]?.trim();
const deployment =
  buildMark && !process.env['NEXT_DEPLOYMENT_ID'] ? { deploymentId: buildMark } : {};

const TRACED_ROUTE_GLOB = '/**';
const OPEN_SOURCE_ROUTE = '/legal/open-source';

const TRACED_RUNTIME_FILES = [
  './assets/og/**',
  '../../.agents/skills/**',
  '../../skills-lock.json',
  '../../node_modules/.pnpm/argon2@*/node_modules/argon2/prebuilds/**',
];

const TRACED_STANDALONE_FILES = ['../../node_modules/.pnpm/pg@*/node_modules/pg/**'];

const UNTRACED_TEST_FILES = [
  './**/__tests__/**',
  './**/__fixtures__/**',
  './**/__mocks__/**',
  './**/*.test.*',
  './**/*.spec.*',
  './e2e/**',
  './test/**',
  './tests/**',
  './vitest.config.ts',
  './playwright.config.ts',
];

const botProtectionMode = resolveBotProtectionMode(process.env, isPlatformHosted(process.env));
const botProtectionEnabled = botProtectionMode === BOT_PROTECTION_MODES.platform;

const webVersion = builtWebVersion(process.env);

const nextConfig: NextConfig = {
  env: {
    ...(webVersion ? { NEXT_PUBLIC_APP_VERSION: webVersion } : {}),
    [NEWEST_MIGRATION_ENV_VAR]: newestMigrationIn(path.join(configDir, 'db/neon')),
    ...(process.env.NODE_ENV === 'development'
      ? { [BOT_PROTECTION_PUBLIC_ENV_VAR]: botProtectionMode }
      : {}),
  },
  ...standaloneOutput,
  ...distDir,
  ...deployment,
  devIndicators: false,
  poweredByHeader: false,
  outputFileTracingRoot: workspaceRoot,
  turbopack: {
    root: workspaceRoot,
    resolveAlias: {
      'node:async_hooks': {
        browser: './shared/lib/async-hooks-stub.ts',
      },
    },
  },
  outputFileTracingIncludes: {
    [TRACED_ROUTE_GLOB]: standaloneEnabled
      ? [...TRACED_RUNTIME_FILES, ...TRACED_STANDALONE_FILES]
      : TRACED_RUNTIME_FILES,
    [OPEN_SOURCE_ROUTE]: ['./public/legal/third-party-notices.json'],
  },
  outputFileTracingExcludes: {
    [TRACED_ROUTE_GLOB]: UNTRACED_TEST_FILES,
  },
  typescript: {
    ignoreBuildErrors: false,
    tsconfigPath: 'tsconfig.build.json',
  },
  serverExternalPackages: [
    'undici',
    'pdfjs-dist',
    '@opentelemetry/api',
    '@opentelemetry/exporter-trace-otlp-http',
    '@opentelemetry/resources',
    '@opentelemetry/sdk-node',
    '@opentelemetry/sdk-trace-base',
  ],
  experimental: {
    turbopackFileSystemCacheForBuild: false,
    turbopackFileSystemCacheForDev: false,
    optimizePackageImports: [
      'lucide-react',
      'date-fns',
      'framer-motion',
      '@radix-ui/react-dialog',
      '@radix-ui/react-dropdown-menu',
      '@radix-ui/react-popover',
      'sonner',
      'react-markdown',
      '@radix-ui/react-accordion',
      '@radix-ui/react-tabs',
      '@radix-ui/react-scroll-area',
      '@radix-ui/react-select',
      '@radix-ui/react-tooltip',
      'class-variance-authority',
    ],
  },
  async rewrites() {
    const apiHost = [{ type: 'host' as const, value: 'api.agiworkforce.com' }];
    return [
      ...API_HOST_REWRITE_ROUTES.map(({ source, destination }) => ({
        source,
        destination,
        has: apiHost,
      })),
      { source: '/docs.md', destination: '/docs-markdown' },
      { source: '/docs/:path([a-z0-9/-]+)\\.md', destination: '/docs-markdown/:path' },
    ];
  },

  async redirects() {
    return [
      {
        source: '/:path*',
        has: [{ type: 'host' as const, value: 'chat.agiworkforce.com' }],
        destination: 'https://agiworkforce.com/:path*',
        permanent: true,
      },
      { source: '/cowork', destination: '/agi-work', permanent: true },
      { source: '/chats', destination: '/chat', permanent: false },
      { source: '/chat-multi', destination: '/chat', permanent: false },
      { source: '/projects', destination: '/chat/projects', permanent: false },
      { source: '/projects/:id', destination: '/chat/projects/:id', permanent: false },
      { source: '/library', destination: '/chat/library', permanent: false },
      { source: '/schedules', destination: '/chat/schedules', permanent: false },
      { source: '/sites', destination: '/chat/sites', permanent: false },
      { source: '/sites/:token', destination: '/chat/sites/:token', permanent: false },
      { source: '/customize', destination: '/chat/customize', permanent: false },

      { source: '/terms-of-service', destination: '/terms', permanent: true },
      { source: '/privacy-policy', destination: '/privacy', permanent: true },
      { source: '/cookie-policy', destination: '/cookies', permanent: true },
      { source: '/aup', destination: '/acceptable-use', permanent: true },
      { source: '/acceptable-use-policy', destination: '/acceptable-use', permanent: true },

      { source: '/register', destination: '/signup', permanent: true },
      { source: '/sign-up', destination: '/signup', permanent: true },
      { source: '/sign-in', destination: '/login', permanent: true },
      { source: '/auth/login', destination: '/login', permanent: true },
      { source: '/forgot-password', destination: '/login', permanent: true },
      { source: '/downloads', destination: '/download', permanent: true },
      { source: '/documentation', destination: '/docs', permanent: true },
      { source: '/api-reference', destination: '/api-docs', permanent: true },
      { source: '/marketplace', destination: '/apps', permanent: true },
      { source: '/features/ai-skills', destination: '/skills', permanent: true },
      {
        source: '/use-cases/consulting-businesses',
        destination: '/use-cases/consulting',
        permanent: true,
      },
      {
        source: '/use-cases/it-service-providers',
        destination: '/use-cases/it-providers',
        permanent: true,
      },
      { source: '/user', destination: '/settings', permanent: false },
      { source: '/settings/skills', destination: '/skills', permanent: false },
      { source: '/connectors/new', destination: '/connectors', permanent: false },
      { source: '/resources', destination: '/help', permanent: true },
      { source: '/ai-skills', destination: '/skills', permanent: true },
      { source: '/changelog', destination: '/release-notes', permanent: true },
      { source: '/solutions', destination: '/use-cases', permanent: true },
      { source: '/business', destination: '/teams', permanent: true },
      { source: '/features/plugins', destination: '/plugins', permanent: true },
      { source: '/community', destination: '/contact', permanent: true },
    ];
  },

  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          {
            key: 'X-DNS-Prefetch-Control',
            value: 'off',
          },
          {
            key: 'Strict-Transport-Security',
            value: 'max-age=63072000; includeSubDomains; preload',
          },
          {
            key: 'X-Frame-Options',
            value: 'DENY',
          },
          {
            key: 'X-Content-Type-Options',
            value: 'nosniff',
          },
          {
            key: 'X-XSS-Protection',
            value: '1; mode=block',
          },
          {
            key: 'Referrer-Policy',
            value: 'origin-when-cross-origin',
          },
          {
            key: 'Permissions-Policy',
            value:
              'camera=(), microphone=(self), geolocation=(), interest-cohort=(), payment=(), usb=(), xr-spatial-tracking=(), picture-in-picture=(), encrypted-media=()',
          },
          {
            key: 'Cross-Origin-Opener-Policy',
            value: 'same-origin',
          },
          {
            key: 'Cross-Origin-Resource-Policy',
            value: 'same-origin',
          },
          {
            key: 'Cross-Origin-Embedder-Policy',
            value: 'credentialless',
          },
        ],
      },
      {
        source: '/api/cron/:path*',
        headers: [{ key: 'Cache-Control', value: 'private, no-store' }],
      },
      {
        source: '/api/files/:id',
        has: [{ type: 'query', key: 'preview', value: 'pdf' }],
        headers: [{ key: 'X-Frame-Options', value: 'SAMEORIGIN' }],
      },
      {
        source: '/install.sh',
        headers: [
          { key: 'Content-Type', value: 'text/plain; charset=utf-8' },
          { key: 'Cache-Control', value: 'public, max-age=300' },
        ],
      },
    ];
  },
};

const withBundleAnalyzer = bundleAnalyzer({
  enabled: process.env['ANALYZE'] === 'true',
});

const withOptionalBotId = (config: NextConfig): NextConfig =>
  botProtectionEnabled ? withBotId(config) : config;

// Source maps are what turns a production stack trace into a source line, and
// they are useless without the release tag `lib/sentry-shared.ts` puts on every
// event: Sentry matches maps to a release, so an untagged event matches none.
// Uploading needs credentials this repository does not hold, so the wrapper is
// skipped entirely unless all three are present, rather than left to fail the
// build on a deploy that has none.
const sentryUpload =
  process.env['SENTRY_AUTH_TOKEN'] && process.env['SENTRY_ORG'] && process.env['SENTRY_PROJECT']
    ? {
        authToken: process.env['SENTRY_AUTH_TOKEN'],
        org: process.env['SENTRY_ORG'],
        project: process.env['SENTRY_PROJECT'],
      }
    : null;

const withOptionalSentry = (config: NextConfig): NextConfig =>
  sentryUpload
    ? withSentryConfig(config, {
        ...sentryUpload,
        silent: true,
        telemetry: false,
        webpack: { treeshake: { removeDebugLogging: true } },
        widenClientFileUpload: true,
        // The maps go to Sentry, never to a browser: serving them publishes the
        // unminified application.
        sourcemaps: { deleteSourcemapsAfterUpload: true },
      })
    : config;

// Applied inside withWorkflow, not around it: withWorkflow returns a phase
// function rather than a config object, which withSentryConfig cannot take.
const workflowConfig = withWorkflow(
  withOptionalSentry(withOptionalBotId(withBundleAnalyzer(nextConfig))),
);

export default function config(phase: string, context: { defaultConfig: NextConfig }) {
  writeRouteIsolationCounts(phase, configDir);
  return workflowConfig(phase, context);
}
