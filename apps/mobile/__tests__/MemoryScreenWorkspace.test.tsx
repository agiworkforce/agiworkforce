import React from 'react';
import { act, render, waitFor } from '@testing-library/react-native';

jest.mock('expo-router', () => ({
  ...jest.requireActual('@/__mocks__/expo-router.mock').expoRouterMock(),
  useRouter: () => ({
    back: jest.fn(),
    navigate: jest.fn(),
    replace: jest.fn(),
    push: jest.fn(),
    canGoBack: jest.fn(() => true),
  }),
}));

jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: ({ children }: { children: React.ReactNode }) => children,
}));

jest.mock('lucide-react-native', () => {
  const icon = jest.fn().mockReturnValue(null);
  return new Proxy({}, { get: (_target, name) => (name === '__esModule' ? true : icon) });
});

jest.mock('@/services/preferences', () => ({
  fetchPreferenceNamespace: jest.fn().mockResolvedValue({}),
  patchPreferenceNamespace: jest.fn().mockResolvedValue({}),
}));

jest.mock('@/src/features/team/service', () => ({
  fetchWorkspaceOverview: jest.fn(),
}));

const mockMemoryStore = {
  entries: [],
  filteredEntries: [],
  loading: false,
  error: null,
  searchQuery: '',
  fetchMemories: jest.fn(async () => undefined),
  addMemory: jest.fn(),
  updateMemory: jest.fn(),
  deleteMemory: jest.fn(async () => undefined),
  resetMemories: jest.fn(),
  togglePin: jest.fn(),
  setSearchQuery: jest.fn(),
  clearError: jest.fn(),
  resetVisibleState: jest.fn(),
};
jest.mock('@/src/features/memory/store', () => ({
  useMemoryStore: () => mockMemoryStore,
}));

import MemoryScreen from '../app/(app)/settings/memory';
import { fetchPreferenceNamespace } from '@/services/preferences';
import { fetchWorkspaceOverview } from '@/src/features/team/service';
import { useChatAppModeStore } from '../src/features/chat/store/appModeStore';
import { useAuthStore } from '../src/features/auth/store';
import {
  __resetCloudAccountSessionForTests,
  activateCloudAccount,
} from '../src/features/auth/services/cloudAccountSession';

const mockFetchSwitches = fetchPreferenceNamespace as jest.MockedFunction<
  typeof fetchPreferenceNamespace
>;
const mockOverview = fetchWorkspaceOverview as jest.MockedFunction<typeof fetchWorkspaceOverview>;

describe('the memory switches across workspaces and accounts', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    __resetCloudAccountSessionForTests();
    activateCloudAccount('memory-workspace-user');
    useChatAppModeStore.setState({ appMode: 'cloud' });
    useAuthStore.setState({ clerkUserId: 'memory-workspace-user', isClerkSignedIn: true });
  });

  it('reads the switches again once the active workspace is known', async () => {
    mockOverview.mockResolvedValue({
      activeWorkspaceId: 'workspace-2',
      workspaces: [{ id: 'workspace-2', name: 'Design' }],
    } as never);

    render(<MemoryScreen />);

    await waitFor(() => expect(mockOverview).toHaveBeenCalled());
    await waitFor(() => expect(mockFetchSwitches).toHaveBeenCalledTimes(2));
  });

  it('reads the switches again when the signed-in account changes under the screen', async () => {
    mockOverview.mockResolvedValue({ activeWorkspaceId: null, workspaces: [] } as never);
    render(<MemoryScreen />);
    await waitFor(() => expect(mockFetchSwitches).toHaveBeenCalled());
    const before = mockFetchSwitches.mock.calls.length;

    act(() => {
      activateCloudAccount('another-memory-user');
    });

    await waitFor(() => expect(mockFetchSwitches.mock.calls.length).toBeGreaterThan(before));
  });
});
