import React from 'react';
import { AppState, Linking, Pressable, Text } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { useLiveVoiceSession } from '@/src/features/voice/hooks/useLiveVoiceSession';

const mockIdentity = { current: true };
const mockClerk = { session: { id: 'login-1' } };
const mockAppendVoiceTurn = jest.fn();
jest.mock('@clerk/expo', () => ({ useSession: () => ({ session: mockClerk.session }) }));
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
    LiveVoiceSessionError: class LiveVoiceSessionError extends Error {
      code: string;
      constructor(message: string, errorCode: string) {
        super(message);
        this.name = 'LiveVoiceSessionError';
        this.code = errorCode;
      }
    },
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
const mockMicrophoneGranted = jest.fn<Promise<boolean>, []>();
jest.mock('@/src/features/voice/services/voiceInput', () => ({
  requestMicPermission: async () => true,
  requestMicrophoneOnlyPermission: () => mockMicrophoneRequest(),
  microphonePermissionGranted: () => mockMicrophoneGranted(),
}));

jest.mock('@/stores/chatStore', () => ({
  useChatStore: (selector: (s: Record<string, unknown>) => unknown) =>
    selector({ appendVoiceTurn: mockAppendVoiceTurn }),
}));

function Harness({ onEnded }: { onEnded: (message: string | null) => void }) {
  const controller = useLiveVoiceSession({
    active: true,
    executionMode: 'cloud',
    conversationId: 'conv-1',
    model: 'test-model',
    ensureConversation: async () => 'conv-1',
    onEnded,
  });
  return (
    <>
      <Text testID="status">{controller.status}</Text>
      <Text testID="error">{controller.error}</Text>
      <Text testID="denied">{String(controller.microphoneDenied)}</Text>
      <Pressable testID="open-settings" onPress={controller.openSettings} />
    </>
  );
}

function changeAppState(state: string) {
  const calls = (AppState.addEventListener as unknown as jest.Mock).mock.calls;
  for (const [event, handler] of calls) {
    if (event === 'change') (handler as (state: string) => void)(state);
  }
}

describe('live voice with the microphone denied', () => {
  let openSettings: jest.SpyInstance;

  beforeEach(() => {
    mockClerk.session = { id: 'login-1' };
    mockIdentity.current = true;
    mockStart.mockReset();
    mockStart.mockImplementation(() => new Promise(() => undefined));
    mockMicrophoneRequest.mockReset();
    mockMicrophoneRequest.mockResolvedValue(false);
    mockMicrophoneGranted.mockReset();
    jest.spyOn(AppState, 'addEventListener').mockReturnValue({ remove: jest.fn() } as never);
    openSettings = jest.spyOn(Linking, 'openSettings').mockResolvedValue(undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('reports the denial as one Settings can fix, not as a connection failure', async () => {
    const view = render(<Harness onEnded={jest.fn()} />);

    await waitFor(() => expect(view.getByTestId('status')).toHaveTextContent('error'));
    expect(view.getByTestId('denied')).toHaveTextContent('true');
    expect(view.getByTestId('error')).toHaveTextContent('denied');
    expect(mockStart).not.toHaveBeenCalled();
  });

  it('does not mark an ordinary start failure as a denied microphone', async () => {
    mockMicrophoneRequest.mockResolvedValue(true);
    mockStart.mockRejectedValue(new Error('network down'));
    const view = render(<Harness onEnded={jest.fn()} />);

    await waitFor(() => expect(view.getByTestId('status')).toHaveTextContent('error'));
    expect(view.getByTestId('denied')).toHaveTextContent('false');
    expect(view.getByTestId('error')).toHaveTextContent('failed');
  });

  it('opens Settings, keeps the call screen while away, and starts once access is allowed', async () => {
    const onEnded = jest.fn();
    const view = render(<Harness onEnded={onEnded} />);
    await waitFor(() => expect(view.getByTestId('denied')).toHaveTextContent('true'));

    fireEvent.press(view.getByTestId('open-settings'));
    expect(openSettings).toHaveBeenCalledTimes(1);

    await act(async () => {
      changeAppState('inactive');
      changeAppState('background');
    });
    expect(onEnded).not.toHaveBeenCalled();

    mockMicrophoneRequest.mockResolvedValue(true);
    mockMicrophoneGranted.mockResolvedValue(true);
    await act(async () => {
      changeAppState('active');
    });

    await waitFor(() => expect(mockStart).toHaveBeenCalledTimes(1));
    expect(view.getByTestId('denied')).toHaveTextContent('false');
    expect(onEnded).not.toHaveBeenCalled();
  });

  it('stays on the denial without asking again when the person returns without allowing access', async () => {
    const view = render(<Harness onEnded={jest.fn()} />);
    await waitFor(() => expect(view.getByTestId('denied')).toHaveTextContent('true'));
    expect(mockMicrophoneRequest).toHaveBeenCalledTimes(1);

    fireEvent.press(view.getByTestId('open-settings'));
    mockMicrophoneGranted.mockResolvedValue(false);
    await act(async () => {
      changeAppState('background');
      changeAppState('active');
    });

    expect(mockMicrophoneGranted).toHaveBeenCalledTimes(1);
    expect(mockMicrophoneRequest).toHaveBeenCalledTimes(1);
    expect(view.getByTestId('denied')).toHaveTextContent('true');
  });

  it('keeps the call when Clerk refreshes the same sign-in during the microphone prompt', async () => {
    let answer: (granted: boolean) => void = () => undefined;
    mockMicrophoneRequest.mockImplementation(
      () =>
        new Promise<boolean>((resolve) => {
          answer = resolve;
        }),
    );
    const onEnded = jest.fn();
    const view = render(<Harness onEnded={onEnded} />);
    await waitFor(() => expect(mockMicrophoneRequest).toHaveBeenCalled());

    mockClerk.session = { id: 'login-1' };
    view.rerender(<Harness onEnded={onEnded} />);
    await act(async () => answer(false));

    expect(onEnded).not.toHaveBeenCalled();
    expect(view.getByTestId('denied')).toHaveTextContent('true');
  });

  it('ends the call when the sign-in itself changes', async () => {
    mockMicrophoneRequest.mockImplementation(() => new Promise<boolean>(() => undefined));
    const onEnded = jest.fn();
    const view = render(<Harness onEnded={onEnded} />);
    await waitFor(() => expect(mockMicrophoneRequest).toHaveBeenCalled());

    mockClerk.session = { id: 'login-2' };
    view.rerender(<Harness onEnded={onEnded} />);

    await waitFor(() => expect(onEnded).toHaveBeenCalledWith('ended'));
  });

  it('ends the call on backgrounding when Settings was never opened', async () => {
    const onEnded = jest.fn();
    const view = render(<Harness onEnded={onEnded} />);
    await waitFor(() => expect(view.getByTestId('denied')).toHaveTextContent('true'));

    await act(async () => {
      changeAppState('background');
    });

    expect(onEnded).toHaveBeenCalledWith('ended');
  });
});
