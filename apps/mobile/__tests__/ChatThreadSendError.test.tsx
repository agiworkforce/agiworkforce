/* eslint-disable @typescript-eslint/no-require-imports */
import React from 'react';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import type { Attachment } from '@/src/features/chat/components/AttachmentPreview';

const mockReplace = jest.fn();
const mockPush = jest.fn();
let mockIsOnline = true;

jest.mock('@clerk/expo', () => ({
  ...jest.requireActual('@clerk/expo'),
  useSession: () => ({ session: null }),
}));

jest.mock('expo-router', () => ({
  ...jest.requireActual('@/__mocks__/expo-router.mock').expoRouterMock(),
  useRouter: () => ({
    push: mockPush,
    replace: mockReplace,
    back: jest.fn(),
    canGoBack: () => false,
  }),
  useLocalSearchParams: () => ({ id: 'thread-1' }),
  useFocusEffect: (cb: () => void | (() => void)) => {
    const React = require('react');
    // eslint-disable-next-line react-hooks/exhaustive-deps
    React.useEffect(() => cb(), []);
  },
}));

jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: ({ children }: { children: React.ReactNode }) => children,
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

jest.mock('@/hooks/useNetworkStatus', () => ({
  useNetworkStatus: () => ({ isOnline: mockIsOnline, isReconnecting: false, queueSize: 0 }),
}));

jest.mock('@/src/navigation/openNearestDrawer', () => ({
  openNearestDrawer: jest.fn(),
}));

jest.mock('@clerk/expo', () => ({ useSession: () => ({ session: null }) }));

interface MockComposerProps {
  attachRef?: { current: unknown };
  onSend: (
    text: string,
    attachments?: Attachment[],
    council?: ArmedCouncil,
  ) => Promise<unknown> | unknown;
  onRefusedSendChange: (refused: boolean) => void;
}
let mockComposerProps = {} as MockComposerProps;
const mockRetrySend = jest.fn();
jest.mock('@/src/features/chat/components/Composer/Composer', () => {
  const { View } = require('react-native');
  return {
    Composer: (props: MockComposerProps) => {
      mockComposerProps = props;
      if (props.attachRef) {
        props.attachRef.current = {
          retrySend: mockRetrySend,
          addAttachments: jest.fn(),
          focus: jest.fn(),
          restoreText: jest.fn(),
        };
      }
      return <View testID="composer" />;
    },
  };
});

jest.mock('@/src/features/chat/components/AddToChatSheet', () => {
  const { View } = require('react-native');
  return { AddToChatSheet: () => <View /> };
});

jest.mock('@/src/features/model-picker/components/ModelPickerSheet', () => {
  const { View } = require('react-native');
  return { ModelPickerSheet: () => <View /> };
});

jest.mock('@/src/features/chat/components/PaywallBottomSheet', () => {
  const { View } = require('react-native');
  return { PaywallBottomSheet: () => <View /> };
});

jest.mock('@/src/features/chat/components/StyleSelector', () => {
  const { View } = require('react-native');
  return { StyleSelector: () => <View /> };
});

interface MockMessageListProps {
  onQuoteReply: (message: unknown) => void;
  onFollowUp?: (prompt: string) => void;
}
let mockMessageListProps = {} as MockMessageListProps;
jest.mock('@/src/features/chat/components/MessageList', () => {
  const { View } = require('react-native');
  return {
    MessageList: (props: MockMessageListProps) => {
      mockMessageListProps = props;
      return <View testID="message-list" />;
    },
  };
});

jest.mock('lucide-react-native', () => {
  const { View } = require('react-native');
  const Icon = (props: Record<string, unknown>) => <View {...props} />;
  return new Proxy({}, { get: (_target, name) => (name === '__esModule' ? false : Icon) });
});

jest.mock('@/lib/mmkv', () => {
  const values = new Map<string, string>();
  return {
    whenMmkvReady: jest.fn((cb) => cb()),
    rehydrateWhenMmkvReady: jest.fn((store) => {
      if (store?.persist?.rehydrate) store.persist.rehydrate();
    }),
    mmkvStorage: {
      getItem: jest.fn().mockReturnValue(null),
      setItem: jest.fn(),
      removeItem: jest.fn(),
    },
    storage: {
      getString: (key: string) => values.get(key),
      set: (key: string, value: string) => values.set(key, value),
      delete: (key: string) => values.delete(key),
    },
  };
});

let mockImageRequest: unknown = null;
jest.mock('@/src/features/chat/actions/resolveMobileImageGenerationRequest', () => {
  const actual = jest.requireActual(
    '@/src/features/chat/actions/resolveMobileImageGenerationRequest',
  );
  return {
    ...actual,
    resolveMobileImageGenerationRequest: (...args: unknown[]) =>
      typeof mockImageRequest === 'function'
        ? mockImageRequest(...args)
        : (mockImageRequest ?? actual.resolveMobileImageGenerationRequest(...args)),
  };
});

let mockVideoRequest: unknown = null;
jest.mock('@/src/features/chat/actions/resolveMobileVideoGenerationRequest', () => {
  const actual = jest.requireActual(
    '@/src/features/chat/actions/resolveMobileVideoGenerationRequest',
  );
  return {
    ...actual,
    resolveMobileVideoGenerationRequest: (...args: unknown[]) =>
      mockVideoRequest ?? actual.resolveMobileVideoGenerationRequest(...args),
  };
});

const mockRunVideoGenerationTurn = jest.fn();
jest.mock('@/src/features/chat/actions/runVideoGenerationTurn', () => ({
  ...jest.requireActual('@/src/features/chat/actions/runVideoGenerationTurn'),
  runVideoGenerationTurn: (...args: unknown[]) => mockRunVideoGenerationTurn(...args),
}));

const mockFreeImageOfferFor = jest.fn();
jest.mock('@/src/features/chat/actions/freeImageOffer', () => ({
  ...jest.requireActual('@/src/features/chat/actions/freeImageOffer'),
  freeImageOfferFor: (...args: unknown[]) => mockFreeImageOfferFor(...args),
}));

const mockEnsureCloudSendConsent = jest.fn();
jest.mock('@/services/llmGate', () => ({
  ...jest.requireActual('@/services/llmGate'),
  ensureCloudSendConsent: () => mockEnsureCloudSendConsent(),
}));

const mockStartCouncilTurn = jest.fn();
jest.mock('@/src/features/council/startCouncilTurn', () => ({
  startCouncilTurn: (...args: unknown[]) => mockStartCouncilTurn(...args),
}));

const mockRunImageGenerationTurn = jest.fn();
jest.mock('@/src/features/chat/actions/runImageGenerationTurn', () => ({
  ...jest.requireActual('@/src/features/chat/actions/runImageGenerationTurn'),
  runImageGenerationTurn: (...args: unknown[]) => mockRunImageGenerationTurn(...args),
}));

