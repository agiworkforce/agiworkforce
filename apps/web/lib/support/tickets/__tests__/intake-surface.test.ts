import { describe, expect, it, vi } from 'vitest';
import type { SupportDiagnostics } from '@agiworkforce/cloud-contracts/support';

vi.mock('server-only', () => ({}));

import { surfaceOfDiagnostics } from '../intake';

const from = (surface: SupportDiagnostics['surface'], platform: string | null = null) =>
  surfaceOfDiagnostics({ surface, platform } as SupportDiagnostics);

describe('the app a form case came from', () => {
  it.each([
    ['web', null, 'web'],
    ['desktop', 'macOS 15', 'desktop'],
    ['mobile', 'iOS 18.2', 'ios'],
    ['mobile', 'Android 15', 'android'],
    ['mobile', null, null],
    ['extension-vscode', null, 'vscode'],
  ] as const)('reads %s on %s as %s', (surface, platform, expected) => {
    expect(from(surface, platform)).toBe(expected);
  });

  it('does not guess without diagnostics', () => {
    expect(surfaceOfDiagnostics(null)).toBeNull();
  });
});
