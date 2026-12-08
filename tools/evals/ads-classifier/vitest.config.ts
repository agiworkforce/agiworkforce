import { defineConfig } from 'vitest/config';

// Runs this suite on its own: `pnpm exec vitest run --config tools/evals/ads-classifier/vitest.config.ts`.
// The tools/evals project config lists its test globs by hand and does not name this folder.
export default defineConfig({
  test: {
    name: 'tools/evals/ads-classifier',
    include: ['__tests__/**/*.test.ts'],
  },
});