import { Alert } from 'react-native';
import { OfflineQueueAdmissionError, offlineQueue } from '@/services/offlineQueue';
import ChatScreen from '../app/(app)/chat/[id]';
import { useCouncilComposerStore, type ArmedCouncil } from '../src/features/council/composerStore';
import { REDUCED_SENSITIVE_CONTENT_REFUSAL } from '../lib/contentFilter';
import { useSettingsStore } from '../stores/settingsStore';
import { useChatExecutionStore, useChatStore } from '../stores/chatStore';
import { PLAN_NOT_LOADED_MESSAGE } from '../stores/chat/chatExecutionStore';
import { useChatViewStore } from '../stores/chat/chatViewStore';
import { useProjectStore } from '../src/features/projects/store';
import { useTierStore } from '../src/features/billing/store';
import {
  canAccessCloudModelForTier,
  getShortDisplayName,
  UNKNOWN_MODEL_LABEL,
} from '../src/features/model-picker/service';
import { quotedReplyAuthor, quotedReplyText } from '../src/features/chat/components/QuotedReplyBar';
import { requireMobileCloudModel } from '../test-utils/modelFixtures';
import { useModelStore } from '../src/features/model-picker/store';
import { useModelInstallStore } from '../src/features/model-picker/installStore';
import {
  platformSystemModelId,
  useSystemModelSession,
} from '../src/features/model-picker/systemModelAvailability';
import { DEFAULT_LOCAL_MODEL_ID, LOCAL_MODEL_LIST } from '../src/features/model-picker/service';
import { CloudProviderConsentDeclinedError } from '../services/llmGate';
import { mediaGenerationFailureMessage } from '../src/features/chat/actions/mediaGenerationError';
import {
  __resetCloudAccountSessionForTests,
  activateCloudAccount,
  invalidateCloudAccount,
} from '../src/features/auth/services/cloudAccountSession';
import { useAuthStore } from '../src/features/auth/store';
import { useChatAppModeStore } from '../src/features/chat/store/appModeStore';
import { useWaitlistStore } from '../src/features/waitlist';
import { installCloudModeDoor } from '../src/features/chat/store/cloudModeDoor';
import {
  CLOUD_PROVIDER_CONSENT_ALLOW_LABEL,
  CLOUD_PROVIDER_CONSENT_DECLINE_LABEL,
  CLOUD_PROVIDER_SHARING_LABEL,
  ensureCloudProviderConsent,
  withdrawCloudProviderConsent,
} from '../services/providerConsent';

const SEND_FAILED = 'Message could not be sent. Please try again.';
const INITIAL_TIER = useTierStore.getState().tier;
const { sendMessage: realSendMessage, retryMessage: realRetryMessage } =
  useChatExecutionStore.getState();

const QUESTION = {
  id: 'user-1',
  role: 'user',
  content: 'Summarise the plan',
  createdAt: '2026-06-20T00:00:00.000Z',
};

function seedThread(messages: unknown[] = [], executionMode: 'local' | 'cloud' = 'local'): void {
  useChatStore.setState({
    conversations: [
      {
        id: 'thread-1',
        title: 'Quarterly plan',
        createdAt: '2026-06-20T00:00:00.000Z',
        updatedAt: '2026-06-20T00:00:00.000Z',
        messageCount: messages.length,
        pinned: false,
        executionMode,
      },
    ],
    messages: { 'thread-1': messages },
  } as never);
}

beforeEach(() => {
  jest.clearAllMocks();
  mockIsOnline = true;
  mockEnsureCloudSendConsent.mockResolvedValue(undefined);
  mockComposerProps = {} as MockComposerProps;
  mockMessageListProps = {} as MockMessageListProps;
  useTierStore.setState({ tier: INITIAL_TIER });
  useProjectStore.setState({ projects: [], activeProjectId: null });
  useChatStore.setState({
    missingConversationId: null,
    messageLoadErrorConversationId: null,
  } as never);
  useChatExecutionStore.setState({
    error: null,
    failureCode: null,
    paywallError: null,
    providerConsentError: null,
    freeCapacityError: null,
    errorConversationId: null,
    errorRetry: null,
    sendMessage: realSendMessage,
    retryMessage: realRetryMessage,
  });
});

describe('the send error banner of a conversation', () => {
  it('never shows a failure that belongs to another conversation', () => {
    seedThread();
    useChatExecutionStore.getState().setSendError(SEND_FAILED, {
      conversationId: 'thread-2',
      retry: { kind: 'resend' },
    });

    const screen = render(<ChatScreen />);

    expect(screen.queryByText(SEND_FAILED)).toBeNull();
    expect(screen.queryByLabelText('Retry sending message')).toBeNull();
  });

  it("dismissing its own failure leaves another conversation's alone", () => {
    seedThread();
    useChatExecutionStore.getState().setSendError(SEND_FAILED, { conversationId: 'thread-2' });
    render(<ChatScreen />);

    act(() => useChatExecutionStore.getState().clearErrorFor('thread-1'));

    expect(useChatExecutionStore.getState().error).toBe(SEND_FAILED);
  });

  it('offers to send the draft again only while the composer still holds it', () => {
    seedThread();
    useChatExecutionStore.getState().setSendError(SEND_FAILED, {
      conversationId: 'thread-1',
      retry: { kind: 'resend' },
    });
    const screen = render(<ChatScreen />);
    expect(screen.getByText(SEND_FAILED)).toBeTruthy();
    expect(screen.queryByLabelText('Retry sending message')).toBeNull();

    act(() => mockComposerProps.onRefusedSendChange(true));
    fireEvent.press(screen.getByLabelText('Retry sending message'));

    expect(mockRetrySend).toHaveBeenCalledTimes(1);
    expect(useChatExecutionStore.getState().error).toBeNull();
  });

  it('regenerates the stored question when the turn itself failed', () => {
    const retryMessage = jest.fn();
    seedThread([QUESTION]);
    useChatExecutionStore.setState({ retryMessage });
    useChatExecutionStore.getState().setSendError('The reply stopped.', {
      conversationId: 'thread-1',
      retry: { kind: 'regenerate', messageId: QUESTION.id },
    });
    const screen = render(<ChatScreen />);

    fireEvent.press(screen.getByLabelText('Retry sending message'));

    expect(retryMessage).toHaveBeenCalledWith('thread-1', QUESTION.id);
    expect(mockRetrySend).not.toHaveBeenCalled();
  });

  it('offers no Retry when there is nothing in this conversation to retry', () => {
    seedThread([QUESTION]);
    useChatExecutionStore.getState().setSendError('The reply stopped.', {
      conversationId: 'thread-1',
      retry: { kind: 'regenerate', messageId: 'gone' },
    });
    const screen = render(<ChatScreen />);
    act(() => mockComposerProps.onRefusedSendChange(true));

    expect(screen.getByText('The reply stopped.')).toBeTruthy();
    expect(screen.queryByLabelText('Retry sending message')).toBeNull();
  });

  it('a failure with no retry shows no Retry even with a refused draft', () => {
    seedThread([QUESTION]);
    useChatExecutionStore.getState().setSendError('This model cannot read images.', {
      conversationId: 'thread-1',
    });
    const screen = render(<ChatScreen />);
    act(() => mockComposerProps.onRefusedSendChange(true));

    expect(screen.queryByLabelText('Retry sending message')).toBeNull();
  });
});

