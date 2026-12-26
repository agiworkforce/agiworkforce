import { fileURLToPath } from 'node:url';

import { defineConfig } from 'vitest/config';

const WEB = fileURLToPath(new URL('../../../apps/web/', import.meta.url));
const HERE = fileURLToPath(new URL('./', import.meta.url));

// The paid run, on its own and never in a suite; intake.eval.ts says how to start it.
export default defineConfig({
  root: WEB,
  server: { fs: { allow: [fileURLToPath(new URL('../../../', import.meta.url))] } },
  test: {
    name: 'tools/evals/improvement',
    dir: HERE,
    include: [`${HERE}*.eval.ts`],
    environment: 'node',
    testTimeout: 120_000,
    hookTimeout: 60_000,
  },
  resolve: {
    alias: {
      '@shared': `${WEB}shared`,
      '@features': `${WEB}features`,
      '@': WEB.replace(/\/$/u, ''),
      'server-only': `${HERE}server-only.ts`,
    },
  },
});
