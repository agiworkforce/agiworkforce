import React from 'react';
import { Alert } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';

type ReactModule = typeof import('react');
type NativeModule = typeof import('react-native');

let mockSend: ((text: string) => unknown) | undefined;
let mockOpenVoice: (() => void) | undefined;
let mockVoiceNotice: string | null = null;
const mockFetch = jest.fn<Promise<Response>, [string, RequestInit?]>();

jest.mock('../services/authSession', () => ({
  getAuthToken: jest.fn(async () => 'test-token'),
  getAuthHeaders: jest.fn(async () => ({ Authorization: 'Bearer test-token' })),
  refreshAuthSession: jest.fn(async () => false),
  clearAuthSession: jest.fn(async () => undefined),
  getCurrentUser: jest.fn(async () => null),
  getCurrentUserId: jest.fn(async () => null),
}));
jest.mock('../lib/egressGuard', () => ({
  ...jest.requireActual('../lib/egressGuard'),
  guardedFetch: (input: string, init?: RequestInit) => mockFetch(input, init),
}));
jest.mock('../services/llmGate', () => ({
  ...jest.requireActual('../services/llmGate'),
  ensureCloudSendConsent: jest.fn(async () => undefined),
  ensureLlmGateOpen: jest.fn(),
}));
jest.mock('@clerk/expo', () => ({ useUser: () => ({ user: null }) }));
jest.mock('expo-router', () => ({
  ...jest.requireActual('@/__mocks__/expo-router.mock').expoRouterMock(),
  useFocusEffect: (effect: () => void | (() => void)) =>
    jest.requireActual<ReactModule>('react').useEffect(effect, [effect]),
  useRouter: () => ({
    push: jest.fn(),
    replace: jest.fn(),
    back: jest.fn(),
    canGoBack: () => true,
  }),
  useNavigation: () => ({}),
  useLocalSearchParams: () => ({ imageUri: 'file:///scan.jpg', audioUri: 'file:///recording.m4a' }),
}));
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: ({ children }: { children: React.ReactNode }) => children,
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('@/hooks/useNetworkStatus', () => ({
  useNetworkStatus: () => ({ isOnline: true, isReconnecting: false, queueSize: 0 }),
}));
jest.mock('@/src/features/share-preview/sharedAttachments', () => ({
  ...jest.requireActual('@/src/features/share-preview/sharedAttachments'),
  stagedIntentFileUri: (uri?: string) => uri,
}));
jest.mock('@/src/features/image/services/ocr', () => ({
  recognizeText: async () => ({ text: 'Read this', regions: [] }),
}));
jest.mock('@/src/features/voice/services/voiceInput', () => ({
  ...jest.requireActual('@/src/features/voice/services/voiceInput'),
  transcribeAudioFile: async () => ({ text: 'recorded request' }),
}));
jest.mock('@/src/features/voice/services/liveVoiceAvailability', () => ({
  ...jest.requireActual('@/src/features/voice/services/liveVoiceAvailability'),
  liveVoiceModeUnavailableReason: () => null,
}));
jest.mock('@/src/features/chat/components/ChatInput', () => {
  const ReactActual = jest.requireActual<ReactModule>('react');
  const { View } = jest.requireActual<NativeModule>('react-native');
  return {
    ChatInput: ReactActual.forwardRef(function MockChatInput(props: {
      onSend?: (text: string) => unknown;
      onOpenVoiceMode?: () => void;
    }) {
      mockSend = props.onSend;
      mockOpenVoice = props.onOpenVoiceMode;
      return <View testID="chat-input" />;
    }),
  };
});
jest.mock('@/src/features/model-picker/components/ModelPickerSheet', () => ({
  ModelPickerSheet: () => null,
}));
jest.mock('@/src/features/voice/components/VoiceInlineBar', () => ({
  VoiceInlineBar: ({ notice }: { notice: string | null }) => {
    mockVoiceNotice = notice;
    return null;
  },
}));
jest.mock('@/src/features/chat/components/AddToChatSheet', () => ({ AddToChatSheet: () => null }));
jest.mock('expo-camera', () => ({
  useCameraPermissions: () => [{ granted: true }, jest.fn()],
  CameraView: () => null,
}));
jest.mock('lucide-react-native', () => new Proxy({}, { get: () => () => null }));
jest.mock('../lib/mmkv', () => {
  const kept = new Map<string, string>();
  return {
    whenMmkvReady: (ready: () => void) => ready(),
    rehydrateWhenMmkvReady: jest.fn(),
    mmkvStorage: { getItem: () => null, setItem: jest.fn(), removeItem: jest.fn() },
    storage: {
      getString: (key: string) => kept.get(key),
      set: (key: string, value: string) => void kept.set(key, value),
      delete: (key: string) => void kept.delete(key),
    },
  };
});

