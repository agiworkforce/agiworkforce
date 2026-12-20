import React from 'react';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';

const mockApi = {
  get: jest.fn(),
  listApprovals: jest.fn(),
  changes: jest.fn(),
  startAgentTurn: jest.fn(),
};
let mockAccountKey = 'account-1';
let mockKeyCount = 0;
const mockStorage = new Map<string, string>();

jest.mock('@/lib/mmkv', () => ({
  ...jest.requireActual('@/lib/mmkv'),
  mmkvStorage: {
    getItem: (key: string) => mockStorage.get(key) ?? null,
    setItem: (key: string, value: string) => void mockStorage.set(key, value),
    removeItem: (key: string) => void mockStorage.delete(key),
  },
  storage: {
    getString: (key: string) => mockStorage.get(key),
    set: (key: string, value: string) => void mockStorage.set(key, value),
    delete: (key: string) => void mockStorage.delete(key),
    getAllKeys: () => [...mockStorage.keys()],
  },
}));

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
  newCloudCodeIdempotencyKey: () => `request-${++mockKeyCount}`,
}));

jest.mock('@/src/features/cloud-code/useCloudCodeAccess', () => ({
  useCloudCodeAccess: () => ({
    ready: true,
    signedIn: true,
    accountKey: mockAccountKey,
    activate: jest.fn(),
  }),
}));

jest.mock('expo-router', () => ({
  ...jest.requireActual('@/__mocks__/expo-router.mock').expoRouterMock(),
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

import { CloudCodeSessionScreen } from '@/src/features/cloud-code/CloudCodeSessionScreen';
import {
  activateCloudAccount,
  invalidateCloudAccount,
} from '@/src/features/auth/services/cloudAccountSession';
import { clearAccountScopedDrafts } from '@/src/features/chat/draftStore';
import { CloudCodeApiError } from '@agiworkforce/cloud-contracts';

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

function turn(id: string) {
  return {
    turnId: id,
    goal: `goal ${id}`,
    mode: 'agent',
    stopReason: 'done',
    stepsUsed: 1,
    inputTokens: 0,
    outputTokens: 0,
    cancelRequestedAt: null,
    finalMessage: `reply ${id}`,
    errorMessage: null,
    createdAt: `2026-10-22T00:00:0${id}Z`,
    steps: [],
  };
}

function detail(turns: ReturnType<typeof turn>[]) {
  return { session, terminalEntries: [], turns };
}

function sentKeys(): string[] {
  return mockApi.startAgentTurn.mock.calls.map(
    (call) => (call[1] as { idempotencyKey: string }).idempotencyKey,
  );
}

const connectionLost = () =>
  new CloudCodeApiError('Could not reach managed Code. Check your connection and retry.', 0);

describe('CloudCodeSessionScreen send whose answer was lost', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockKeyCount = 0;
    mockAccountKey = 'account-1';
    activateCloudAccount(mockAccountKey);
    mockApi.get.mockResolvedValue(detail([turn('1')]));
    mockApi.listApprovals.mockResolvedValue([]);
    mockApi.changes.mockResolvedValue({
      session,
      base: 'main',
      workingBranch: 'agi/work',
      files: [],
      diff: '',
      diffTruncated: false,
    });
  });

  afterEach(() => {
    invalidateCloudAccount();
    clearAccountScopedDrafts();
  });

  async function sendDraft(screen: ReturnType<typeof render>, text: string) {
    fireEvent.changeText(screen.getByLabelText('Message for this session'), text);
    await act(async () => fireEvent.press(screen.getByLabelText('Send to this session')));
  }

  it('follows the turn the server started instead of giving the message back', async () => {
    const screen = render(<CloudCodeSessionScreen sessionId="session-1" />);
    await screen.findByText('reply 1');
    mockApi.get.mockResolvedValue(detail([turn('1'), { ...turn('2'), goal: 'run the tests' }]));
    mockApi.startAgentTurn.mockRejectedValueOnce(connectionLost());

    await sendDraft(screen, 'run the tests');

    expect(await screen.findByText('reply 2')).toBeOnTheScreen();
    expect(screen.getByLabelText('Message for this session').props.value).toBe('');
    expect(screen.queryByRole('alert')).not.toBeOnTheScreen();
  });

  it('gives the message back when no turn started, and sends it again under the same key', async () => {
    const screen = render(<CloudCodeSessionScreen sessionId="session-1" />);
    await screen.findByText('reply 1');
    mockApi.startAgentTurn.mockRejectedValueOnce(connectionLost());

    await sendDraft(screen, 'run the tests');
    await waitFor(() =>
      expect(screen.getByLabelText('Message for this session').props.value).toBe('run the tests'),
    );

    mockApi.startAgentTurn.mockResolvedValueOnce(turn('2'));
    await act(async () => fireEvent.press(screen.getByLabelText('Send to this session')));

    expect(sentKeys()).toEqual(['request-1', 'request-1']);
  });

  it('gives the message back when the session was busy, even though the server opened a turn row', async () => {
    const screen = render(<CloudCodeSessionScreen sessionId="session-1" />);
    await screen.findByText('reply 1');
    mockApi.get.mockResolvedValue(
      detail([turn('1'), { ...turn('2'), goal: 'run the tests', stopReason: null }]),
    );
    mockApi.startAgentTurn.mockRejectedValueOnce(
      new CloudCodeApiError('Code session is busy; wait and try again', 409),
    );

    await sendDraft(screen, 'run the tests');

    await waitFor(() =>
      expect(screen.getByLabelText('Message for this session').props.value).toBe('run the tests'),
    );
  });

  it('starts a new key once a send is accepted or definitely refused', async () => {
    const screen = render(<CloudCodeSessionScreen sessionId="session-1" />);
    await screen.findByText('reply 1');
    mockApi.startAgentTurn
      .mockResolvedValueOnce(turn('2'))
      .mockRejectedValueOnce(new CloudCodeApiError('Not on your plan', 403));

    await sendDraft(screen, 'run the tests');
    await sendDraft(screen, 'run the tests');
    await waitFor(() =>
      expect(screen.getByLabelText('Message for this session').props.value).toBe('run the tests'),
    );
    mockApi.startAgentTurn.mockResolvedValueOnce(turn('3'));
    await act(async () => fireEvent.press(screen.getByLabelText('Send to this session')));

    expect(sentKeys()).toEqual(['request-1', 'request-2', 'request-3']);
  });
});
