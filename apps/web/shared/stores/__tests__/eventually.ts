import { vi } from 'vitest';

const A_STEP_OF_THE_SWITCH_MS = 30_000;

vi.setConfig({ testTimeout: 2 * A_STEP_OF_THE_SWITCH_MS });

/**
 * `vi.waitFor` for the steps of an account switch. Each of them may load modules first, which a busy
 * machine does not do within the usual second. Importing it gives the tests of the file time as well.
 */
export function eventually<T>(check: () => T | Promise<T>): Promise<T> {
  return vi.waitFor(check, { timeout: A_STEP_OF_THE_SWITCH_MS });
}
