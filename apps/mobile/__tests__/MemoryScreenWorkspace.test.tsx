import React from 'react';
import { Alert } from 'react-native';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';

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

const mockSync = jest.fn(async () => undefined);
jest.mock('@/services/cloudSyncEngine', () => ({
  syncNow: () => mockSync(),
  syncAfterCurrentPass: () => mockSync(),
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
import { useCloudMemoryStore } from '../stores/memory/cloudMemoryStore';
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
    useCloudMemoryStore.getState().clearCloudMemoryData();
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

  it('names and resets the workspace whose memories are listed, and syncs to the one in use', async () => {
    useCloudMemoryStore.setState({ workspaceScope: 'personal' });
    mockOverview.mockResolvedValue({
      activeWorkspaceId: 'workspace-2',
      workspaces: [{ id: 'workspace-2', name: 'Design' }],
    } as never);
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    render(<MemoryScreen />);
    await waitFor(() => expect(mockSync).toHaveBeenCalled());

    expect(screen.getByText(/^Personal memories\./)).toBeTruthy();
    fireEvent.press(screen.getByText('Reset memory'));
    const [, question, buttons] = alert.mock.calls[0]!;
    expect(question).toContain('in your personal AGI Cloud memory');

    act(() => useCloudMemoryStore.setState({ workspaceScope: 'workspace-2' }));
    expect(screen.getByText(/^Design workspace memories/)).toBeTruthy();
    await act(async () => buttons!.find((button) => button.style === 'destructive')!.onPress!());
    expect(mockMemoryStore.resetMemories).toHaveBeenCalledWith('personal');
  });

  it('names the selected workspace while the list has not been synced', async () => {
    mockOverview.mockResolvedValue({
      activeWorkspaceId: 'workspace-2',
      workspaces: [{ id: 'workspace-2', name: 'Design' }],
    } as never);
    render(<MemoryScreen />);

    expect(await screen.findByText(/^Design workspace memories/)).toBeTruthy();
  });
});