describe('a typed picture request on Free inside a Cloud chat', () => {
  const PICTURE = 'Generate an image of a red bicycle';
  let alertSpy: jest.SpyInstance;
  let restore: () => void;

  beforeEach(() => {
    alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    const { selectedModel, selectedProvider } = useModelStore.getState();
    const { appMode } = useChatAppModeStore.getState();
    const { cloudUnlocked } = useWaitlistStore.getState();
    const { isClerkLoaded, isClerkSignedIn, clerkUserId } = useAuthStore.getState();
    __resetCloudAccountSessionForTests();
    activateCloudAccount('send-owner');
    useAuthStore.setState({
      isClerkLoaded: true,
      isClerkSignedIn: true,
      clerkUserId: 'send-owner',
    });
    useWaitlistStore.setState({ cloudUnlocked: true });
    useChatAppModeStore.setState({ appMode: 'cloud' });
    useTierStore.setState({ tier: 'free', capabilityHandshakeReceived: true });
    useModelStore.getState().setModel(requireMobileCloudModel().id);
    seedThread([QUESTION], 'cloud');
    mockImageRequest = {
      status: 'blocked',
      code: 'plan_required',
      prompt: PICTURE,
      sendAsChat: true,
      alert: { title: 'Image generation is not included', message: 'Not in your plan.' },
    };
    restore = () => {
      mockImageRequest = null;
      useTierStore.setState({ capabilityHandshakeReceived: false });
      useAuthStore.setState({ isClerkLoaded, isClerkSignedIn, clerkUserId });
      useWaitlistStore.setState({ cloudUnlocked });
      useChatAppModeStore.setState({ appMode });
      useModelStore.setState({ selectedModel, selectedProvider });
      __resetCloudAccountSessionForTests();
    };
  });

  afterEach(() => {
    restore();
    alertSpy.mockRestore();
  });

  it('is sent as a chat turn with the chosen model when no free image model is offered', async () => {
    mockFreeImageOfferFor.mockResolvedValue({ status: 'chat' });
    const sendMessage = jest.fn().mockResolvedValue(true);
    useChatExecutionStore.setState({ sendMessage });
    render(<ChatScreen />);

    let accepted: unknown;
    await act(async () => {
      accepted = await mockComposerProps.onSend(PICTURE);
    });

    expect(accepted).toBe(true);
    expect(mockRunImageGenerationTurn).not.toHaveBeenCalled();
    expect(sendMessage).toHaveBeenCalledTimes(1);
    expect(sendMessage).toHaveBeenCalledWith(
      'thread-1',
      PICTURE,
      useModelStore.getState().selectedModel,
      undefined,
      expect.anything(),
    );
    expect(alertSpy).not.toHaveBeenCalled();
  });

  it('keeps the alert and sends nothing when the request was not a typed one', async () => {
    const { sendAsChat: _sendAsChat, ...explicit } = mockImageRequest as Record<string, unknown>;
    mockImageRequest = explicit;
    mockFreeImageOfferFor.mockResolvedValue({ status: 'not_offered' });
    const sendMessage = jest.fn().mockResolvedValue(true);
    useChatExecutionStore.setState({ sendMessage });
    render(<ChatScreen />);

    let accepted: unknown;
    await act(async () => {
      accepted = await mockComposerProps.onSend('a red bicycle');
    });

    expect(accepted).toBe(false);
    expect(sendMessage).not.toHaveBeenCalled();
    expect(alertSpy).toHaveBeenCalledWith('Image generation is not included', 'Not in your plan.');
  });
});