import ChatTabScreen from '../app/(app)/(tabs)/chat';
import ScanScreen from '../app/(app)/scan';
import VoiceScreen from '../app/(app)/voice';
import { startCloudWorkRun, startWorkFailureMessage } from '../src/features/tasks/startWork';
import { cloudActionError } from '../src/shared/utils/cloudActionError';
import { toUserMessage } from '../services/userMessage';
import { useAuthStore } from '../src/features/auth/store';
import {
  __resetCloudAccountSessionForTests,
  activateCloudAccount,
  captureCloudAccountEpoch,
} from '../src/features/auth/services/cloudAccountSession';
import { useTierStore } from '../src/features/billing/store';
import { useChatAppModeStore } from '../src/features/chat/store/appModeStore';
import { useFreeQuotaCatalogueStore } from '../src/features/model-picker/freeQuotaCatalogue';
import { useModelStore } from '../src/features/model-picker/store';
import { useWaitlistStore } from '../src/features/waitlist/store';
import { useChatCloudMessageStore } from '../stores/chat/chatCloudMessageStore';
import { useChatExecutionStore } from '../stores/chat/chatExecutionStore';
import { useChatStore } from '../stores/chatStore';
import { useSettingsStore } from '../stores/settingsStore';
import { requireFreeMobileCloudModel } from '../test-utils/modelFixtures';
import { getProviderOfferings } from '@agiworkforce/types';

const OWNER = 'used-up-allowance-user';
const CHAT = '0190a000-0000-7000-8000-0000000000d1';
const QUESTION = '0190a000-0000-7000-8000-000000000091';
const ANSWER = '0190a000-0000-7000-8000-0000000000a1';
const MODEL = requireFreeMobileCloudModel().id;
const CHATS_USED_UP =
  'Free accounts can start 100 conversations a day, and today’s are used up. Start more after midnight UTC';
const MESSAGES_USED_UP =
  'Free accounts can save 1,000 messages a day, and today’s are used up. Save more after midnight UTC';

/** The refusal of the server, as FreeDailyLimitError is sent. */
function usedUp(said: string, code: string): Response {
  return Response.json(
    {
      error: {
        code: 'RATE_LIMIT_EXCEEDED',
        message: `${said}, or upgrade for a higher limit.`,
        details: { code, resetsAt: new Date(Date.now() + 6 * 3_600_000).toISOString() },
      },
    },
    { status: 429 },
  );
}

const chatsUsedUp = () => usedUp(CHATS_USED_UP, 'free_daily_conversation_limit_reached');

function expectSaid(said: unknown, sentence: string): void {
  expect(said).toEqual(expect.stringContaining(`${sentence}. Resets in `));
  expect(said).not.toMatch(/upgrade|a little fast|connection/i);
}

const alerts = () => (Alert.alert as jest.Mock).mock.calls as [string, string][];

