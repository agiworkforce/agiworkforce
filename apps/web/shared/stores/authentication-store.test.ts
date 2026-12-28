import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from 'vitest';
import { cleanupAllStores, useAuthStore } from './authentication-store';
import type { AuthUser } from '@shared/services/authentication-manager';

type EndSessionModule = typeof import('@/lib/identity/end-session');

const logoutStoreMocks = vi.hoisted(() => ({
  invalidateModelFavourites: vi.fn(),
  layoutReset: vi.fn(),
  artifactReset: vi.fn(),
}));

vi.mock('@shared/services/authentication-manager', () => ({
  authService: {
    getCurrentUser: vi.fn(),
    logout: vi.fn(),
    isSessionSuperseded: vi.fn(() => false),
  },
}));

// It waits for the identity client of the page and would outlive the page of these tests.
vi.mock('@/lib/identity/end-session', async (importOriginal) => ({
  ...(await importOriginal<EndSessionModule>()),
  putNotificationsBack: vi.fn(async () => undefined),
}));

vi.mock('@shared/lib/logger', () => ({
  logger: {
    auth: vi.fn(),
    debug: vi.fn(),
    error: vi.fn(),
  },
}));

vi.mock('@/features/chat/lib/use-model-favourites', () => ({
  invalidateModelFavouritesCache: logoutStoreMocks.invalidateModelFavourites,
}));

vi.mock('@/features/chat/stores/artifacts-store', () => ({
  useArtifactsStore: Object.assign(vi.fn(), {
    getState: vi.fn(() => ({ reset: logoutStoreMocks.artifactReset })),
  }),
}));

vi.mock('./layout-store', () => ({
  useLayoutStore: Object.assign(vi.fn(), {
    getState: vi.fn(() => ({ reset: logoutStoreMocks.layoutReset })),
  }),
}));
vi.mock('./web-chat-store', () => ({}));
vi.mock('./web-settings-store', async (importOriginal) => ({
  ...(await importOriginal<ImportedModule1>()),
}));
vi.mock('./media-store', () => ({
  useMediaStore: { getState: () => ({ reset: vi.fn() }) },
}));
vi.mock('./model-store', () => ({}));
vi.mock('./thinking-store', () => ({}));
vi.mock('@/features/chat/stores/voice-input-store', () => ({}));
vi.mock('@/features/chat/stores/style-store', () => ({}));
vi.mock('@/features/connectors/stores/tool-permissions-store', async (importOriginal) => ({
  ...(await importOriginal<ImportedModule0>()),
}));
vi.mock('@agiworkforce/unified-chat', () => ({}));

const localStorageMock = {
  getItem: vi.fn(),
  setItem: vi.fn(),
  removeItem: vi.fn(),
  clear: vi.fn(),
};
Object.defineProperty(window, 'localStorage', { value: localStorageMock });

