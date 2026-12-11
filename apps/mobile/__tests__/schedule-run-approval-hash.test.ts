jest.mock('@/lib/v1FeatureFlags', () => ({ FEATURES: { schedules: true } }));
jest.mock('@/lib/mmkv', () => ({
  mmkvStorage: {
    getItem: jest.fn().mockReturnValue(null),
    setItem: jest.fn(),
    removeItem: jest.fn(),
  },
  rehydrateWhenMmkvReady: jest.fn(),
  storage: { getString: jest.fn(), set: jest.fn(), delete: jest.fn() },
}));
jest.mock('@/services/api', () => ({
  api: { get: jest.fn(), post: jest.fn(), put: jest.fn(), patch: jest.fn(), delete: jest.fn() },
}));

import { api } from '@/services/api';
import {
  __resetCloudAccountSessionForTests,
  activateCloudAccount,
} from '@/src/features/auth/services/cloudAccountSession';
import { useScheduleStore } from '@/src/features/schedules/store';

const apiMock = api as jest.Mocked<typeof api>;
const HASH = 'c'.repeat(64);
const SCHEDULE_ID = 'schedule-1';

function serverRun(overrides: Record<string, unknown> = {}) {
  return {
    id: 'run-1',
    taskId: SCHEDULE_ID,
    status: 'awaiting_approval',
    triggerSource: 'schedule',
    scheduledFor: null,
    startedAt: '2026-12-01T09:00:00.000Z',
    completedAt: null,
    durationMs: null,
    result: null,
    error: null,
    idempotencyKey: 'key-1',
    leaseExpiresAt: null,
    attemptCount: 1,
    pendingApproval: {
      requestedAt: '2026-12-01T09:00:00.000Z',
      expiresAt: '2099-12-01T09:00:00.000Z',
      toolCalls: [
        {
          id: 'call-1',
          name: 'send_email',
          summary: 'Send the digest',
          input: null,
          actionHash: HASH,
        },
      ],
    },
    ...overrides,
  };
}

/** The approval an agent-bound run needs: the run is listed, then answered from what was listed. */
async function listThenResolve(decision: 'approved' | 'rejected') {
  apiMock.get.mockImplementation(async (path: string) =>
    path.endsWith('/runs')
      ? { runs: [serverRun()], pagination: { limit: 20, offset: 0 } }
      : { schedules: [], pagination: { limit: 50, offset: 0 } },
  );
  apiMock.post.mockResolvedValueOnce({
    run: serverRun({ status: 'running', pendingApproval: null }),
  });
  useScheduleStore.setState({ schedules: [{ id: SCHEDULE_ID }] as never });
  await useScheduleStore.getState().fetchRuns(SCHEDULE_ID);
  await useScheduleStore.getState().resolveRunApproval(SCHEDULE_ID, 'run-1', decision);
  return apiMock.post.mock.calls[0]?.[1];
}

describe('answering a scheduled run that waits for approval', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    __resetCloudAccountSessionForTests();
    activateCloudAccount('account-a');
    useScheduleStore.getState().clearAccountSchedules();
  });

  it('keeps the action hash the server listed all the way to the approval', async () => {
    await expect(listThenResolve('approved')).resolves.toEqual({
      decision: 'approved',
      toolCallIds: ['call-1'],
      actionHashes: { 'call-1': HASH },
    });
  });

  it('sends no hash with a denial, which authorises nothing', async () => {
    await expect(listThenResolve('rejected')).resolves.toEqual({
      decision: 'rejected',
      toolCallIds: ['call-1'],
    });
  });
});
