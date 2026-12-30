import { act, renderHookAsync } from '@testing-library/react-native';

type Reachability = { isConnected: boolean | null; isInternetReachable: boolean | null };
let mockNetworkListener: ((state: Reachability) => void) | undefined;
const mockProcessQueue = jest.fn();
const mockChatState = {
  sendMessage: jest.fn(),
  resolveOfflineMessage: jest.fn(),
  failOfflineMessage: jest.fn(),
};

jest.mock('@react-native-community/netinfo', () => ({
  __esModule: true,
  default: {
    fetch: async () => ({ isConnected: true, isInternetReachable: null }),
    addEventListener: (listener: (state: Reachability) => void) => {
      mockNetworkListener = listener;
      return () => undefined;
    },
  },
}));
jest.mock('@/stores/chatStore', () => ({
  useChatStore: (select: (state: typeof mockChatState) => unknown) => select(mockChatState),
}));
jest.mock('@/stores/chat/chatExecutionStore', () => ({
  hasActiveConversationSend: () => false,
  useChatExecutionStore: { subscribe: () => () => undefined },
}));
jest.mock('@/services/offlineQueue', () => ({
  offlineQueue: {
    processQueue: () => mockProcessQueue(),
    getQueue: () => [],
    getQueueSize: () => 1,
    subscribe: () => () => undefined,
    onEntryFailed: () => () => undefined,
    isHeld: () => false,
  },
}));

import { useNetworkStatus } from '@/hooks/useNetworkStatus';

it('says offline only once the network is known to be gone, and still waits to replay', async () => {
  const { result } = await renderHookAsync(() => useNetworkStatus());
  await act(async () => mockNetworkListener?.({ isConnected: true, isInternetReachable: null }));
  expect(result.current.isOnline).toBe(true);
  expect(mockProcessQueue).not.toHaveBeenCalled();

  await act(async () => mockNetworkListener?.({ isConnected: true, isInternetReachable: false }));
  expect(result.current.isOnline).toBe(false);
  expect(mockProcessQueue).not.toHaveBeenCalled();

  await act(async () => mockNetworkListener?.({ isConnected: true, isInternetReachable: true }));
  expect(result.current.isOnline).toBe(true);
  expect(mockProcessQueue).toHaveBeenCalledTimes(1);

  await act(async () => mockNetworkListener?.({ isConnected: false, isInternetReachable: null }));
  expect(result.current.isOnline).toBe(false);
});
