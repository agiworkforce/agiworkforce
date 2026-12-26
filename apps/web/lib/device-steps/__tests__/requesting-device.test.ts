import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { NextRequest } from 'next/server';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';

vi.mock('server-only', () => ({}));

const credentialLink = vi.hoisted(() => vi.fn());
vi.mock('@/lib/server/device-credential-link', () => ({
  resolveDeviceCredentialLink: credentialLink,
}));

import { requestComesFromDevice } from '../requesting-device';

const query = vi.fn();
const db = { query } as unknown as DatabaseAdapter;
const request = {} as NextRequest;
const DESKTOP = { userId: 'user-1', surface: 'desktop' as const, installId: 'install-1' };

beforeEach(() => {
  vi.clearAllMocks();
  query.mockResolvedValue([{ registered: 1 }]);
  credentialLink.mockResolvedValue({ credentialFamilyId: null, identitySessionId: 'sess-mac' });
});

describe('whether a request comes from the device it names', () => {
  it('asks for the install of that surface, so another surface with the same id proves nothing', async () => {
    await expect(requestComesFromDevice(db, request, DESKTOP)).resolves.toBe(true);

    const [sql, params] = query.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain('surface = $2');
    expect(params).toEqual(['user-1', 'desktop', 'install-1', 'sess-mac', null]);
  });

  it('is false for a chat that has no device, and for a request with no sign-in to compare', async () => {
    await expect(requestComesFromDevice(db, request, { ...DESKTOP, surface: null })).resolves.toBe(
      false,
    );
    credentialLink.mockResolvedValue({ credentialFamilyId: null, identitySessionId: null });
    await expect(requestComesFromDevice(db, request, DESKTOP)).resolves.toBe(false);
    expect(query).not.toHaveBeenCalled();
  });
});
