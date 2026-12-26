import { globSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const APP_ROOT = resolve(import.meta.dirname, '..');

describe('error screens', () => {
  it('try again by asking the server again, which `reset` does not do', () => {
    const screens = globSync('**/error.tsx', { cwd: APP_ROOT });
    expect(screens.length).toBeGreaterThan(5);

    const withoutRefetch = screens.filter((screen) =>
      /\breset\b/.test(readFileSync(resolve(APP_ROOT, screen), 'utf8')),
    );
    expect(withoutRefetch).toEqual([]);
  });
});
