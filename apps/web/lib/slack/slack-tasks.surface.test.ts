import { beforeEach, describe, expect, it, vi } from 'vitest';

type LoggerModule = typeof import('@/lib/logger');
type CapabilityGateModule = typeof import('@/lib/feature-flags/capability-gate');
type ManagedComputeAccessModule = typeof import('@/lib/services/managed-compute-access');

const mocks = vi.hoisted(() => ({
  workspaceAccess: vi.fn(async (..._args: unknown[]) => ({ allowed: true })),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { debug: vi.fn(), error: vi.fn(), info: vi.fn(), warn: vi.fn() },
}));
vi.mock('@/lib/feature-flags/capability-gate', async (importOriginal) => ({
  ...(await importOriginal<CapabilityGateModule>()),
  assertCapabilityAvailable: vi.fn(async () => undefined),
}));
vi.mock('@/lib/services/managed-compute-access', async (importOriginal) => ({
  ...(await importOriginal<ManagedComputeAccessModule>()),
  evaluateManagedComputeWorkspaceAccess: mocks.workspaceAccess,
}));

import type { DatabaseAdapter } from '@agiworkforce/data-layer';

import { slackTaskAvailable } from './slack-tasks';

beforeEach(() => {
  vi.clearAllMocks();
});

/**
 * WEB-SURFACE-ALLOWLIST-UNKNOWN-01: a workspace client allow-list refuses an `api` client, and a
 * Slack task is started by the platform for the member, with no AGI client in the loop.
 */
describe('whether a Slack task may start asks the workspace policy as automation', () => {
  it('names the automation surface to the managed compute access check', async () => {
    const available = await slackTaskAvailable({ query: vi.fn() } as unknown as DatabaseAdapter, {
      userId: 'user-1',
      organizationId: 'org-1',
    });

    expect(available).toBe(true);
    expect(mocks.workspaceAccess).toHaveBeenCalledTimes(1);
    expect(mocks.workspaceAccess.mock.calls[0]![2]).toBe('automation');
  });
});
