jest.mock('@/lib/mmkv', () => ({
  rehydrateWhenMmkvReady: jest.fn(),
  whenMmkvReady: jest.fn((cb: () => void) => cb()),
  storage: { getString: jest.fn(), set: jest.fn(), delete: jest.fn() },
  mmkvStorage: {
    getItem: jest.fn().mockReturnValue(null),
    setItem: jest.fn(),
    removeItem: jest.fn(),
  },
}));

const mockFollowRun = jest.fn();
const mockFetch = jest.fn();

// The approval travels through the real run client, so the test reads the body it puts on the wire.
jest.mock('@/services/streaming', () => {
  const { createManagedCloudAgentRunClient } = jest.requireActual('@agiworkforce/cloud-contracts');
  return {
    createMobileCloudAgentRunClient: () => ({
      ...createManagedCloudAgentRunClient({ fetchImpl: mockFetch }),
      followRun: mockFollowRun,
    }),
  };
});

import type { CloudAgentRun, CloudAgentRunSnapshotPage } from '@agiworkforce/cloud-contracts';
import {
  __resetCloudAccountSessionForTests,
  activateCloudAccount,
} from '@/src/features/auth/services/cloudAccountSession';
import { resolveCloudRunApproval } from '../src/features/tasks/service';
import { useCloudTaskStore } from '../src/features/tasks/store';

const RUN_ID = '01920000-0000-7000-8000-000000000001';
const HASH_A = 'd'.repeat(64);
const HASH_B = 'e'.repeat(64);
const NOW = '2026-12-01T09:00:00.000Z';

function runWaiting(): CloudAgentRun {
  return {
    id: RUN_ID,
    userId: 'user_1',
    requestId: 'req_1',
    conversationId: null,
    originSurface: 'mobile',
    workMode: 'agiwork',
    state: 'awaiting_input',
    provider: 'managed',
    model: 'test-model',
    lastEventSequence: 1,
    cancellationRequestedAt: null,
    completedAt: null,
    createdAt: NOW,
    updatedAt: NOW,
    pendingApproval: {
      requestedAt: NOW,
      toolCalls: [
        { toolCallId: 'call_1', name: 'shell', argsPreview: 'ls', actionHash: HASH_A },
        { toolCallId: 'call_2', name: 'fetch', argsPreview: 'https://example.test' },
        { toolCallId: 'call_3', name: 'write', argsPreview: 'a.txt', actionHash: HASH_B },
      ],
    },
  };
}

function sentApprovals(): Array<Record<string, unknown>> {
  const call = (mockFetch.mock.calls as Array<[string, { body?: string }]>).find(([path]) =>
    String(path).endsWith('/chat/completions/approve'),
  );
  return JSON.parse(call![1].body!).tool_approvals;
}

describe('answering a cloud task that waits for approval', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    __resetCloudAccountSessionForTests();
    activateCloudAccount('user_1');
    mockFetch.mockResolvedValue(new Response(null, { status: 202 }));
  });

  it('sends the hash of each call it approves and none for a call that had none', async () => {
    await resolveCloudRunApproval(RUN_ID, runWaiting().pendingApproval!.toolCalls, 'approved');

    expect(sentApprovals()).toEqual([
      { tool_call_id: 'call_1', decision: 'approved', action_hash: HASH_A },
      { tool_call_id: 'call_2', decision: 'approved' },
      { tool_call_id: 'call_3', decision: 'approved', action_hash: HASH_B },
    ]);
  });

  it('sends no hash with a denial', async () => {
    await resolveCloudRunApproval(RUN_ID, runWaiting().pendingApproval!.toolCalls, 'rejected');

    expect(sentApprovals().every((approval) => !('action_hash' in approval))).toBe(true);
  });

  it('carries the hash the opened run showed through the store to the approval', async () => {
    const run = runWaiting();
    mockFollowRun.mockImplementation(
      async (_runId: string, options: { onSnapshot?: (p: CloudAgentRunSnapshotPage) => void }) => {
        const page: CloudAgentRunSnapshotPage = { run, events: [], nextAfterSequence: -1 };
        await options.onSnapshot?.(page);
        return { run, lastSequence: -1 };
      },
    );
    await useCloudTaskStore.getState().openRun(RUN_ID);
    expect(
      useCloudTaskStore.getState().detail?.run?.pendingApproval?.toolCalls[0]?.actionHash,
    ).toBe(HASH_A);

    await useCloudTaskStore.getState().resolveApproval('approved');

    expect(sentApprovals()[0]).toEqual({
      tool_call_id: 'call_1',
      decision: 'approved',
      action_hash: HASH_A,
    });
  });
});