describe('a typed picture request inside a Cloud chat before the plan is known', () => {
  const PICTURE = 'Generate an image of a red bicycle';
  const { refreshTier } = useTierStore.getState();
  const refreshPlan = jest.fn<Promise<boolean>, []>();
  const resolveImageRequest = jest.fn();
  const { mediaMode } = useChatViewStore.getState();
  let answerPlan: (tier: 'free' | 'max', grantedCapabilities: string[]) => void;
  let alertSpy: jest.SpyInstance;
  let restore: () => void;

  beforeEach(() => {
    alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    const { selectedModel, selectedProvider, newChatModels, newChatModelOwner } =
      useModelStore.getState();
    const { appMode } = useChatAppModeStore.getState();
    const { cloudUnlocked } = useWaitlistStore.getState();
    const { isClerkLoaded, isClerkSignedIn, clerkUserId } = useAuthStore.getState();
    __resetCloudAccountSessionForTests();
    activateCloudAccount('send-owner');
    useAuthStore.setState({
      isClerkLoaded: true,
      isClerkSignedIn: true,
      clerkUserId: 'send-owner',
    });
    useWaitlistStore.setState({ cloudUnlocked: true });
    useChatAppModeStore.setState({ appMode: 'cloud' });
    refreshPlan.mockImplementation(
      () =>
        new Promise<boolean>((resolve) => {
          answerPlan = (tier, grantedCapabilities) => {
            useTierStore.setState({
              tier,
              grantedCapabilities,
              lastRefreshedAt: '2026-12-20T00:00:00.000Z',
            });
            resolve(true);
          };
        }),
    );
    useTierStore.setState({
      tier: 'free',
      grantedCapabilities: [],
      capabilityHandshakeReceived: false,
      lastRefreshedAt: null,
      isRefreshing: false,
      refreshTier: refreshPlan,
    });
    useModelStore.getState().setModel(requireMobileCloudModel().id);
    seedThread([QUESTION], 'cloud');
    resolveImageRequest.mockImplementation((input: { subscriptionTier: string }) =>
      input.subscriptionTier === 'free'
        ? {
            status: 'blocked',
            code: 'plan_required',
            prompt: PICTURE,
            sendAsChat: true,
            alert: { title: 'Image generation is not included', message: 'Not in your plan.' },
          }
        : { status: 'ready', prompt: PICTURE, model: 'fixture-image-model', ownerId: 'send-owner' },
    );
    mockImageRequest = resolveImageRequest;
    restore = () => {
      mockImageRequest = null;
      useTierStore.setState({ refreshTier, lastRefreshedAt: null, grantedCapabilities: [] });
      useChatExecutionStore.setState({ planWait: null });
      useChatViewStore.setState({ mediaMode });
      useAuthStore.setState({ isClerkLoaded, isClerkSignedIn, clerkUserId });
      useWaitlistStore.setState({ cloudUnlocked });
      useChatAppModeStore.setState({ appMode });
      useModelStore.setState({
        selectedModel,
        selectedProvider,
        newChatModels,
        newChatModelOwner,
        conversationModelShown: false,
      });
      __resetCloudAccountSessionForTests();
    };
  });

  afterEach(() => {
    restore();
    alertSpy.mockRestore();
  });

  async function sendBeforePlan(sendMessage: jest.Mock) {
    useChatExecutionStore.setState({ sendMessage });
    const screen = render(<ChatScreen />);
    let accepted: unknown;
    const sending = (async () => {
      accepted = await mockComposerProps.onSend(PICTURE);
    })();
    await waitFor(() => expect(refreshPlan).toHaveBeenCalledTimes(1));
    expect(useChatExecutionStore.getState().planWait).toEqual({
      conversationId: 'thread-1',
      content: PICTURE,
    });
    expect(screen.getByTestId('chat-plan-wait')).toBeTruthy();
    expect(mockFreeImageOfferFor).not.toHaveBeenCalled();
    expect(mockRunImageGenerationTurn).not.toHaveBeenCalled();
    expect(sendMessage).not.toHaveBeenCalled();
    return async (
      tier: 'free' | 'max',
      grantedCapabilities: string[],
      beforeAnswer?: () => void,
    ) => {
      // Rendering and effects settle before the send resumes, as they do on a device.
      act(() => {
        beforeAnswer?.();
        answerPlan(tier, grantedCapabilities);
      });
      await act(async () => {
        await sending;
      });
      expect(useChatExecutionStore.getState().planWait).toBeNull();
      return accepted;
    };
  }

  it('shows the plan wait, then goes to the image flow, not to chat, when a paid plan arrives', async () => {
    const sendMessage = jest.fn().mockResolvedValue(true);
    const answer = await sendBeforePlan(sendMessage);
    await answer('max', ['canUseImages']);

    expect(mockRunImageGenerationTurn).toHaveBeenCalledTimes(1);
    expect(mockRunImageGenerationTurn).toHaveBeenCalledWith(
      expect.objectContaining({
        conversationId: 'thread-1',
        prompt: PICTURE,
        model: 'fixture-image-model',
      }),
    );
    expect(sendMessage).not.toHaveBeenCalled();
    expect(alertSpy).not.toHaveBeenCalled();
  });

  it('starts one picture when a picture follow-up is tapped twice while the plan loads', async () => {
    let loading: Promise<boolean> | null = null;
    refreshPlan.mockImplementation(() => {
      loading ??= new Promise<boolean>((resolve) => {
        answerPlan = (tier, grantedCapabilities) => {
          useTierStore.setState({
            tier,
            grantedCapabilities,
            lastRefreshedAt: '2026-12-20T00:00:00.000Z',
          });
          resolve(true);
        };
      });
      return loading;
    });
    const sendMessage = jest.fn().mockResolvedValue(true);
    useChatExecutionStore.setState({ sendMessage });
    render(<ChatScreen />);

    act(() => mockMessageListProps.onFollowUp?.(PICTURE));
    await waitFor(() => expect(refreshPlan).toHaveBeenCalledTimes(1));
    act(() => mockMessageListProps.onFollowUp?.(PICTURE));
    await act(async () => {
      answerPlan('max', ['canUseImages']);
    });
    await act(async () => {});

    expect(mockRunImageGenerationTurn).toHaveBeenCalledTimes(1);
    expect(sendMessage).not.toHaveBeenCalled();
    expect(useChatExecutionStore.getState().planWait).toBeNull();
  });

  it('goes out as chat when Free arrives with no free image model', async () => {
    mockFreeImageOfferFor.mockResolvedValue({ status: 'chat' });
    const sendMessage = jest.fn().mockResolvedValue(true);
    const answer = await sendBeforePlan(sendMessage);
    const accepted = await answer('free', []);

    expect(accepted).toBe(true);
    expect(mockRunImageGenerationTurn).not.toHaveBeenCalled();
    expect(sendMessage).toHaveBeenCalledTimes(1);
    expect(sendMessage).toHaveBeenCalledWith(
      'thread-1',
      PICTURE,
      useModelStore.getState().selectedModel,
      undefined,
      expect.anything(),
    );
  });

  it('is offered the free image model when Free arrives with one', async () => {
    mockFreeImageOfferFor.mockResolvedValue({
      status: 'offered',
      model: 'fixture-free-image-model',
      prompt: PICTURE,
    });
    const sendMessage = jest.fn().mockResolvedValue(true);
    const answer = await sendBeforePlan(sendMessage);
    await answer('free', []);

    expect(sendMessage).toHaveBeenCalledTimes(1);
    expect(sendMessage).toHaveBeenCalledWith(
      'thread-1',
      PICTURE,
      'fixture-free-image-model',
      undefined,
      expect.anything(),
    );
    expect(mockRunImageGenerationTurn).not.toHaveBeenCalled();
  });

  it('goes to the image flow when the paid plan brings back another new-chat model', async () => {
    const shown = useModelStore.getState().selectedModel;
    const remembered = requireMobileCloudModel(
      (model) => model.id !== shown && canAccessCloudModelForTier(model.id, 'free'),
    ).id;
    useModelStore.setState({
      newChatModels: { ...useModelStore.getState().newChatModels, cloud: remembered },
    });
    const sendMessage = jest.fn().mockResolvedValue(true);
    const answer = await sendBeforePlan(sendMessage);
    await answer('max', ['canUseImages']);

    expect(useModelStore.getState().selectedModel).toBe(remembered);
    expect(mockRunImageGenerationTurn).toHaveBeenCalledTimes(1);
    expect(sendMessage).not.toHaveBeenCalled();
    expect(alertSpy).not.toHaveBeenCalled();
  });

  it('goes to the image flow when the paid plan lets the thread show its own model', async () => {
    const paidOnly = requireMobileCloudModel(
      (model) => !canAccessCloudModelForTier(model.id, 'free'),
      'Mobile Cloud model outside Free',
    ).id;
    useChatStore.setState((state) => ({
      conversations: state.conversations.map((conversation) => ({
        ...conversation,
        model: paidOnly,
      })),
    }));
    const sendMessage = jest.fn().mockResolvedValue(true);
    const answer = await sendBeforePlan(sendMessage);
    const shown = useModelStore.getState().selectedModel;
    expect(shown).not.toBe(paidOnly);
    await answer('max', ['canUseImages']);

    expect(useModelStore.getState().selectedModel).toBe(paidOnly);
    expect(mockRunImageGenerationTurn).toHaveBeenCalledTimes(1);
    expect(sendMessage).not.toHaveBeenCalled();
  });

  it('sends nothing when the account changes while the plan loads', async () => {
    const sendMessage = jest.fn().mockResolvedValue(true);
    const answer = await sendBeforePlan(sendMessage);
    const accepted = await answer('max', ['canUseImages'], () => {
      activateCloudAccount('another-owner');
    });

    expect(accepted).toBe(false);
    expect(mockRunImageGenerationTurn).not.toHaveBeenCalled();
    expect(mockFreeImageOfferFor).not.toHaveBeenCalled();
    expect(sendMessage).not.toHaveBeenCalled();
    expect(useChatExecutionStore.getState().error).toBeNull();
  });

  it('ends with the plan message, not the media one, when the plan request fails and a later one would succeed', async () => {
    refreshPlan.mockRejectedValueOnce(new Error('plan request timed out'));
    refreshPlan.mockImplementation(async () => {
      useTierStore.setState({
        tier: 'max',
        grantedCapabilities: ['canUseImages'],
        lastRefreshedAt: '2026-12-20T00:00:00.000Z',
      });
      return true;
    });
    render(<ChatScreen />);

    let accepted: unknown;
    await act(async () => {
      accepted = await mockComposerProps.onSend(PICTURE);
    });

    expect(accepted).toBe(false);
    expect(refreshPlan).toHaveBeenCalledTimes(1);
    expect(mockFreeImageOfferFor).not.toHaveBeenCalled();
    expect(mockRunImageGenerationTurn).not.toHaveBeenCalled();
    expect(useChatExecutionStore.getState().error).toBe(PLAN_NOT_LOADED_MESSAGE);
    expect(useChatExecutionStore.getState().errorRetry).toBeNull();
    expect(useChatExecutionStore.getState().errorConversationId).toBe('thread-1');
    expect(useChatExecutionStore.getState().planWait).toBeNull();
  });

  it.each([
    ['an /image request', '/image a red bicycle', 'text'],
    ['the Image mode', PICTURE, 'image'],
  ] as const)('does not wait for the plan for %s', async (_label, text, mode) => {
    useChatViewStore.setState({ mediaMode: mode });
    mockFreeImageOfferFor.mockResolvedValue({ status: 'not_offered' });
    useChatExecutionStore.setState({ sendMessage: jest.fn().mockResolvedValue(true) });
    render(<ChatScreen />);

    let sending: unknown;
    act(() => {
      sending = mockComposerProps.onSend(text);
    });
    expect(resolveImageRequest).toHaveBeenCalledWith(
      expect.objectContaining({ text: text.trim(), subscriptionTier: 'free' }),
    );
    await act(async () => {
      await sending;
    });

    expect(refreshPlan).not.toHaveBeenCalled();
    expect(useChatExecutionStore.getState().planWait).toBeNull();
  });

  it('answers at once when the plan is already known', async () => {
    useTierStore.setState({ tier: 'max', lastRefreshedAt: '2026-12-20T00:00:00.000Z' });
    mockEnsureCloudSendConsent.mockResolvedValue(undefined);
    useChatExecutionStore.setState({ sendMessage: jest.fn().mockResolvedValue(true) });
    render(<ChatScreen />);

    let sending: unknown;
    act(() => {
      sending = mockComposerProps.onSend(PICTURE);
    });
    expect(resolveImageRequest).toHaveBeenCalledWith(
      expect.objectContaining({ subscriptionTier: 'max' }),
    );
    await act(async () => {
      await sending;
    });

    expect(refreshPlan).not.toHaveBeenCalled();
    expect(mockRunImageGenerationTurn).toHaveBeenCalledTimes(1);
  });

  it('takes the free image offer when Free arrives after a paid tier was assumed and the shown model changes', async () => {
    const shown = useModelStore.getState().selectedModel;
    const remembered = requireMobileCloudModel(
      (model) => model.id !== shown && canAccessCloudModelForTier(model.id, 'free'),
    ).id;
    useModelStore.setState({
      newChatModels: { ...useModelStore.getState().newChatModels, cloud: remembered },
    });
    useTierStore.setState({ tier: 'max' });
    mockFreeImageOfferFor.mockResolvedValue({
      status: 'offered',
      model: 'fixture-free-image-model',
      prompt: PICTURE,
    });
    const sendMessage = jest.fn().mockResolvedValue(true);
    const answer = await sendBeforePlan(sendMessage);
    await answer('free', []);

    expect(useModelStore.getState().selectedModel).toBe(remembered);
    expect(mockFreeImageOfferFor).toHaveBeenCalledTimes(1);
    expect(sendMessage).toHaveBeenCalledTimes(1);
    expect(sendMessage).toHaveBeenCalledWith(
      'thread-1',
      PICTURE,
      'fixture-free-image-model',
      undefined,
      expect.anything(),
    );
    expect(mockRunImageGenerationTurn).not.toHaveBeenCalled();
  });
});