describe('Authentication Store', () => {
  let mockAuthService: typeof import('@shared/services/authentication-manager').authService;

  beforeEach(async () => {
    vi.clearAllMocks();

    useAuthStore.getState().reset();

    document.cookie = '__client_uat=9999999999';

    const authModule = await import('@shared/services/authentication-manager');
    mockAuthService = authModule.authService;
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('Initial State', () => {
    it('should start with correct initial state', () => {
      useAuthStore.getState().reset();
      const state = useAuthStore.getState();

      expect(state.user).toBeNull();
      expect(state.isLoading).toBe(false);
      expect(state.isAuthenticated).toBe(false);
      expect(state.initialized).toBe(false);
    });
  });

  describe('Logout', () => {
    // Logout imports every user-scoped store module; the first, cold import takes
    // seconds on a loaded runner, so it happens once here rather than inside a test.
    beforeAll(async () => {
      await cleanupAllStores();
    }, 60_000);

    beforeEach(() => {
      vi.mocked(mockAuthService.isSessionSuperseded).mockReset();
      vi.mocked(mockAuthService.isSessionSuperseded).mockReturnValue(false);
    });

    it('should logout and reset state', async () => {
      const mockUser: AuthUser = {
        id: 'user-123',
        email: 'test@example.com',
        name: 'Test User',
        role: 'user',
        plan: 'free',
      };

      useAuthStore.getState().updateUser(mockUser);

      expect(useAuthStore.getState().isAuthenticated).toBe(true);

      vi.mocked(mockAuthService.logout).mockResolvedValue({ error: null });

      await useAuthStore.getState().logout();

      const state = useAuthStore.getState();
      expect(state.user).toBeNull();
      expect(state.isAuthenticated).toBe(false);
      expect(state.isLoading).toBe(false);
      expect(state.initialized).toBe(false);
    });

    it('signs out only the session it was scoped to', async () => {
      vi.mocked(mockAuthService.logout).mockResolvedValue({ error: null });

      await useAuthStore.getState().logout({ sessionId: 'session-a' });

      expect(mockAuthService.logout).toHaveBeenCalledWith({
        sessionId: 'session-a',
        onEnded: expect.any(Function),
      });
      expect(logoutStoreMocks.artifactReset).toHaveBeenCalled();
    });

    it('does not sign out or clear anything when another session has replaced the scoped one', async () => {
      vi.mocked(mockAuthService.isSessionSuperseded).mockReturnValue(true);
      useAuthStore.getState().updateUser({ id: 'user-b', email: 'b@example.com', role: 'user' });

      await useAuthStore.getState().logout({ sessionId: 'session-a' });

      expect(mockAuthService.logout).not.toHaveBeenCalled();
      expect(logoutStoreMocks.artifactReset).not.toHaveBeenCalled();
      expect(useAuthStore.getState().isAuthenticated).toBe(true);
      expect(useAuthStore.getState().isLoading).toBe(false);
    });

    it('stops before clearing stores when a replacement session appears during sign-out', async () => {
      vi.mocked(mockAuthService.isSessionSuperseded)
        .mockReturnValueOnce(false)
        .mockReturnValue(true);
      vi.mocked(mockAuthService.logout).mockResolvedValue({ error: null });

      await useAuthStore.getState().logout({ sessionId: 'session-a' });

      expect(logoutStoreMocks.artifactReset).not.toHaveBeenCalled();
    });

    it('changes nothing when the session is still alive, and works on the next try', async () => {
      useAuthStore.getState().updateUser({ id: 'user-a', email: 'a@example.com', role: 'user' });
      vi.mocked(mockAuthService.logout).mockResolvedValueOnce({ error: 'unreachable' });
      const { onPageLoggedOut } = await import('./page-account');
      const pageLoggedOut = vi.fn();
      const stopListening = onPageLoggedOut(pageLoggedOut);

      await expect(useAuthStore.getState().logout()).rejects.toBeInstanceOf(Error);

      expect(pageLoggedOut).not.toHaveBeenCalled();
      expect(logoutStoreMocks.artifactReset).not.toHaveBeenCalled();
      expect(useAuthStore.getState()).toMatchObject({
        isAuthenticated: true,
        isLoading: false,
        user: { id: 'user-a' },
      });

      vi.mocked(mockAuthService.logout).mockResolvedValue({ error: null });
      await useAuthStore.getState().logout({ redirectUrl: '/login' });
      expect(useAuthStore.getState().user).toBeNull();
      expect(pageLoggedOut).toHaveBeenCalledExactlyOnceWith('/login');
      stopListening();
    });

    it('sends nothing from a browser that knows it is offline', async () => {
      vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
      await expect(useAuthStore.getState().logout()).rejects.toBeInstanceOf(Error);
      expect(mockAuthService.logout).not.toHaveBeenCalled();
      vi.restoreAllMocks();
    });

    it('forgets the account once a late answer says the session is over', async () => {
      const { SessionNotEndedError } = await import('@/lib/identity/end-session');
      useAuthStore.getState().updateUser({ id: 'user-a', email: 'a@example.com', role: 'user' });
      let answer: (late: 'ended') => void = () => undefined;
      const cause = new SessionNotEndedError(new Promise((resolve) => (answer = resolve)));
      vi.mocked(mockAuthService.logout).mockResolvedValueOnce({ error: 'late', cause });

      await expect(useAuthStore.getState().logout()).rejects.toBe(cause);
      expect(useAuthStore.getState().user).not.toBeNull();

      answer('ended');
      await vi.waitFor(() => expect(useAuthStore.getState().user).toBeNull());
      expect(logoutStoreMocks.artifactReset).toHaveBeenCalled();
    });

    it('forgets the account when our own server ended the session and nobody else can be asked', async () => {
      vi.mocked(mockAuthService.logout).mockResolvedValue({ error: 'unreachable' });
      await useAuthStore.getState().logout({ alreadyEnded: true });
      expect(logoutStoreMocks.artifactReset).toHaveBeenCalled();
    });

    it('should cleanup other stores on logout', async () => {
      vi.mocked(mockAuthService.logout).mockResolvedValue({ error: null });

      await useAuthStore.getState().logout();

      expect(logoutStoreMocks.artifactReset).toHaveBeenCalled();
      expect(logoutStoreMocks.invalidateModelFavourites).toHaveBeenCalled();
    });

    it('cleans up the other stores even if one store fails during logout', async () => {
      const { useArtifactsStore } = await import('@/features/chat/stores/artifacts-store');
      const { logger } = await import('@shared/lib/logger');

      vi.mocked(useArtifactsStore.getState).mockImplementationOnce(() => {
        throw new Error('artifact store unavailable');
      });
      vi.mocked(mockAuthService.logout).mockResolvedValue({ error: null });

      await useAuthStore.getState().logout();

      expect(logoutStoreMocks.layoutReset).toHaveBeenCalled();
      expect(logoutStoreMocks.invalidateModelFavourites).toHaveBeenCalled();
      expect(logger.error).toHaveBeenCalledWith(
        expect.stringContaining('artifacts-store'),
        expect.any(Error),
      );

      const state = useAuthStore.getState();
      expect(state.isAuthenticated).toBe(false);
      expect(state.user).toBeNull();
    });
  });

  describe('Fetch User', () => {
    it('should fetch current user successfully', async () => {
      const mockUser: AuthUser = {
        id: 'user-123',
        email: 'test@example.com',
        name: 'Test User',
        role: 'user',
        plan: 'premium',
      };

      vi.mocked(mockAuthService.getCurrentUser).mockResolvedValue({
        user: mockUser,
        error: null,
      });

      await useAuthStore.getState().fetchUser();

      const state = useAuthStore.getState();
      expect(state.user).toEqual(mockUser);
      expect(state.isAuthenticated).toBe(true);
      expect(state.isLoading).toBe(false);
    });

    it('should handle fetch user error', async () => {
      vi.mocked(mockAuthService.getCurrentUser).mockResolvedValue({
        user: null,
        error: 'Session expired',
      });

      await useAuthStore.getState().fetchUser();

      const state = useAuthStore.getState();
      expect(state.user).toBeNull();
      expect(state.isAuthenticated).toBe(false);
    });
  });

  describe('State Management Actions', () => {
    it('should update user directly', () => {
      const user: AuthUser = {
        id: 'user-123',
        email: 'test@example.com',
        name: 'Test User',
        role: 'user',
        plan: 'free',
      };

      useAuthStore.getState().updateUser(user);

      const state = useAuthStore.getState();
      expect(state.user).toEqual(user);
      expect(state.isAuthenticated).toBe(true);
    });

    it('should reset state completely', () => {
      const user: AuthUser = {
        id: 'user-123',
        email: 'test@example.com',
        name: 'Test User',
        role: 'user',
        plan: 'free',
      };

      useAuthStore.getState().updateUser(user);

      useAuthStore.getState().reset();

      const state = useAuthStore.getState();
      expect(state.user).toBeNull();
      expect(state.isAuthenticated).toBe(false);
      expect(state.isLoading).toBe(false);
      expect(state.initialized).toBe(false);
    });
  });

  describe('initialize', () => {
    it('calls getCurrentUser on first call', async () => {
      vi.mocked(mockAuthService.getCurrentUser).mockResolvedValue({
        user: {
          id: 'user-1',
          email: 'test@example.com',
          name: 'Test',
          role: 'user',
          plan: 'free',
        },
        error: null,
      });

      await useAuthStore.getState().initialize();

      expect(mockAuthService.getCurrentUser).toHaveBeenCalled();
      const state = useAuthStore.getState();
      expect(state.isAuthenticated).toBe(true);
      expect(state.user?.id).toBe('user-1');
      expect(state.initialized).toBe(true);
      expect(state.isLoading).toBe(false);
    });

    it('skips getCurrentUser when signed out (no Clerk session cookie)', async () => {
      document.cookie = '__client_uat=0';
      vi.mocked(mockAuthService.getCurrentUser).mockResolvedValue({
        user: { id: 'user-1', email: 'test@example.com', name: 'Test', role: 'user', plan: 'free' },
        error: null,
      });

      await useAuthStore.getState().initialize();

      expect(mockAuthService.getCurrentUser).not.toHaveBeenCalled();
      const state = useAuthStore.getState();
      expect(state.isAuthenticated).toBe(false);
      expect(state.user).toBeNull();
      expect(state.initialized).toBe(true);
      expect(state.isLoading).toBe(false);
    });

    it('short-circuits on second call (initialized guard)', async () => {
      vi.mocked(mockAuthService.getCurrentUser).mockResolvedValue({
        user: {
          id: 'user-1',
          email: 'test@example.com',
          name: 'Test',
          role: 'user',
          plan: 'free',
        },
        error: null,
      });

      await useAuthStore.getState().initialize();
      vi.mocked(mockAuthService.getCurrentUser).mockClear();

      await useAuthStore.getState().initialize();

      expect(mockAuthService.getCurrentUser).not.toHaveBeenCalled();
    });

    it('concurrent calls do not double-init', async () => {
      let resolveAuth:
        ((value: { user: AuthUser | null; error: string | null }) => void) | undefined;
      vi.mocked(mockAuthService.getCurrentUser).mockImplementation(
        () =>
          new Promise((resolve) => {
            resolveAuth = resolve;
          }),
      );

      const promise1 = useAuthStore.getState().initialize();
      const promise2 = useAuthStore.getState().initialize();

      resolveAuth!({
        user: {
          id: 'user-1',
          email: 'test@example.com',
          name: 'Test',
          role: 'user',
          plan: 'free',
        },
        error: null,
      });

      await Promise.all([promise1, promise2]);

      expect(mockAuthService.getCurrentUser).toHaveBeenCalledTimes(1);
      expect(useAuthStore.getState().initialized).toBe(true);
    });

    it('sets initialized=true after success', async () => {
      vi.mocked(mockAuthService.getCurrentUser).mockResolvedValue({
        user: null,
        error: null,
      });

      expect(useAuthStore.getState().initialized).toBe(false);

      await useAuthStore.getState().initialize();

      expect(useAuthStore.getState().initialized).toBe(true);
    });

    it('handles auth error gracefully', async () => {
      vi.mocked(mockAuthService.getCurrentUser).mockResolvedValue({
        user: null,
        error: 'Session expired',
      });

      await useAuthStore.getState().initialize();

      const state = useAuthStore.getState();
      expect(state.initialized).toBe(true);
      expect(state.isAuthenticated).toBe(false);
      expect(state.user).toBeNull();
      expect(state.isLoading).toBe(false);
    });

    it('handles thrown exception gracefully', async () => {
      vi.mocked(mockAuthService.getCurrentUser).mockRejectedValue(new Error('Network failure'));

      await useAuthStore.getState().initialize();

      const state = useAuthStore.getState();
      expect(state.initialized).toBe(true);
      expect(state.isAuthenticated).toBe(false);
      expect(state.user).toBeNull();
      expect(state.isLoading).toBe(false);
    });

    it('handles initialization timeout', async () => {
      vi.mocked(mockAuthService.getCurrentUser).mockImplementation(
        () => new Promise(() => {}), // never resolves
      );

      vi.useFakeTimers();

      const initPromise = useAuthStore.getState().initialize();

      await vi.advanceTimersByTimeAsync(6000);

      await initPromise;

      vi.useRealTimers();

      const state = useAuthStore.getState();
      expect(state.initialized).toBe(true);
      expect(state.isAuthenticated).toBe(false);
      expect(state.isLoading).toBe(false);
    });
  });

  describe('Edge Cases', () => {
    it('should handle null user in updateUser', () => {
      useAuthStore.getState().updateUser(null as unknown as AuthUser);

      const state = useAuthStore.getState();
      expect(state.isAuthenticated).toBe(false);
    });
  });
});

type ImportedModule1 = typeof import('./web-settings-store');
type ImportedModule0 = typeof import('@/features/connectors/stores/tool-permissions-store');
