import { beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({ query: vi.fn() }));
const loggerMock = vi.hoisted(() => ({
  info: vi.fn(),
  warn: vi.fn(),
  error: vi.fn(),
  debug: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  logger: loggerMock,
}));
vi.mock('@/lib/security-audit', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  recordAuditEvent: vi.fn(async () => undefined),
}));
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  getNeonDb: () => db,
}));

import { FLAG_OFF_VARIANT } from '@/lib/feature-flags/flag-definition';
import { TENANT_LOCKDOWN_FLAG_KEY } from '@/lib/feature-flags/kill-switches';
import { assertTenantNotLockedDown, isTenantLockedDown } from '@/lib/feature-flags/tenant-lockdown';

const ORG_ID = '11111111-1111-4111-8111-111111111111';

const lockedRow = {
  flag_name: TENANT_LOCKDOWN_FLAG_KEY,
  user_id: null,
  organization_id: ORG_ID,
  variant: FLAG_OFF_VARIANT,
  enabled: false,
  expires_at: null,
};

beforeEach(() => {
  vi.clearAllMocks();
  db.query.mockResolvedValue([]);
});

// Request admission fails open by design (docs/architecture/auth-and-authorization.md, the
// gates' failure modes, and decision E54): the switch may only take a workspace down
// deliberately, so a flag-store outage must not take every account down.
describe('tenant lockdown admission', () => {
  it('refuses a locked workspace with a 403', async () => {
    db.query.mockResolvedValue([lockedRow]);

    await expect(isTenantLockedDown(ORG_ID)).resolves.toBe(true);
    await expect(assertTenantNotLockedDown(ORG_ID)).rejects.toMatchObject({ statusCode: 403 });
  });

  it('admits a workspace nobody locked, and reads nothing for a request with no workspace', async () => {
    await expect(assertTenantNotLockedDown(ORG_ID)).resolves.toBeUndefined();
    db.query.mockClear();

    await expect(assertTenantNotLockedDown(null)).resolves.toBeUndefined();
    expect(db.query).not.toHaveBeenCalled();
  });

  it('admits, and logs the outage, when the override table cannot be read', async () => {
    db.query.mockRejectedValue(new Error('feature_flags unreachable'));

    await expect(isTenantLockedDown(ORG_ID)).resolves.toBe(false);
    await expect(assertTenantNotLockedDown(ORG_ID)).resolves.toBeUndefined();
    expect(loggerMock.error).toHaveBeenCalledWith(
      expect.objectContaining({ error: expect.any(Error) }),
      expect.stringContaining('overrides unreadable'),
    );
  });
});
