import { beforeEach, describe, expect, it, vi } from 'vitest';

type FlagStoreModule = typeof import('../flag-store');
type SecurityAuditModule = typeof import('@/lib/security-audit');

const store = vi.hoisted(() => ({
  ensureFlagDefinition: vi.fn(),
  getFlagDefinition: vi.fn(),
  upsertFlagOverride: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('../flag-store', async (importOriginal) => ({
  ...(await importOriginal<FlagStoreModule>()),
  ensureFlagDefinition: store.ensureFlagDefinition,
  getFlagDefinition: store.getFlagDefinition,
  upsertFlagOverride: store.upsertFlagOverride,
}));
vi.mock('@/lib/security-audit', async (importOriginal) => ({
  ...(await importOriginal<SecurityAuditModule>()),
  recordAuditEvent: vi.fn(async () => undefined),
}));

import { CLOUD_COMPUTER_FLAG_KEY, cloudComputerFlagDefinition } from '../cloud-computer';
import { setFlagOverride } from '../flag-admin-service';

beforeEach(() => {
  vi.clearAllMocks();
});

describe('opening the cloud computer to one account', () => {
  it('creates the flag, off for everyone, the first time an operator names an account', async () => {
    store.ensureFlagDefinition.mockResolvedValue({
      ...cloudComputerFlagDefinition(),
      version: 1,
      archivedAt: null,
      createdAt: '2026-11-30T00:00:00.000Z',
      updatedAt: '2026-11-30T00:00:00.000Z',
    });
    const allow = {
      subject: 'user' as const,
      subjectId: 'owner-ultra',
      variant: 'on',
      expiresAt: null,
    };

    await setFlagOverride(
      {
        userId: 'operator-1',
        request: new Request('https://agiworkforce.com/api/admin/feature-flags'),
      },
      CLOUD_COMPUTER_FLAG_KEY,
      allow,
    );

    expect(store.ensureFlagDefinition).toHaveBeenCalledWith(
      expect.objectContaining({ key: CLOUD_COMPUTER_FLAG_KEY, defaultVariant: 'off', rules: [] }),
    );
    expect(store.upsertFlagOverride).toHaveBeenCalledWith(CLOUD_COMPUTER_FLAG_KEY, allow);
  });
});
