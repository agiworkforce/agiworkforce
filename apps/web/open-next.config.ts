import { defineCloudflareConfig, type OpenNextConfig } from '@opennextjs/cloudflare';

const config: OpenNextConfig = {
  ...defineCloudflareConfig(),
  // `pnpm notices` is what the Vercel `build` script runs before `next build`. The dedupe step
  // collapses the per-route copies Turbopack emits; see cloudflare/dedupe-turbopack-chunks.mjs.
  buildCommand: 'pnpm notices && next build && node cloudflare/dedupe-turbopack-chunks.mjs',
};

export default config;
