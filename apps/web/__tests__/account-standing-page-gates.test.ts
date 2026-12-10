// @vitest-environment node

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const SERVER_CHECK = 'await refusedAccountScreen(userId)';
const LATER_STEPS = ['await requireCurrentTermsAcceptance(', 'await requireAdultEligibility('];

const PRODUCT_ENTRY_POINTS = [
  'app/chat/layout.tsx',
  'app/code/layout.tsx',
  'app/quick-ask/layout.tsx',
  'app/workspace/layout.tsx',
  'app/tasks/layout.tsx',
  'app/admin/layout.tsx',
  'app/welcome/page.tsx',
];

function source(file: string): string {
  return readFileSync(join(process.cwd(), file), 'utf8');
}

describe('which signed-in areas show a refused account its notice first', () => {
  it.each(PRODUCT_ENTRY_POINTS)('%s answers with the notice before any other step', (file) => {
    const text = source(file);
    const check = text.indexOf(SERVER_CHECK);
    expect(check).toBeGreaterThan(-1);
    for (const step of LATER_STEPS) {
      const at = text.indexOf(step);
      if (at > -1) expect(check).toBeLessThan(at);
    }
  });

  it('every product page, settings and billing included, sits behind the client gate', () => {
    const providers = source('app/ProductRuntimeProviders.tsx');
    const gate = providers.indexOf('<AccountStandingGate>');
    expect(gate).toBeGreaterThan(-1);
    expect(providers.indexOf('<AppRuntimeMounts />')).toBeGreaterThan(gate);
    expect(providers.indexOf('</AccountStandingGate>')).toBeGreaterThan(
      providers.indexOf('<SettingsModalProvider>'),
    );
  });
});
