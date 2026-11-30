import React from 'react';
import { AppState, Text } from 'react-native';
import { act, render, waitFor } from '@testing-library/react-native';
import { LIVE_VOICE_STANDBY_COPY } from '@agiworkforce/cloud-contracts';
import { useLiveVoiceSession } from '@/src/features/voice/hooks/useLiveVoiceSession';

const mockIdentity = { current: true };
const mockSessionIdentity = { id: 'login-1' };
const mockAppendVoiceTurn = jest.fn();
jest.mock('@clerk/expo', () => ({ useSession: () => ({ session: mockSessionIdentity }) }));
jest.mock('@/services/remoteChatGate', () => ({ getRemoteChatDisabledReason: () => null }));
jest.mock('@/stores/chat/conversationRepository', () => ({
  getConversationMessageStore: () => ({
    getState: () => ({
      conversations: [
        { id: 'conv-1', executionMode: 'cloud' },
        { id: 'conv-2', executionMode: 'cloud' },
      ],
    }),
  }),
}));
jest.mock('@/src/features/chat/utils/conversationMode', () => ({
  executionModeForConversation: (conversation: { executionMode: string }) =>
    conversation.executionMode,
}));
jest.mock('@/src/features/auth/services/cloudAccountSession', () => ({
  subscribeCloudAccountEpochChange: () => () => undefined,
}));
jest.mock('@/src/features/voice/services/liveVoiceAuthority', () => ({
  LIVE_VOICE_SESSION_PATH: '/api/voice/live/sessions',
  captureLiveVoiceAuthority: (isOwner: () => boolean) => {
    const controller = new AbortController();
    const isCurrent = () => !controller.signal.aborted && mockIdentity.current && isOwner();
    return {
      signal: controller.signal,
      isCurrent,
      isIdentityCurrent: () => mockIdentity.current,
      assertCurrent: () => {
        if (!isCurrent()) throw new Error('retired');
      },
      retire: () => controller.abort(),
      fetch: jest.fn(),
      closeCreated: jest.fn(),
    };
  },
}));

const mockStart = jest.fn();
const mockClose = jest.fn();
const mockSettle = jest.fn();

jest.mock('@/src/features/voice/services/liveVoiceModule', () => ({
  loadLiveVoiceModule: async () => ({
    LIVE_VOICE_SESSION_PATH: '/api/voice/live/sessions',
    extendLiveVoiceSession: jest.fn(),
    LiveVoiceSession: { start: (...args: unknown[]) => mockStart(...args) },
    LiveVoiceSessionError: class LiveVoiceSessionError extends Error {},
    settleLiveVoiceSession: (...args: unknown[]) => mockSettle(...args),
  }),
}));

jest.mock('@/src/features/voice/services/liveVoiceAvailability', () => ({
  LIVE_VOICE_MESSAGE: {
    microphoneDenied: 'denied',
    connectionFailed: 'failed',
    sessionEnded: 'ended',
  },
  liveVoiceUnavailableReason: () => null,
}));

const mockMicrophoneRequest = jest.fn<Promise<boolean>, []>();
jest.mock('@/src/features/voice/services/voiceInput', () => ({
  requestMicPermission: async () => true,
  requestMicrophoneOnlyPermission: () => mockMicrophoneRequest(),
}));

jest.mock('@/stores/chatStore', () => ({
  useChatStore: (selector: (s: Record<string, unknown>) => unknown) =>
    selector({ appendVoiceTurn: mockAppendVoiceTurn }),
}));

function Harness({
  onEnded,
  conversationId = 'conv-1',
}: {
  onEnded: (message: string | null) => void;
  conversationId?: string;
}) {
  const controller = useLiveVoiceSession({
    active: true,
    executionMode: 'cloud',
    conversationId,
    model: 'test-model',
    ensureConversation: async () => 'conv-1',
    onEnded,
  });
  return (
    <>
      <Text testID="status">{controller.status}</Text>
      <Text testID="standby">{controller.standby ? 'standby' : 'awake'}</Text>
    </>
  );
}

function fakeSession(sessionId: string) {
  return {
    sessionId,
    settlement: { ceilingSeconds: 600 },
    close: mockClose,
    settle: mockSettle,
    extend: jest.fn(),
    dispose: jest.fn(),
    setMuted: jest.fn(),
  };
}

describe('live voice standby on mobile', () => {
  beforeEach(() => {
    mockIdentity.current = true;
    mockStart.mockReset();
    mockSettle.mockReset();
    mockClose.mockReset();
    mockClose.mockResolvedValue({ reason: 'close_requested', seconds: 0 });
    mockMicrophoneRequest.mockReset();
    mockMicrophoneRequest.mockResolvedValue(true);
    jest.spyOn(AppState, 'addEventListener').mockReturnValue({ remove: jest.fn() } as never);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  async function started() {
    let callbacks!: Record<string, (value?: unknown) => void>;
    mockStart.mockImplementation(async (options: { callbacks: typeof callbacks }) => {
      callbacks = options.callbacks;
      return fakeSession('session-standby');
    });
    const onEnded = jest.fn();
    const view = render(<Harness onEnded={onEnded} />);
    await waitFor(() => expect(mockStart).toHaveBeenCalledTimes(1));
    await act(async () => {
      callbacks['onStarted']?.();
    });
    return { view, onEnded, callbacks };
  }

  it('shows standby while the call waits for speech and leaves it when speech resumes', async () => {
    const { view, callbacks } = await started();
    await act(async () => {
      callbacks['onStandby']?.(true);
    });
    expect(view.getByTestId('standby').props.children).toBe('standby');
    await act(async () => {
      callbacks['onStandby']?.(false);
    });
    expect(view.getByTestId('standby').props.children).toBe('awake');
  });

  it('ends an idle call with the one-line notice and settles it as an idle close', async () => {
    const { view, onEnded, callbacks } = await started();
    await act(async () => {
      callbacks['onIdleEnded']?.();
    });
    expect(onEnded).toHaveBeenCalledWith(LIVE_VOICE_STANDBY_COPY.idleEnded);
    expect(view.getByTestId('status').props.children).toBe('idle');
    expect(mockClose).toHaveBeenCalledTimes(1);
    await waitFor(() =>
      expect(mockSettle).toHaveBeenCalledWith(expect.objectContaining({ reason: 'idle_timeout' })),
    );
  });
});