describe('a quoted reply', () => {
  it('stays on screen when the send is refused and clears once one is accepted', async () => {
    const sendMessage = jest.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    seedThread([QUESTION]);
    useChatExecutionStore.setState({ sendMessage });
    const screen = render(<ChatScreen />);
    act(() => mockMessageListProps.onQuoteReply(QUESTION));
    expect(screen.getByLabelText('Dismiss reply')).toBeTruthy();

    await act(async () => {
      await mockComposerProps.onSend('What about Q3?');
    });
    expect(sendMessage).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText('Dismiss reply')).toBeTruthy();

    await act(async () => {
      await mockComposerProps.onSend('What about Q3?');
    });
    expect(sendMessage).toHaveBeenCalledTimes(2);
    expect(screen.queryByLabelText('Dismiss reply')).toBeNull();
  });

  it('names a quoted answer by the model display name, never its registry ID', async () => {
    useTierStore.setState({ tier: 'max' });
    const model = requireMobileCloudModel((candidate) => {
      const name = getShortDisplayName(candidate.id, 'max');
      return name !== candidate.id && name !== UNKNOWN_MODEL_LABEL;
    }, 'Mobile Cloud model whose display name differs from its ID');
    const displayName = getShortDisplayName(model.id, 'max');
    const answer = {
      id: 'assistant-1',
      role: 'assistant',
      content: 'The capital of Australia is Canberra.',
      model: model.id,
      createdAt: '2026-06-20T00:00:01.000Z',
    };
    const sendMessage = jest.fn().mockResolvedValue(true);
    seedThread([QUESTION, answer]);
    useChatExecutionStore.setState({ sendMessage });
    const screen = render(<ChatScreen />);
    act(() => mockMessageListProps.onQuoteReply(answer));
    expect(screen.getByText(displayName)).toBeTruthy();

    await act(async () => {
      await mockComposerProps.onSend('And its population?');
    });

    const sentText = sendMessage.mock.calls[0]?.[1] as string;
    expect(sentText.startsWith(`> ${displayName}: ${answer.content}`)).toBe(true);
    expect(sentText).not.toContain(model.id);
  });

  it('quotes a Markdown answer as one plain line, in the reply bar and in the sent text', async () => {
    const answer = {
      id: 'assistant-2',
      role: 'assistant',
      content: [
        '# The History of Canals',
        '',
        'A canal is a deceptively **simple** idea: dig a channel and let water carry the load.',
      ].join('\n'),
      createdAt: '2026-06-20T00:00:01.000Z',
    };
    const plain =
      'The History of Canals A canal is a deceptively simple idea: dig a channel and let water carry the load.';
    const sendMessage = jest.fn().mockResolvedValue(true);
    seedThread([QUESTION, answer]);
    useChatExecutionStore.setState({ sendMessage });
    const screen = render(<ChatScreen />);
    act(() => mockMessageListProps.onQuoteReply(answer));
    expect(screen.getByText(plain)).toBeTruthy();

    await act(async () => {
      await mockComposerProps.onSend('Reply with one word: ok');
    });

    const sentText = sendMessage.mock.calls[0]?.[1] as string;
    expect(sentText).toBe(`> Assistant: ${plain}\n\nReply with one word: ok`);
  });

  it('cuts a long quote to one short line with an ellipsis', () => {
    const long = `## Locks\n\n${'Water rises and falls in the chamber. '.repeat(10)}`;
    const text = quotedReplyText(long);
    expect(text).not.toContain('\n');
    expect(text.startsWith('Locks Water rises')).toBe(true);
    expect(text.endsWith('...')).toBe(true);
    expect(text.length).toBeLessThanOrEqual(153);
  });

  it('falls back to Assistant when the quoted model is not in the catalog', () => {
    expect(quotedReplyAuthor({ role: 'assistant', model: 'retired-model-id' })).toBe('Assistant');
    expect(quotedReplyAuthor({ role: 'assistant' })).toBe('Assistant');
    expect(quotedReplyAuthor({ role: 'user', model: 'retired-model-id' })).toBe('You');
  });
});

