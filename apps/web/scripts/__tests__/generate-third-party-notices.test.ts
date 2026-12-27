// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { generate } from '../generate-third-party-notices.mjs';

describe('generate-third-party-notices', () => {
  it('lists the web app packages and the upstream source its own code holds', () => {
    const { notices } = generate();

    expect(notices.packages.length).toBeGreaterThan(0);
    for (const pkg of notices.packages) {
      expect(pkg.sources).toEqual(['web']);
      expect(['npm', 'derived']).toContain(pkg.ecosystem);
    }
    expect(
      notices.packages.filter((pkg) => pkg.ecosystem === 'derived').map((pkg) => pkg.name),
    ).toEqual(['OpenClaw', 'shadcn/ui', 'T3 Code']);
  });
});
