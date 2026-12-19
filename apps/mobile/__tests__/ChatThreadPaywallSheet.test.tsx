/* eslint-disable @typescript-eslint/no-require-imports */
import React from 'react';
import { act, render, screen } from '@testing-library/react-native';

jest.mock('@clerk/expo', () => ({
  useSession: () => ({ session: null }),
  useUser: () => ({ user: null }),
}));

jest.mock('expo-router', () => ({
  ...jest.requireActual('@/__mocks__/expo-router.mock').expoRouterMock(),
  useRouter: () => ({
    push: jest.fn(),
    replace: jest.fn(),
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
  useNetworkStatus: () => ({ isOnline: true, isReconnecting: false, queueSize: 0 }),
}));

jest.mock('@/src/navigation/openNearestDrawer', () => ({
  openNearestDrawer: jest.fn(),
}));

jest.mock('@/src/features/voice/hooks/useVoiceOutputOwner', () => ({
  useVoiceOutputOwner: () => ({
    stop: jest.fn(async () => undefined),
    dispose: jest.fn(async () => undefined),
  }),
}));

jest.mock('@/src/features/chat/components/Composer/Composer', () => {
  const { View } = require('react-native');
  return { Composer: () => <View testID="composer" /> };
});

jest.mock('@/src/features/chat/components/AddToChatSheet', () => {
  const { View } = require('react-native');
  return { AddToChatSheet: () => <View /> };
});

jest.mock('@/src/features/model-picker/components/ModelPickerSheet', () => {
  const { View } = require('react-native');
  return { ModelPickerSheet: () => <View /> };
});

interface MockPaywallProps {
  feature: string;
  requiredTier: string;
  openOnMount?: boolean;
  onDismiss: () => void;
}
let mockPaywallProps: MockPaywallProps | null = null;
jest.mock('@/src/features/chat/components/PaywallBottomSheet', () => {
  const { View } = require('react-native');
  return {
    PaywallBottomSheet: (props: MockPaywallProps) => {
      mockPaywallProps = props;
      return <View testID="paywall-sheet" />;
    },
  };
});

jest.mock('@/src/features/chat/components/StyleSelector', () => {
  const { View } = require('react-native');
  return { StyleSelector: () => <View /> };
});

jest.mock('@/src/features/chat/components/MessageList', () => {
  const { View } = require('react-native');
  return { MessageList: () => <View testID="message-list" /> };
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

import ChatScreen from '../app/(app)/chat/[id]';
import { useChatExecutionStore, useChatStore } from '../stores/chatStore';
import type { PaywallErrorState } from '../stores/chatStore';

const IMAGE_PAYWALL: PaywallErrorState = {
  feature: 'image_generation',
  requiredTier: 'premium',
  reason: 'Image generation is not part of this plan.',
  code: null,
  recoveryAction: 'upgrade',
};

function seedLocalThread(): void {
  useChatStore.setState({
    conversations: [
      {
        id: 'thread-1',
        title: 'Local notes',
        createdAt: '2026-06-20T00:00:00.000Z',
        updatedAt: '2026-06-20T00:00:00.000Z',
        messageCount: 0,
        pinned: false,
        executionMode: 'local',
      },
    ],
    messages: { 'thread-1': [] },
    missingConversationId: null,
    messageLoadErrorConversationId: null,
  } as never);
}

beforeEach(() => {
  mockPaywallProps = null;
  useChatExecutionStore.setState({
    error: null,
    failureCode: null,
    paywallError: null,
    providerConsentError: null,
    freeCapacityError: null,
    errorConversationId: null,
    errorRetry: null,
  });
  seedLocalThread();
});

describe('the paywall sheet of a conversation', () => {
  it('is not mounted while the conversation has no paywall error', () => {
    render(<ChatScreen />);

    expect(screen.queryByTestId('paywall-sheet')).toBeNull();
    expect(mockPaywallProps).toBeNull();
  });

  it('opens with the error it was given, never a fallback plan message', () => {
    render(<ChatScreen />);

    act(() => useChatExecutionStore.getState().setPaywallError(IMAGE_PAYWALL, 'thread-1'));

    expect(screen.getByTestId('paywall-sheet')).toBeTruthy();
    expect(mockPaywallProps).toMatchObject({
      openOnMount: true,
      feature: 'image_generation',
      requiredTier: 'premium',
    });
  });

  it('is not mounted for a paywall error that belongs to another conversation', () => {
    useChatExecutionStore.getState().setPaywallError(IMAGE_PAYWALL, 'thread-2');

    render(<ChatScreen />);

    expect(screen.queryByTestId('paywall-sheet')).toBeNull();
  });

  it('unmounts once the person dismisses it', () => {
    useChatExecutionStore.getState().setPaywallError(IMAGE_PAYWALL, 'thread-1');
    render(<ChatScreen />);
    expect(screen.getByTestId('paywall-sheet')).toBeTruthy();

    act(() => mockPaywallProps?.onDismiss());

    expect(useChatExecutionStore.getState().paywallError).toBeNull();
    expect(screen.queryByTestId('paywall-sheet')).toBeNull();
  });
});