beforeEach(() => {
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  mockSend = undefined;
  mockOpenVoice = undefined;
  __resetCloudAccountSessionForTests();
  activateCloudAccount(OWNER);
  useChatCloudMessageStore.getState().clearCloudData();
  useChatExecutionStore.setState({ error: null, paywallError: null, retryAttempts: {} });
  useChatAppModeStore.setState({ appMode: 'cloud' });
  useWaitlistStore.setState({ cloudUnlocked: true });
  useTierStore.setState({ tier: 'free', grantedCapabilities: [] });
  useAuthStore.setState({ isClerkLoaded: true, isClerkSignedIn: true, clerkUserId: OWNER });
  useModelStore.setState({ selectedModel: MODEL });
  mockFetch
    .mockReset()
    .mockImplementation(async (url, init) =>
      String(url).endsWith('/api/chat/conversations') && init?.method === 'POST'
        ? chatsUsedUp()
        : Response.json({ error: { message: 'Not found' } }, { status: 404 }),
    );
});

afterEach(() => jest.restoreAllMocks());

describe('new chats of the day are used up', () => {
  it('says so on the start page', async () => {
    render(<ChatTabScreen />);
    await act(async () => {
      expect(await mockSend?.('hello')).toBe(false);
    });

    expect(alerts()).toHaveLength(1);
    expect(alerts()[0]?.[0]).toBe('Could not start the chat');
    expectSaid(alerts()[0]?.[1], CHATS_USED_UP);
  });

  it('says so when voice is started on the start page', async () => {
    useSettingsStore.setState({ voiceOnboardingSeen: true });
    render(<ChatTabScreen />);
    await act(async () => mockOpenVoice?.());

    await waitFor(() => expect(mockVoiceNotice).not.toBeNull());
    expectSaid(mockVoiceNotice, CHATS_USED_UP);
  });

  it('says so for a scan', async () => {
    const screen = render(<ScanScreen />);
    fireEvent.press(await screen.findByLabelText('Send to AI'));

    await waitFor(() => expect(alerts()).toHaveLength(1));
    expectSaid(alerts()[0]?.[1], CHATS_USED_UP);
  });

  it('says so for a task, and on the pages that start a chat of their own', async () => {
    const refused = await startCloudWorkRun({ goal: 'Compare three CRMs' }).catch(
      (e: unknown) => e,
    );

    expectSaid(startWorkFailureMessage(refused), CHATS_USED_UP);
    expectSaid(cloudActionError(refused, 'Could not start a new site.'), CHATS_USED_UP);
    expectSaid(toUserMessage(refused, 'The study session could not be started.'), CHATS_USED_UP);
  });

  it('says so for a message that has to start its chat on the server', async () => {
    const [model] =
      Object.entries(getProviderOfferings()).find(
        ([, offering]) => offering.provider === 'qwen' && offering.quotaProbeProtocol === 'chat',
      ) ?? [];
    if (!model) throw new Error('the catalog has no Free chat offering');
    const catalogue = {
      issuer: 'QwenCloud',
      observedOn: '2026-09-27',
      evidenceUrl: 'https://docs.qwencloud.com/resources/free-quota',
      reportedEligible: 1,
      reportedUnavailable: 0,
      models: [
        {
          key: model,
          displayName: 'Provider-funded chat',
          providerModelId: null,
          category: 'chat' as const,
          limit: 100,
          unit: 'tokens' as const,
          consumedApproximate: 0,
          expiresOn: null,
          status: 'ready' as const,
        },
      ],
    };
    useFreeQuotaCatalogueStore.setState({
      account: captureCloudAccountEpoch(),
      catalogue,
      error: null,
      loading: false,
    });
    const refuse = mockFetch.getMockImplementation()!;
    mockFetch.mockImplementation(async (url, init) =>
      String(url).includes('free-quota') ? Response.json(catalogue) : refuse(url, init),
    );
    seedChat(model);

    expect(await useChatStore.getState().sendMessage(CHAT, 'hello', model)).toBe(false);

    expectSaid(useChatExecutionStore.getState().error, CHATS_USED_UP);
  });
});