describe('a Local reply the built-in model could not give', () => {
  const SYSTEM_MODEL_ID = platformSystemModelId('ios')!;
  const DOWNLOADED_MODEL = LOCAL_MODEL_LIST.find(
    (model) => (model.fileSizeBytes ?? 0) > 0 && model.id !== DEFAULT_LOCAL_MODEL_ID,
  )!;
  const SYSTEM_FAILED =
    'Apple Intelligence could not finish this reply on this device. Try again, or choose another on-device model.';

  function seedSystemModelThread(includeFailedReply = true): void {
    useChatStore.setState({
      conversations: [
        {
          id: 'thread-1',
          title: 'Quarterly plan',
          createdAt: '2026-06-20T00:00:00.000Z',
          updatedAt: '2026-06-20T00:00:00.000Z',
          messageCount: 1,
          pinned: false,
          model: SYSTEM_MODEL_ID,
          executionMode: 'local',
        },
      ],
      messages: {
        'thread-1': includeFailedReply
          ? [
              QUESTION,
              {
                id: 'failed-system-reply',
                role: 'assistant',
                content: '',
                model: SYSTEM_MODEL_ID,
                createdAt: '2026-06-20T00:00:01.000Z',
                metadata: { streamError: { message: SYSTEM_FAILED } },
              },
            ]
          : [QUESTION],
      },
    } as never);
    useModelStore.setState({ selectedModel: SYSTEM_MODEL_ID, selectedProvider: 'local' });
    useChatExecutionStore.getState().setSendError(SYSTEM_FAILED, {
      conversationId: 'thread-1',
      retry: { kind: 'regenerate', messageId: QUESTION.id },
    });
  }

  beforeEach(() => {
    useSystemModelSession.setState({ failedModelIds: [], unreadySinceFailureIds: [] });
    useModelInstallStore.setState({ installedModelIds: [], readySystemModelIds: [] });
  });

  it('offers the model list when nothing else is downloaded', () => {
    useSystemModelSession.setState({ failedModelIds: [SYSTEM_MODEL_ID] });
    seedSystemModelThread();
    const screen = render(<ChatScreen />);

    fireEvent.press(screen.getByLabelText('Open Models'));

    expect(mockPush).toHaveBeenCalledWith('/(app)/models');
  });

  it('offers a downloaded model in one tap', () => {
    useSystemModelSession.setState({ failedModelIds: [SYSTEM_MODEL_ID] });
    useModelInstallStore.setState({ installedModelIds: [DOWNLOADED_MODEL.id] });
    seedSystemModelThread();
    const screen = render(<ChatScreen />);

    const name = getShortDisplayName(DOWNLOADED_MODEL.id, useTierStore.getState().tier);
    expect(screen.getByLabelText(`Use ${name}`)).toBeTruthy();
  });

  it('retains recovery for the failed reply after the composer changes models', () => {
    const retryMessage = jest.fn();
    useSystemModelSession.setState({ failedModelIds: [SYSTEM_MODEL_ID] });
    seedSystemModelThread();
    useModelStore.setState({ selectedModel: DEFAULT_LOCAL_MODEL_ID, selectedProvider: 'local' });
    useChatExecutionStore.setState({ retryMessage });
    const screen = render(<ChatScreen />);

    fireEvent.press(screen.getByLabelText('Open Models'));
    expect(mockPush).toHaveBeenCalledWith('/(app)/models');
    act(() => useChatExecutionStore.getState().clearErrorFor('thread-1'));
    expect(screen.getByLabelText('Open Models')).toBeTruthy();

    act(() => useModelInstallStore.setState({ installedModelIds: [DOWNLOADED_MODEL.id] }));
    const name = getShortDisplayName(DOWNLOADED_MODEL.id, useTierStore.getState().tier);
    fireEvent.press(screen.getByLabelText(`Use ${name}`));
    expect(retryMessage).toHaveBeenCalledWith(
      'thread-1',
      'failed-system-reply',
      DOWNLOADED_MODEL.id,
    );
  });

  it('keeps the plain failure while the built-in model has not failed this session', () => {
    seedSystemModelThread(false);
    const screen = render(<ChatScreen />);

    expect(screen.getByText(SYSTEM_FAILED)).toBeTruthy();
    expect(screen.queryByLabelText('Open Models')).toBeNull();
  });
});

describe('a message Reduce sensitive content refuses inside a chat', () => {
  let alertSpy: jest.SpyInstance;

  beforeEach(() => {
    useSettingsStore.setState({ reduceSensitiveContent: true });
    alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  });

  afterEach(() => {
    mockImageRequest = null;
    useSettingsStore.setState({ reduceSensitiveContent: false });
    alertSpy.mockRestore();
  });

  function readyImageRequest(prompt: string) {
    mockImageRequest = {
      status: 'ready',
      prompt,
      model: 'fixture-image-model',
      ownerId: 'user-1',
    };
  }

  it('makes no image and says why', async () => {
    seedThread([QUESTION]);
    readyImageRequest('explicit sexual content');
    render(<ChatScreen />);

    let accepted: unknown;
    await act(async () => {
      accepted = await mockComposerProps.onSend('explicit sexual content');
    });

    expect(accepted).toBe(false);
    expect(mockRunImageGenerationTurn).not.toHaveBeenCalled();
    expect(alertSpy).toHaveBeenCalledTimes(1);
    expect(alertSpy).toHaveBeenCalledWith(
      'Content not available',
      REDUCED_SENSITIVE_CONTENT_REFUSAL,
    );
  });

  it('sends nothing for a refused text message and shows the alert once', async () => {
    const sendMessage = jest.fn().mockResolvedValue(true);
    seedThread([QUESTION]);
    useChatExecutionStore.setState({ sendMessage });
    render(<ChatScreen />);

    await act(async () => {
      await mockComposerProps.onSend('explicit sexual content');
    });

    expect(sendMessage).not.toHaveBeenCalled();
    expect(alertSpy).toHaveBeenCalledTimes(1);
  });

  it('still makes an image it allows', async () => {
    seedThread([QUESTION]);
    readyImageRequest('A lighthouse at dawn');
    render(<ChatScreen />);

    await act(async () => {
      await mockComposerProps.onSend('A lighthouse at dawn');
    });

    expect(mockRunImageGenerationTurn).toHaveBeenCalledTimes(1);
    expect(mockRunImageGenerationTurn).toHaveBeenCalledWith(
      expect.objectContaining({ conversationId: 'thread-1', prompt: 'A lighthouse at dawn' }),
    );
    expect(alertSpy).not.toHaveBeenCalled();
  });
});

