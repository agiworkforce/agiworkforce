import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';

export default defineConfig({
  envDir: false,
  resolve: {
    alias: {
      'webextension-polyfill': fileURLToPath(
        new URL('./__tests__/webextension-polyfill.mock.ts', import.meta.url),
      ),
    },
  },
  test: {
    globals: true,
    environment: 'jsdom',
    environmentOptions: {
      jsdom: {
        url: 'https://acme.myworkdayjobs.com/en-US/careers',
      },
    },
    include: ['__tests__/**/*.test.ts'],
    setupFiles: ['./__tests__/setup.ts'],
    restoreMocks: true,
    // Many files load the whole worker or side panel from source, some in their preparation. These
    // limits end a test that hangs; they do not measure how busy the machine is.
    testTimeout: 20_000,
    hookTimeout: 60_000,
  },
});
