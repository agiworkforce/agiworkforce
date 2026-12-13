const mockStorage = new Map<string, string>();
jest.mock('@/lib/mmkv', () => ({
  storage: {
    getString: (key: string) => mockStorage.get(key),
    set: (key: string, value: string) => mockStorage.set(key, value),
    delete: (key: string) => mockStorage.delete(key),
  },
}));

jest.mock('@/services/cloudSyncEngine', () => ({
  syncNow: jest.fn().mockResolvedValue(undefined),
}));

jest.mock('@/src/features/chat/store/appModeStore', () => {
  const state = { appMode: 'cloud' };
  const useChatAppModeStore = (selector: (s: typeof state) => unknown) => selector(state);
  useChatAppModeStore.getState = () => state;
  return { useChatAppModeStore };
});

jest.mock('@/src/features/auth/store', () => ({
  useAuthStore: (selector: (state: Record<string, unknown>) => unknown) =>
    selector({ isClerkSignedIn: true, clerkUserId: 'user-1' }),
}));

const mockCreateProject = jest.fn();
jest.mock('@/src/features/projects/store', () => ({
  useProjectStore: (selector: (state: Record<string, unknown>) => unknown) =>
    selector({ createProject: mockCreateProject, updateProject: jest.fn() }),
}));

import { act, renderHook } from '@testing-library/react-native';
import {
  __resetCloudAccountSessionForTests,
  activateCloudAccount,
} from '@/src/features/auth/services/cloudAccountSession';
import { useProjectEditor } from '../useProjectEditor';

describe('useProjectEditor when the cloud account activates after mount', () => {
  beforeEach(() => {
    mockStorage.clear();
    mockCreateProject.mockClear();
    __resetCloudAccountSessionForTests();
  });

  it('opens New Project once the signed-in account becomes the cloud owner', () => {
    const { result } = renderHook(() => useProjectEditor());

    expect(result.current.scopeReady).toBe(false);
    act(() => result.current.openCreate());
    expect(result.current.visible).toBe(false);

    act(() => {
      activateCloudAccount('user-1');
    });

    expect(result.current.scopeReady).toBe(true);

    expect(result.current.isScopeCurrent(result.current.currentScope())).toBe(true);
    act(() => result.current.openCreate());
    expect(result.current.visible).toBe(true);

    act(() => result.current.setFormName('Osprey survey'));
    act(() => result.current.save());
    expect(mockCreateProject).toHaveBeenCalledWith('Osprey survey', '', '', undefined);
  });

  it('closes an open editor when the cloud account changes underneath it', () => {
    activateCloudAccount('user-1');
    const { result } = renderHook(() => useProjectEditor());

    act(() => result.current.openCreate());
    expect(result.current.visible).toBe(true);

    act(() => {
      activateCloudAccount('user-2');
    });

    expect(result.current.visible).toBe(false);
  });
});
