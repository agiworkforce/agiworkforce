import { readFileSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { productFactValues } from '../product-facts';

const FIXTURE = path.resolve(import.meta.dirname, '../product-facts.eval.json');

describe('the product facts the eval harness renders', () => {
  it('equal what the registries give the chat route today', () => {
    const { connectorAccess: _access, ...live } = productFactValues({
      settingsGuidance: 'web',
      connectorAccess: 'granted',
    });
    // When this fails, a registry changed: write the live value to the fixture.
    expect(JSON.parse(readFileSync(FIXTURE, 'utf8'))).toEqual(live);
  });
});
