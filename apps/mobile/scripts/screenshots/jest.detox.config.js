/* eslint-env node */
/* eslint-disable @typescript-eslint/no-require-imports */
module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'detox/runners/jest/testEnvironment',
  testMatch: ['<rootDir>/specs/**/*.spec.ts'],
  globalSetup: 'detox/runners/jest/globalSetup',
  globalTeardown: 'detox/runners/jest/globalTeardown',
  reporters: ['detox/runners/jest/reporter'],
  testTimeout: 120000,
  transform: {
    // Its `isolatedModules` only translates the specs. Checking them here loads the types of the
    // whole app, which no longer fits into the memory of the test process; `typecheck` checks them.
    '^.+\\.tsx?$': ['ts-jest', { tsconfig: '<rootDir>/../../tsconfig.scripts.json' }],
  },
};
