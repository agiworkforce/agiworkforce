import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    name: 'tools/improvement-runner',
    include: ['__tests__/**/*.test.ts'],
    // Each test drives real git repositories and child processes.
    testTimeout: 60_000,
    hookTimeout: 60_000,
  },
});
