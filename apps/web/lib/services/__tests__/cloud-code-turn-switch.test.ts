import { beforeEach, describe, expect, it, vi } from 'vitest';

type CapabilityGateModule = typeof import('@/lib/feature-flags/capability-gate');

const mocks = vi.hoisted(() => ({ assertCapabilityAvailable: vi.fn() }));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/feature-flags/capability-gate', async (importOriginal) => ({
  ...(await importOriginal<CapabilityGateModule>()),
  assertCapabilityAvailable: (...args: unknown[]) => mocks.assertCapabilityAvailable(...args),
}));

import { cloudCodeTurnSwitchedOff } from '../cloud-code-agent-service';

const OWNER = { userId: 'installer', organizationId: 'org-1' };

beforeEach(() => {
  vi.clearAllMocks();
});

describe('cloudCodeTurnSwitchedOff', () => {
  it('reads open when the operator switches admit cloud execution', async () => {
    mocks.assertCapabilityAvailable.mockResolvedValue(undefined);

    await expect(cloudCodeTurnSwitchedOff(OWNER, 'premium')).resolves.toBe(false);
    expect(mocks.assertCapabilityAvailable).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'installer', workspaceId: 'org-1', plan: 'premium' }),
      'canUseCloudExecution',
      expect.any(String),
    );
  });

  it('reads closed when the operator switches cannot be read', async () => {
    mocks.assertCapabilityAvailable.mockRejectedValue(new Error('flag store unavailable'));

    await expect(cloudCodeTurnSwitchedOff(OWNER, 'premium')).resolves.toBe(true);
  });
});
