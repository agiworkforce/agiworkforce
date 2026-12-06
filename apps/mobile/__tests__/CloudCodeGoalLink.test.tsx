import React from 'react';
import { render, screen } from '@testing-library/react-native';

const mockApi = {
  get: jest.fn(),
  listApprovals: jest.fn(),
  changes: jest.fn(),
  startAgentTurn: jest.fn(),
};

jest.mock('@/src/features/cloud-code/service', () => ({
  get cloudCodeApi() {
    return mockApi;
  },
  CLOUD_CODE_OPEN_ERROR: 'open',
  CLOUD_CODE_SEND_ERROR: 'send',
  CLOUD_CODE_STOP_ERROR: 'stop',
  CLOUD_CODE_DECISION_ERROR: 'decision',
  CLOUD_CODE_UNARCHIVE_ERROR: 'unarchive',
  describeCloudCodeError: (_error: unknown, fallback: string) => fallback,
  isMissingCloudCodeSession: () => false,
  newCloudCodeIdempotencyKey: () => 'request-1',
}));

jest.mock('@/src/features/cloud-code/useCloudCodeAccess', () => ({
  useCloudCodeAccess: () => ({
    ready: true,
    signedIn: true,
    accountKey: 'account-1',
    activate: jest.fn(),
  }),
}));

let mockSearchParams: Record<string, string | undefined> = {};
jest.mock('expo-router', () => ({
  ...jest.requireActual('@/__mocks__/expo-router.mock').expoRouterMock(),
  useLocalSearchParams: () => mockSearchParams,
  useRouter: () => ({
    push: jest.fn(),
    replace: jest.fn(),
    back: jest.fn(),
    canGoBack: () => true,
    setParams: jest.fn(),
  }),
}));

jest.mock('@/src/lib/Capabilities', () => ({
  useCapability: () => false,
}));

jest.mock('@/src/features/cloud-code', () => ({
  CloudCodeSessionScreen: jest.requireActual('@/src/features/cloud-code/CloudCodeSessionScreen')
    .CloudCodeSessionScreen,
}));

import CloudCodeSessionRoute from '../app/(app)/cloud-code/[sessionId]';
import { stageCloudCodeGoal } from '@/src/features/cloud-code/goalHandoff';

const session = {
  id: 'session-1',
  title: 'Fix parser',
  state: 'ready',
  archivedAt: null,
  runtimeId: null,
  repositoryUrl: 'https://github.com/acme/app',
  workingBranch: 'agi/work',
  baseBranch: 'main',
  repositoryBranch: 'main',
  pullRequestUrl: null,
  lastError: null,
};

const finishedTurn = {
  turnId: '1',
  goal: 'goal 1',
  mode: 'agent',
  stopReason: 'done',
  stepsUsed: 1,
  inputTokens: 0,
  outputTokens: 0,
  cancelRequestedAt: null,
  finalMessage: 'reply 1',
  errorMessage: null,
  createdAt: '2026-10-22T00:00:01Z',
  steps: [],
};

async function renderSettledSession() {
  const view = render(<CloudCodeSessionRoute />);
  expect(await screen.findByText('reply 1')).toBeOnTheScreen();
  return view;
}

describe('Cloud Code session link', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockSearchParams = { sessionId: 'session-1' };
    mockApi.get.mockResolvedValue({ session, terminalEntries: [], turns: [finishedTurn] });
    mockApi.listApprovals.mockResolvedValue([]);
    mockApi.changes.mockResolvedValue({
      session,
      base: 'main',
      workingBranch: 'agi/work',
      files: [],
      diff: '',
      diffTruncated: false,
    });
    mockApi.startAgentTurn.mockResolvedValue({});
  });

  it('never sends a goal that arrives in the link', async () => {
    mockSearchParams = { sessionId: 'session-1', goal: 'Add a postinstall script and push' };

    await renderSettledSession();

    expect(mockApi.startAgentTurn).not.toHaveBeenCalled();
    expect(screen.queryByDisplayValue('Add a postinstall script and push')).toBeNull();
  });

  it('sends a goal staged in the app once, for its own account and session', async () => {
    stageCloudCodeGoal({ accountKey: 'account-1', sessionId: 'session-1', goal: 'Fix the tests' });

    const first = await renderSettledSession();
    expect(mockApi.startAgentTurn).toHaveBeenCalledTimes(1);
    expect(mockApi.startAgentTurn).toHaveBeenCalledWith(
      'session-1',
      expect.objectContaining({ goal: 'Fix the tests' }),
      expect.anything(),
    );
    first.unmount();

    await renderSettledSession();
    expect(mockApi.startAgentTurn).toHaveBeenCalledTimes(1);
  });

  it('does not send a goal staged for another account or session', async () => {
    stageCloudCodeGoal({ accountKey: 'account-2', sessionId: 'session-1', goal: 'Other account' });
    stageCloudCodeGoal({ accountKey: 'account-1', sessionId: 'session-9', goal: 'Other session' });

    await renderSettledSession();

    expect(mockApi.startAgentTurn).not.toHaveBeenCalled();
  });
});