describe('a picture or video asked for inside a chat before sharing with AI providers is allowed', () => {
  let alertSpy: jest.SpyInstance;

  beforeEach(() => {
    alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    mockRunImageGenerationTurn.mockImplementation(async (input: { onStarted?: () => void }) => {
      input.onStarted?.();
      return { status: 'completed', assistantMessageId: 'answer-1' };
    });
    mockRunVideoGenerationTurn.mockImplementation(async (input: { onStarted?: () => void }) => {
      input.onStarted?.();
      return { status: 'completed', assistantMessageId: 'answer-1' };
    });
  });

  afterEach(() => {
    mockImageRequest = null;
    mockVideoRequest = null;
    alertSpy.mockRestore();
  });

  function readyImage(prompt: string) {
    mockImageRequest = { status: 'ready', prompt, model: 'fixture-image-model', ownerId: 'user-1' };
  }

  function readyVideo(prompt: string) {
    mockVideoRequest = { status: 'ready', prompt, model: 'fixture-video-model', ownerId: 'user-1' };
  }

  async function send(text: string, attachments?: Attachment[]): Promise<unknown> {
    let accepted: unknown;
    await act(async () => {
      accepted = await mockComposerProps.onSend(text, attachments);
    });
    return accepted;
  }

  it('reports a declined attachment send in an existing Cloud chat without recording a turn', async () => {
    mockEnsureCloudSendConsent.mockRejectedValue(new CloudProviderConsentDeclinedError());
    const { selectedModel, selectedProvider } = useModelStore.getState();
    const { appMode } = useChatAppModeStore.getState();
    const { cloudUnlocked } = useWaitlistStore.getState();
    const { isClerkLoaded, isClerkSignedIn, clerkUserId } = useAuthStore.getState();
    __resetCloudAccountSessionForTests();
    activateCloudAccount('send-owner');
    useAuthStore.setState({
      isClerkLoaded: true,
      isClerkSignedIn: true,
      clerkUserId: 'send-owner',
    });
    useWaitlistStore.setState({ cloudUnlocked: true });
    useChatAppModeStore.setState({ appMode: 'cloud' });
    useTierStore.setState({ tier: 'premium' });
    useModelStore.getState().setModel(requireMobileCloudModel().id);
    seedThread([QUESTION], 'cloud');
    try {
      render(<ChatScreen />);

      await expect(
        send('Keep this draft', [
          {
            id: 'photo',
            uri: 'file:///fixture.jpg',
            mimeType: 'image/jpeg',
            fileName: 'fixture.jpg',
          },
        ]),
      ).resolves.toBe('declined');

      expect(mockEnsureCloudSendConsent).toHaveBeenCalledTimes(1);
      expect(useChatStore.getState().messages['thread-1']).toEqual([QUESTION]);
      expect(useChatExecutionStore.getState().error).toBeNull();
      expect(alertSpy).not.toHaveBeenCalled();
    } finally {
      useAuthStore.setState({ isClerkLoaded, isClerkSignedIn, clerkUserId });
      useWaitlistStore.setState({ cloudUnlocked });
      useChatAppModeStore.setState({ appMode });
      useModelStore.setState({ selectedModel, selectedProvider });
      __resetCloudAccountSessionForTests();
    }
  });

  it.each([
    ['picture', readyImage, mockRunImageGenerationTurn],
    ['video', readyVideo, mockRunVideoGenerationTurn],
  ] as const)(
    'makes no %s, shows no failure and leaves the words in the composer when the person says Not now',
    async (_kind, ready, run) => {
      mockEnsureCloudSendConsent.mockRejectedValue(new CloudProviderConsentDeclinedError());
      seedThread([QUESTION]);
      ready('A lighthouse at dawn');
      render(<ChatScreen />);

      const accepted = await send('A lighthouse at dawn');

      expect(mockEnsureCloudSendConsent).toHaveBeenCalledTimes(1);
      expect(accepted).toBe('declined');
      expect(run).not.toHaveBeenCalled();
      expect(useChatExecutionStore.getState().error).toBeNull();
      expect(useChatStore.getState().messages['thread-1']).toEqual([QUESTION]);
      expect(alertSpy).not.toHaveBeenCalled();
    },
  );

  it.each([
    ['picture', readyImage, 'image', mockRunImageGenerationTurn],
    ['video', readyVideo, 'video', mockRunVideoGenerationTurn],
  ] as const)(
    'says the %s could not be made when the sharing question fails, from the composer and from a follow-up',
    async (_kind, ready, media, run) => {
      const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
      mockEnsureCloudSendConsent.mockRejectedValue(
        new Error('The provider list could not be opened'),
      );
      seedThread([QUESTION]);
      ready('A lighthouse at dawn');
      render(<ChatScreen />);

      try {
        const accepted = await send('A lighthouse at dawn');

        expect(accepted).toBe(false);
        expect(useChatExecutionStore.getState().error).toBe(mediaGenerationFailureMessage(media));

        useChatExecutionStore.setState({ error: null, errorConversationId: null });
        await act(async () => {
          mockMessageListProps.onFollowUp?.('A lighthouse at dawn');
        });

        expect(useChatExecutionStore.getState().error).toBe(mediaGenerationFailureMessage(media));
        expect(run).not.toHaveBeenCalled();
        expect(alertSpy).not.toHaveBeenCalled();
      } finally {
        warn.mockRestore();
      }
    },
  );

  it.each([
    ['picture', readyImage, mockRunImageGenerationTurn],
    ['video', readyVideo, mockRunVideoGenerationTurn],
  ] as const)('makes the %s once sharing is allowed', async (_kind, ready, run) => {
    seedThread([QUESTION]);
    ready('A lighthouse at dawn');
    render(<ChatScreen />);

    const accepted = await send('A lighthouse at dawn');

    expect(mockEnsureCloudSendConsent).toHaveBeenCalledTimes(1);
    expect(accepted).toBe(true);
    expect(run).toHaveBeenCalledTimes(1);
    expect(run).toHaveBeenCalledWith(
      expect.objectContaining({ conversationId: 'thread-1', prompt: 'A lighthouse at dawn' }),
    );
    expect(alertSpy).not.toHaveBeenCalled();
  });
});

