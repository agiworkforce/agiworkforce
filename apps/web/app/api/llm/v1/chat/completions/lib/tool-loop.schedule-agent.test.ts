import { beforeEach, describe, expect, it, vi } from 'vitest';
type ScanModule0 = typeof import('@/lib/server/claimed-user-scope-db');
type ScanModule1 = typeof import('@/lib/services/schedule-service');

const mocks = vi.hoisted(() => ({
  query: vi.fn(),
  createSchedule: vi.fn(),
  assertScheduleQuota: vi.fn(),
  planTier: vi.fn(),
}));

vi.mock('@/lib/server/claimed-user-scope-db', async (importOriginal) => ({
  ...(await importOriginal<ScanModule0>()),
  createClaimedUserScopedDb: () => {
    const db = {
      query: mocks.query,
      execute: mocks.query,
      transaction: async (run: (tx: unknown) => Promise<unknown>) => run(db),
    };
    return db;
  },
}));

vi.mock('@/lib/services/schedule-service', async (importOriginal) => ({
  ...(await importOriginal<ScanModule1>()),
  createSchedule: mocks.createSchedule,
  assertScheduleQuota: mocks.assertScheduleQuota,
}));

vi.mock('@/lib/services/entitlement-resolution', async (importOriginal) => ({
  ...(await importOriginal<EntitlementResolutionModule>()),
  resolveEntitledPlanTier: mocks.planTier,
}));

import { CREATE_SCHEDULE_TOOL_NAME } from '@/lib/server/tools/schedule-tool';
import { executeOfferedToolCall } from './tool-loop';
import { TEST_KILL_SWITCH_SUBJECT } from './__fixtures__/kill-switch-subject';

type EntitlementResolutionModule = typeof import('@/lib/services/entitlement-resolution');

const AGENT_ID = '0190a000-0000-7000-8000-0000000000a1';
const ARGS = {
  name: 'Weekly digest',
  prompt: 'Summarise the week',
  recurrence: 'weekly',
  timeOfDay: '09:00',
  daysOfWeek: [1],
};

function createSchedule(agentId?: string | null) {
  return executeOfferedToolCall({
    call: { id: 'call-1', qualifiedName: CREATE_SCHEDULE_TOOL_NAME, args: ARGS },
    offeredTools: new Set([CREATE_SCHEDULE_TOOL_NAME]),
    userId: 'user-1',
    organizationId: null,
    conversationId: null,
    ...(agentId === undefined ? {} : { agentId }),
    model: 'auto',
    requestId: 'request-1',
    planTier: 'premium',
    surface: 'web',
    killSwitchSubject: TEST_KILL_SWITCH_SUBJECT,
  });
}

beforeEach(() => {
  mocks.query.mockReset().mockResolvedValue([]);
  mocks.planTier.mockReset().mockResolvedValue('premium');
  mocks.assertScheduleQuota.mockReset().mockResolvedValue(undefined);
  mocks.createSchedule
    .mockReset()
    .mockResolvedValue({ id: 'schedule-1', name: ARGS.name, nextExecutionAt: null });
});

function storedInput(): { agentId?: string } {
  expect(mocks.createSchedule).toHaveBeenCalledOnce();
  return mocks.createSchedule.mock.calls[0]?.[2] as { agentId?: string };
}

describe('create_schedule binding', () => {
  it('stores the agent whose turn it is', async () => {
    const result = await createSchedule(AGENT_ID);

    expect(result.isError).toBe(false);
    expect(storedInput().agentId).toBe(AGENT_ID);
  });

  it('stores no agent in a plain chat', async () => {
    const result = await createSchedule();

    expect(result.isError).toBe(false);
    expect(storedInput()).not.toHaveProperty('agentId');
  });
});