function seedChat(model: string): void {
  useChatCloudMessageStore.getState().addCloudConversation({
    id: CHAT,
    title: 'Harbor plan',
    createdAt: '2026-06-01T00:00:00.000Z',
    updatedAt: '2026-06-01T00:00:00.000Z',
    messageCount: 2,
    pinned: false,
    model,
    executionMode: 'cloud',
    activeLeafMessageId: null,
  });
}

function refuseEveryMessageOfANewChat(): void {
  mockFetch.mockImplementation(async (url, init) =>
    String(url).endsWith('/api/chat/conversations') && init?.method === 'POST'
      ? Response.json({
          conversation: {
            id: CHAT,
            title: 'Voice session',
            model: MODEL,
            project_id: null,
            pinned: false,
            starred: false,
            archived: false,
            is_temporary: false,
            created_at: '2026-06-01T00:00:00.000Z',
            updated_at: '2026-06-01T00:00:00.000Z',
          },
        })
      : usedUp(MESSAGES_USED_UP, 'free_daily_message_limit_reached'),
  );
}

it('says so for a recording whose chat is there and whose message is refused', async () => {
  refuseEveryMessageOfANewChat();
  const screen = render(<VoiceScreen />);

  expect(await screen.findByText(`${MESSAGES_USED_UP}.`, {}, { timeout: 5_000 })).toBeTruthy();
  expect(screen.getByText('recorded request')).toBeTruthy();
  expect(screen.queryByText('Retry sending')).toBeNull();
});

it('says so for words sent on the voice page, not that they were sent', async () => {
  refuseEveryMessageOfANewChat();
  const screen = render(<VoiceScreen />);
  await screen.findByText(`${MESSAGES_USED_UP}.`, {}, { timeout: 5_000 });

  fireEvent.changeText(screen.getByLabelText('Type a message'), 'typed request');
  fireEvent.press(screen.getByLabelText('Send typed message'));

  await waitFor(
    () =>
      expect(screen.getByTestId('voice-transcript-preview').props.children).toBe(
        `${MESSAGES_USED_UP}.`,
      ),
    { timeout: 5_000 },
  );
  expect(screen.queryByText('Sent to chat.')).toBeNull();
});

it('says on a retry that the messages of the day are used up, and keeps the answer', async () => {
  mockFetch.mockImplementation(async () =>
    usedUp(MESSAGES_USED_UP, 'free_daily_message_limit_reached'),
  );
  seedChat(MODEL);
  const row = { conversationId: CHAT, model: MODEL, createdAt: '2026-06-01T00:00:00.000Z' };
  useChatCloudMessageStore.getState().setCloudMessages(CHAT, [
    { ...row, id: QUESTION, role: 'user', content: 'the question' },
    { ...row, id: ANSWER, role: 'assistant', content: 'the first answer' },
  ]);

  useChatStore.getState().retryMessage(CHAT, ANSWER);
  await waitFor(() => expect(useChatExecutionStore.getState().error).not.toBeNull(), {
    timeout: 5_000,
  });

  expectSaid(useChatExecutionStore.getState().error, MESSAGES_USED_UP);
  expect(useChatCloudMessageStore.getState().messages[CHAT]?.map(({ id }) => id)).toEqual([
    QUESTION,
    ANSWER,
  ]);
});

it('keeps the plain words for a pace that a moment clears', async () => {
  mockFetch.mockImplementation(async () =>
    Response.json(
      { error: { code: 'RATE_LIMIT_EXCEEDED', message: 'Too many requests.' } },
      { status: 429 },
    ),
  );
  render(<ChatTabScreen />);
  await act(async () => {
    await mockSend?.('hello');
  });

  expect(alerts()).toEqual([
    ['Could not start the chat', 'You are going a little fast. Wait a moment and try again.'],
  ]);
});
