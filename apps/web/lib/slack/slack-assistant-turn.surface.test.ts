import { beforeEach, describe, expect, it, vi } from 'vitest';

type LoggerModule = typeof import('@/lib/logger');
type EntitlementModule = typeof import('@/lib/services/entitlement-resolution');
type ManagedComputeAccessModule = typeof import('@/lib/services/managed-compute-access');

const mocks = vi.hoisted(() => ({
  access: vi.fn(async (..._args: unknown[]) => ({
    allowed: false,
    code: 'surface_not_allowed',
    reason: 'Not allowed from this client.',
  })),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { debug: vi.fn(), error: vi.fn(), info: vi.fn(), warn: vi.fn() },
}));
vi.mock('@/lib/services/entitlement-resolution', async (importOriginal) => ({
  ...(await importOriginal<EntitlementModule>()),
  resolveEntitlementBundle: vi.fn(async () => ({ plan: 'max', subscription: null })),
}));
vi.mock('@/lib/services/managed-compute-access', async (importOriginal) => ({
  ...(await importOriginal<ManagedComputeAccessModule>()),
  evaluateManagedComputeAccess: mocks.access,
}));

const { runSlackAssistantTurn } = await import('./slack-assistant-turn');

function slackTurn() {
  return runSlackAssistantTurn({
    db: { query: vi.fn(async () => []) } as never,
    userId: 'user-1',
    organizationId: 'org-1',
    runId: 'run-1',
    surface: 'channel',
    mode: 'answer',
    channelTools: null,
    conversation: [{ role: 'user', content: 'Summarise the thread.' }],
    channelContext: null,
    timeZone: null,
    signal: new AbortController().signal,
  });
}

beforeEach(() => {
  vi.clearAllMocks();
});

/**
 * WEB-SURFACE-ALLOWLIST-UNKNOWN-01: a workspace client allow-list refuses an `api` client, and a
 * Slack answer is started by the platform for the member, with no AGI client in the loop.
 */
describe('the Slack answer asks the workspace policy as automation', () => {
  it('names the automation surface to the managed compute access check', async () => {
    const outcome = await slackTurn();

    expect(outcome).toMatchObject({ kind: 'refused', code: 'surface_not_allowed' });
    expect(mocks.access).toHaveBeenCalledTimes(1);
    expect(mocks.access.mock.calls[0]![3]).toBe('automation');
  });
});