describe('a send in a Cloud chat this account has not allowed to share with AI providers', () => {
  let uninstallDoor: () => void;
  let alert: jest.SpyInstance;

  beforeEach(() => {
    __resetCloudAccountSessionForTests();
    activateCloudAccount('send-owner');
    useAuthStore.setState({ isClerkSignedIn: true, clerkUserId: 'send-owner' });
    withdrawCloudProviderConsent();
    useChatAppModeStore.setState({ appMode: 'local' });
    uninstallDoor = installCloudModeDoor();
    useTierStore.setState({ tier: 'premium' });
    useChatStore.setState({
      conversations: [
        {
          id: 'thread-1',
          title: 'Quarterly plan',
          createdAt: '2026-06-20T00:00:00.000Z',
          updatedAt: '2026-06-20T00:00:00.000Z',
          messageCount: 1,
          pinned: false,
          executionMode: 'cloud',
        },
      ],
      messages: { 'thread-1': [QUESTION] },
    } as never);
    alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  });

  afterEach(async () => {
    uninstallDoor();
    alert.mockRestore();
    useAuthStore.setState({ isClerkSignedIn: false, clerkUserId: null });
    useChatAppModeStore.setState({ appMode: 'local' });
    invalidateCloudAccount();
    __resetCloudAccountSessionForTests();
    await ensureCloudProviderConsent();
  });

  async function settle(): Promise<void> {
    await act(async () => {
      for (let i = 0; i < 6; i += 1) await Promise.resolve();
    });
  }

  function sharingQuestions(): unknown[][] {
    return alert.mock.calls.filter(([title]) => title === `${CLOUD_PROVIDER_SHARING_LABEL}?`);
  }

  async function answerLastQuestion(label: string): Promise<void> {
    const questions = sharingQuestions();
    const buttons = questions[questions.length - 1]?.[2] as Array<{
      text: string;
      onPress?: () => void;
    }>;
    buttons.find((button) => button.text === label)?.onPress?.();
    await settle();
  }

  async function sendFromComposer(text: string): Promise<unknown> {
    let accepted: unknown;
    await act(async () => {
      accepted = await mockComposerProps.onSend(text);
    });
    await settle();
    return accepted;
  }

  it.each([
    [
      'storage-unavailable',
      'Could not save the message offline',
      "You're offline. Reconnect and try again. Your message is saved here.",
    ],
    [
      'queue-full',
      'Offline queue is full',
      'Too many messages are queued. Try again after some are sent.',
    ],
  ] as const)(
    'leaves the draft in place when offline admission is %s',
    async (reason, title, message) => {
      const view = render(<ChatScreen />);
      await settle();
      await answerLastQuestion(CLOUD_PROVIDER_CONSENT_ALLOW_LABEL);
      expect(useChatAppModeStore.getState().appMode).toBe('cloud');
      const enqueue = jest.spyOn(offlineQueue, 'enqueue').mockImplementation(() => {
        throw new OfflineQueueAdmissionError(reason);
      });
      try {
        mockIsOnline = false;
        view.rerender(<ChatScreen />);
        expect(await sendFromComposer('Keep this draft.')).toBe(false);
        expect(enqueue).toHaveBeenCalled();
        expect(alert).toHaveBeenCalledWith(title, message);
      } finally {
        enqueue.mockRestore();
      }
    },
  );

  it('keeps temporary chat drafts out of persisted offline storage', async () => {
    useChatStore.setState((state) => ({
      conversations: state.conversations.map((conversation) =>
        conversation.id === 'thread-1' ? { ...conversation, temporary: true } : conversation,
      ),
    }));
    const view = render(<ChatScreen />);
    await settle();
    await answerLastQuestion(CLOUD_PROVIDER_CONSENT_ALLOW_LABEL);
    expect(useChatAppModeStore.getState().appMode).toBe('cloud');
    const enqueue = jest.spyOn(offlineQueue, 'enqueue');
    try {
      mockIsOnline = false;
      view.rerender(<ChatScreen />);
      expect(await sendFromComposer('Keep this temporary draft.')).toBe(false);
      expect(enqueue).not.toHaveBeenCalled();
      expect(alert).toHaveBeenCalledWith(
        'Connect to send in a temporary chat',
        'Reconnect to send this. Your draft is saved here.',
      );
    } finally {
      enqueue.mockRestore();
    }
  });

  it('queues the same text sent twice offline as two turns, as online sends would be', async () => {
    const view = render(<ChatScreen />);
    await settle();
    await answerLastQuestion(CLOUD_PROVIDER_CONSENT_ALLOW_LABEL);
    expect(useChatAppModeStore.getState().appMode).toBe('cloud');
    try {
      mockIsOnline = false;
      view.rerender(<ChatScreen />);
      expect(await sendFromComposer('Yes.')).toBe(true);
      expect(await sendFromComposer('Yes.')).toBe(true);
      const queued = offlineQueue.getQueue();
      expect(queued.map((entry) => entry.content)).toEqual(['Yes.', 'Yes.']);
      const messages = useChatStore.getState().messages['thread-1'] ?? [];
      for (const entry of queued) {
        expect(messages.filter((message) => message.offlineQueueId === entry.id)).toHaveLength(1);
      }
    } finally {
      offlineQueue.clear();
    }
  });

  it('asks again on Send after Not now, keeps the draft, and sends once AGI Cloud is open', async () => {
    const sendMessage = jest.fn().mockResolvedValue(true);
    useChatExecutionStore.setState({ sendMessage });
    render(<ChatScreen />);
    await settle();
    expect(sharingQuestions()).toHaveLength(1);
    await answerLastQuestion(CLOUD_PROVIDER_CONSENT_DECLINE_LABEL);

    expect(await sendFromComposer('Next steps?')).toBe(false);
    expect(sendMessage).not.toHaveBeenCalled();
    expect(sharingQuestions()).toHaveLength(2);

    await answerLastQuestion(CLOUD_PROVIDER_CONSENT_ALLOW_LABEL);
    expect(useChatAppModeStore.getState().appMode).toBe('cloud');

    await sendFromComposer('Next steps?');
    expect(sendMessage).toHaveBeenCalledTimes(1);
    expect(sendMessage.mock.calls[0]?.[1]).toBe('Next steps?');
  });
});

describe('a message for a council', () => {
  const council: ArmedCouncil = {
    choice: 'default',
    name: null,
    config: null,
    limit: { unit: 'plan_percent', value: 12 },
    counted: { objectiveChars: 0, denseChars: 0, chat: ' ' },
  };
  const REFUSAL = 'A council is already working in this chat. Wait for it, or stop it first.';

  beforeEach(() => {
    useChatAppModeStore.setState({ appMode: 'cloud' });
    useCouncilComposerStore.setState({ armed: { 'thread-1': council } });
    seedThread([QUESTION], 'cloud');
  });

  afterEach(() => {
    useCouncilComposerStore.setState({ armed: {} });
    useChatAppModeStore.setState({ appMode: 'local' });
  });

  it('starts it in this chat, never as an ordinary turn, and turns Council off again', async () => {
    const sendMessage = jest.fn().mockResolvedValue(true);
    useChatExecutionStore.setState({ sendMessage });
    mockStartCouncilTurn.mockResolvedValue({ started: true });
    render(<ChatScreen />);
    await act(async () => {
      expect(await mockComposerProps.onSend('Rewrite it?', undefined, council)).toBe(true);
    });
    expect(mockStartCouncilTurn).toHaveBeenCalledWith(
      expect.objectContaining({
        conversationId: 'thread-1',
        objective: 'Rewrite it?',
        council,
      }),
    );
    expect(sendMessage).not.toHaveBeenCalled();
    expect(useCouncilComposerStore.getState().armed).toEqual({});
  });

  it('shows the reason of a refusal and keeps Council armed for the draft it gives back', async () => {
    mockStartCouncilTurn.mockResolvedValue({ started: false, message: REFUSAL });
    const screen = render(<ChatScreen />);
    await act(async () => {
      expect(await mockComposerProps.onSend('Rewrite it?', undefined, council)).toBe(false);
    });
    expect(screen.getByText(REFUSAL)).toBeTruthy();
    expect(useCouncilComposerStore.getState().armed).toEqual({ 'thread-1': council });
  });

  it('leaves a message that was not meant for it an ordinary turn', async () => {
    const sendMessage = jest.fn().mockResolvedValue(true);
    useChatExecutionStore.setState({ sendMessage });
    render(<ChatScreen />);
    await act(async () => {
      await mockComposerProps.onSend('And the tests?');
    });
    expect(mockStartCouncilTurn).not.toHaveBeenCalled();
    expect(sendMessage).toHaveBeenCalledTimes(1);
  });
});
