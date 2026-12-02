import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
const store = vi.hoisted(() => ({
  ensureFlagDefinition: vi.fn(),
  getFlagDefinition: vi.fn(),
  upsertFlagOverride: vi.fn(),
}));
vi.mock('../flag-store', () => store);
vi.mock('@/lib/security-audit', async (importOriginal) => ({
  ...(await importOriginal<SecurityAuditModule>()),
  recordAuditEvent: vi.fn(async () => undefined),
}));

import { BILLING_UPGRADES_OPEN_FLAG_KEY } from '../billing-upgrades';
import { setFlagOverride } from '../flag-admin-service';

type SecurityAuditModule = typeof import('@/lib/security-audit');

const actor = { userId: 'operator_1', request: new Request('http://localhost/api') };

beforeEach(() => {
  vi.clearAllMocks();
  store.upsertFlagOverride.mockResolvedValue(true);
});

describe('upgrade access for one account', () => {
  it('opens upgrades for one account before anyone has created the switch, leaving it closed for everyone else', async () => {
    store.getFlagDefinition.mockResolvedValue(null);
    store.ensureFlagDefinition.mockImplementation(async (input: Record<string, unknown>) => ({
      ...input,
      archivedAt: null,
      version: 1,
    }));

    await setFlagOverride(actor, BILLING_UPGRADES_OPEN_FLAG_KEY, {
      subject: 'user',
      subjectId: 'user_1',
      variant: 'on',
      expiresAt: null,
    });

    const [created] = store.ensureFlagDefinition.mock.calls[0] as [{ defaultVariant: string }];
    expect(created.defaultVariant).toBe('off');
    expect(store.upsertFlagOverride).toHaveBeenCalledWith(BILLING_UPGRADES_OPEN_FLAG_KEY, {
      subject: 'user',
      subjectId: 'user_1',
      variant: 'on',
      expiresAt: null,
    });
  });
});
