import { beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  CloudSafeSettings,
  ManagedCloudSettingsClient,
  SettingsSyncPullResponse,
  SettingsSyncPushResponse,
} from '@agiworkforce/cloud-contracts';
import {
  applyDesktopCloudSafeSettings,
  createManagedCloudSettingsSyncCoordinator,
  projectDesktopCloudSafeSettings,
  restoreLegacyDeviceMemory,
  type ManagedCloudSettingsSyncPorts,
} from '../managedCloudSettingsSync';
import { useSettingsStore } from '../../stores/settingsStore';
import { configureMemoryInjection } from '../../api/memory';

type MemoryApiModule = typeof import('../../api/memory');
vi.mock('../../api/memory', async (importOriginal) => ({
  ...(await importOriginal<MemoryApiModule>()),
  configureMemoryInjection: vi.fn(async () => undefined),
}));

function createHarness(privacyMode: 'local' | 'byok' | 'managed' = 'local') {
  let mode = privacyMode;
  let identity: { userId: string } | null = { userId: 'user-1' };
  let projection: CloudSafeSettings = {
    appearance: { theme: 'light' },
    chat: { compactMode: true },
  };
  const modeListeners = new Set<() => void>();
  const authListeners = new Set<() => void>();
  const settingsListeners = new Set<() => void>();
  const storage = new Map<string, string>();
  const pull = vi.fn(async (): Promise<SettingsSyncPullResponse> => ({
    settings: { appearance: { theme: 'dark' } },
    cursor: '2',
    hasMore: false,
  }));
  const push = vi.fn(async (): Promise<SettingsSyncPushResponse> => ({
    applied: true,
    cursor: '3',
  }));
  const events: Array<{ phase: string; error?: unknown }> = [];

  const ports: ManagedCloudSettingsSyncPorts = {
    client: { pull, push } as ManagedCloudSettingsClient,
    mode: {
      getPrivacyMode: () => mode,
      subscribe: (listener) => {
        modeListeners.add(listener);
        return () => modeListeners.delete(listener);
      },
    },
    auth: {
      getIdentity: () => identity,
      subscribe: (listener) => {
        authListeners.add(listener);
        return () => authListeners.delete(listener);
      },
    },
    settings: {
      getProjection: () => structuredClone(projection),
      applyProjection: (next) => {
        projection = structuredClone(next);
        settingsListeners.forEach((listener) => listener());
      },
      subscribe: (listener) => {
        settingsListeners.add(listener);
        return () => settingsListeners.delete(listener);
      },
      restoreLegacyMemory: vi.fn(),
    },
    storage: {
      getItem: (key) => storage.get(key) ?? null,
      setItem: (key, value) => storage.set(key, value),
      removeItem: (key) => storage.delete(key),
    },
    now: () => new Date('2026-07-15T12:00:00.000Z'),
    debounceMs: 25,
    onEvent: (event) => events.push(event),
  };

  return {
    ports,
    pull,
    push,
    events,
    storage,
    projection: () => projection,
    edit(next: CloudSafeSettings) {
      projection = structuredClone(next);
      settingsListeners.forEach((listener) => listener());
    },
    setMode(next: 'local' | 'byok' | 'managed') {
      mode = next;
      modeListeners.forEach((listener) => listener());
    },
    signOut() {
      identity = null;
      authListeners.forEach((listener) => listener());
    },
    switchUser(userId: string) {
      identity = { userId };
      authListeners.forEach((listener) => listener());
    },
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((next) => {
    resolve = next;
  });
  return { promise, resolve };
}

describe('Desktop Managed Cloud settings synchronization', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  it.each(['local', 'byok'] as const)(
    'never pulls or pushes in the %s trust boundary',
    async (privacyMode) => {
      const h = createHarness(privacyMode);
      const coordinator = createManagedCloudSettingsSyncCoordinator(h.ports);

      coordinator.start();
      h.edit({ appearance: { theme: 'dark' }, chat: { compactMode: false } });
      await vi.advanceTimersByTimeAsync(100);

      expect(h.pull).not.toHaveBeenCalled();
      expect(h.push).not.toHaveBeenCalled();
      coordinator.stop();
    },
  );

  it('pulls first on authenticated Managed entry, then debounces an allowlisted push', async () => {
    const h = createHarness('managed');
    const coordinator = createManagedCloudSettingsSyncCoordinator(h.ports);

    coordinator.start();
    await vi.runAllTimersAsync();

    expect(h.push).not.toHaveBeenCalled();
    expect(h.pull).toHaveBeenCalledWith(
      '0',
      expect.objectContaining({ signal: expect.anything() }),
    );
    expect(h.projection()).toEqual({ appearance: { theme: 'dark' } });

    h.edit({
      appearance: { theme: 'system' },
      chat: { compactMode: false },
    });
    await vi.advanceTimersByTimeAsync(24);
    expect(h.push).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);

    expect(h.push).toHaveBeenCalledWith(
      {
        settings: {
          appearance: { theme: 'system' },
          chat: { compactMode: false },
        },
        baseVersion: '2',
      },
      expect.objectContaining({ signal: expect.anything() }),
    );
    coordinator.stop();
  });

  it('does not load a memory switch a version that synced them saved in its state', async () => {
    const h = createHarness('managed');
    const saved = {
      appearance: { theme: 'dark' },
      capabilities: { memory: false, allowToolAssistedGeneration: false, cloudCodeExecution: true },
    };
    h.storage.set(
      'agi-desktop-managed-settings-sync-v1:user-1',
      JSON.stringify({
        cursor: '2',
        lastSyncedSnapshot: '',
        serverSnapshot: saved,
        localSnapshot: saved,
        updatedAt: null,
      }),
    );
    h.pull.mockResolvedValue({ settings: {}, cursor: '2', hasMore: false });
    const coordinator = createManagedCloudSettingsSyncCoordinator(h.ports);

    coordinator.start();

    expect(h.projection()).toEqual({
      appearance: { theme: 'dark' },
      capabilities: { cloudCodeExecution: true },
    });
    coordinator.stop();
  });

  it('never sends a memory switch the projection holds', async () => {
    const h = createHarness('managed');
    h.pull.mockResolvedValue({ settings: {}, cursor: '2', hasMore: false });
    const coordinator = createManagedCloudSettingsSyncCoordinator(h.ports);

    coordinator.start();
    await vi.runAllTimersAsync();
    h.edit({
      appearance: { theme: 'system' },
      capabilities: { memory: false, searchPastChats: true, cloudCodeExecution: true },
    });
    await vi.advanceTimersByTimeAsync(100);

    expect(h.push).toHaveBeenCalledTimes(1);
    const sent = (h.push.mock.calls[0] as unknown as [{ settings: CloudSafeSettings }])[0].settings;
    expect(sent.appearance).toEqual({ theme: 'system' });
    expect(sent.capabilities).toEqual({ cloudCodeExecution: true });
    coordinator.stop();
  });

  it('does not apply or keep a memory switch the server sends', async () => {
    const h = createHarness('managed');
    h.pull.mockResolvedValue({
      settings: { appearance: { theme: 'dark' }, capabilities: { memory: true } },
      cursor: '2',
      hasMore: false,
    });
    const coordinator = createManagedCloudSettingsSyncCoordinator(h.ports);

    coordinator.start();
    await vi.runAllTimersAsync();

    expect(h.projection()).toEqual({ appearance: { theme: 'dark' } });
    coordinator.stop();
  });

  it('puts back the device memory switches a version that synced them backed up, on Managed exit', async () => {
    const h = createHarness('managed');
    const restoreLegacyMemory = vi.fn();
    h.ports.settings.restoreLegacyMemory = restoreLegacyMemory;
    h.storage.set(
      'agi-desktop-managed-settings-device-backup-v1',
      JSON.stringify({
        userId: 'user-1',
        settings: {
          appearance: { theme: 'light' },
          capabilities: { memory: false, allowToolAssistedGeneration: true },
        },
      }),
    );
    const coordinator = createManagedCloudSettingsSyncCoordinator(h.ports);
    coordinator.start();
    await vi.runAllTimersAsync();
    expect(restoreLegacyMemory).not.toHaveBeenCalled();

    h.setMode('local');

    expect(restoreLegacyMemory).toHaveBeenCalledTimes(1);
    expect(restoreLegacyMemory).toHaveBeenCalledWith({
      memory: false,
      allowToolAssistedGeneration: true,
    });
    expect(h.projection()).toEqual({ appearance: { theme: 'light' } });
    coordinator.stop();
  });

  it('restores nothing of the memory switches from a backup written now', async () => {
    const h = createHarness('managed');
    const restoreLegacyMemory = vi.fn();
    h.ports.settings.restoreLegacyMemory = restoreLegacyMemory;
    const coordinator = createManagedCloudSettingsSyncCoordinator(h.ports);
    coordinator.start();
    await vi.runAllTimersAsync();

    h.setMode('local');

    expect(restoreLegacyMemory).not.toHaveBeenCalled();
    coordinator.stop();
  });

  it('writes the restored device memory switches and the native policy together', async () => {
    useSettingsStore.setState((state) => ({
      chatPreferences: {
        ...state.chatPreferences,
        memoryEnabled: true,
        autoSaveMemories: true,
        allowToolAssistedMemoryGeneration: true,
      },
    }));
    vi.mocked(configureMemoryInjection).mockClear();

    restoreLegacyDeviceMemory({ memory: false });
    await vi.runAllTimersAsync();

    expect(useSettingsStore.getState().chatPreferences).toMatchObject({
      memoryEnabled: false,
      autoSaveMemories: false,
      allowToolAssistedMemoryGeneration: true,
    });
    expect(configureMemoryInjection).toHaveBeenCalledWith(false, 10, 5, true);
  });

  it('restores the device-local projection and cancels cloud work on Managed exit', async () => {
    const h = createHarness('managed');
    const coordinator = createManagedCloudSettingsSyncCoordinator(h.ports);
    coordinator.start();
    await vi.runAllTimersAsync();
    expect(h.projection()).toEqual({ appearance: { theme: 'dark' } });

    h.setMode('local');
    expect(h.projection()).toEqual({
      appearance: { theme: 'light' },
      chat: { compactMode: true },
    });
    h.edit({ appearance: { theme: 'system' } });
    await vi.advanceTimersByTimeAsync(100);

    expect(h.projection()).toEqual({ appearance: { theme: 'system' } });
    expect(h.push).not.toHaveBeenCalled();
    coordinator.stop();
  });

  it('projects only the named cloud-safe fields', () => {
    const projected = projectDesktopCloudSafeSettings({
      windowPreferences: {
        theme: 'dark',
        language: 'en',
        startupPosition: 'center',
        dockOnStartup: null,
        chatFont: 'mono',
      },
      chatPreferences: {
        compactMode: false,
        autoApproveTools: true,
        autoSaveMemories: true,
        agentMode: 'build',
      },
      personalization: {
        name: 'Sid',
        occupation: 'Engineer',
        bio: 'private local context',
        formality: 3,
        warmth: 4,
        detail: 5,
        emojiUsage: 'often',
      },
    });

    expect(projected).toEqual({
      appearance: { theme: 'dark' },
      personalization: { fullName: 'Sid', occupation: 'Engineer', warmth: 80 },
      language: { locale: 'en' },
      chat: { compactMode: false },
    });
    expect(JSON.stringify(projected)).not.toMatch(
      /autoApprove|autoSave|agentMode|bio|apiKey|provider|editor/i,
    );
  });

  it('never projects the memory switches, so a push cannot carry one scope into the other', () => {
    const state = useSettingsStore.getState();
    const projected = projectDesktopCloudSafeSettings({
      windowPreferences: state.windowPreferences,
      chatPreferences: {
        ...state.chatPreferences,
        memoryEnabled: true,
        autoSaveMemories: true,
        allowToolAssistedMemoryGeneration: true,
      },
      personalization: state.personalization,
    });

    expect(projected).not.toHaveProperty('capabilities');
    expect(JSON.stringify(projected)).not.toMatch(/memory|allowToolAssisted/i);
  });

  it('does not apply a pulled memory switch to Desktop settings or to the native memory policy', async () => {
    useSettingsStore.setState((state) => ({
      chatPreferences: {
        ...state.chatPreferences,
        memoryEnabled: false,
        autoSaveMemories: false,
        allowToolAssistedMemoryGeneration: false,
      },
    }));
    vi.mocked(configureMemoryInjection).mockClear();

    applyDesktopCloudSafeSettings({
      capabilities: {
        memory: true,
        allowToolAssistedGeneration: true,
      },
    });
    await vi.runAllTimersAsync();

    expect(useSettingsStore.getState().chatPreferences).toMatchObject({
      memoryEnabled: false,
      autoSaveMemories: false,
      allowToolAssistedMemoryGeneration: false,
    });
    expect(configureMemoryInjection).not.toHaveBeenCalled();
  });

  it('pulls the server winner after a base-version conflict and reports failures observably', async () => {
    const h = createHarness('managed');
    h.push.mockResolvedValueOnce({ applied: false, cursor: '3' });
    h.pull
      .mockResolvedValueOnce({ settings: {}, cursor: '2', hasMore: false })
      .mockResolvedValueOnce({
        settings: { appearance: { theme: 'dark' } },
        cursor: '4',
        hasMore: false,
      });
    const coordinator = createManagedCloudSettingsSyncCoordinator(h.ports);
    coordinator.start();
    await vi.runAllTimersAsync();

    h.edit({ appearance: { theme: 'light' } });
    await vi.advanceTimersByTimeAsync(25);

    expect(h.pull).toHaveBeenLastCalledWith(
      '2',
      expect.objectContaining({ signal: expect.anything() }),
    );
    expect(h.projection()).toEqual({ appearance: { theme: 'dark' } });

    h.pull.mockRejectedValueOnce(new Error('offline'));
    await coordinator.syncNow();
    expect(h.events.some((event) => event.phase === 'error')).toBe(true);
    coordinator.stop();
  });

  it('rebases a mid-POST edit onto the conflict winner and preserves remote-only fields', async () => {
    const h = createHarness('managed');
    const coordinator = createManagedCloudSettingsSyncCoordinator(h.ports);
    coordinator.start();
    await vi.runAllTimersAsync();

    const pushStarted = deferred<void>();
    const pendingPush = deferred<SettingsSyncPushResponse>();
    h.push
      .mockImplementationOnce(() => {
        pushStarted.resolve();
        return pendingPush.promise;
      })
      .mockResolvedValueOnce({ applied: true, cursor: '5' });
    h.pull.mockResolvedValueOnce({
      settings: {
        appearance: { theme: 'dark' },
        notifications: { enabled: false },
      },
      cursor: '4',
      hasMore: false,
    });

    h.edit({ appearance: { theme: 'light' }, chat: { compactMode: true } });
    vi.advanceTimersByTime(25);
    await pushStarted.promise;
    h.edit({ appearance: { theme: 'system' }, chat: { compactMode: true } });
    pendingPush.resolve({ applied: false, cursor: '4' });
    await vi.runAllTimersAsync();

    expect(h.projection()).toEqual({
      appearance: { theme: 'system' },
      notifications: { enabled: false },
    });
    expect(h.push).toHaveBeenLastCalledWith(
      {
        settings: {
          appearance: { theme: 'system' },
          notifications: { enabled: false },
        },
        baseVersion: '4',
      },
      expect.objectContaining({ signal: expect.anything() }),
    );
    coordinator.stop();
  });

  it('preserves an edit made during the initial pull and pushes it after the pull settles', async () => {
    const h = createHarness('managed');
    const pendingPull = deferred<SettingsSyncPullResponse>();
    h.pull.mockImplementationOnce(() => pendingPull.promise);
    const coordinator = createManagedCloudSettingsSyncCoordinator(h.ports);

    coordinator.start();
    h.edit({ appearance: { theme: 'system' } });
    await vi.advanceTimersByTimeAsync(25);
    pendingPull.resolve({
      settings: { appearance: { theme: 'dark' } },
      cursor: '2',
      hasMore: false,
    });
    await vi.runAllTimersAsync();

    expect(h.projection()).toEqual({ appearance: { theme: 'system' } });
    expect(h.push).toHaveBeenCalledWith(
      {
        settings: { appearance: { theme: 'system' } },
        baseVersion: '2',
      },
      expect.objectContaining({ signal: expect.anything() }),
    );
    coordinator.stop();
  });

  it('ignores a delayed response from the previous authenticated user', async () => {
    const h = createHarness('managed');
    const firstUserPull = deferred<SettingsSyncPullResponse>();
    h.pull
      .mockImplementationOnce(() => firstUserPull.promise)
      .mockResolvedValueOnce({
        settings: { appearance: { theme: 'system' } },
        cursor: '4',
        hasMore: false,
      });
    const coordinator = createManagedCloudSettingsSyncCoordinator(h.ports);

    coordinator.start();
    h.switchUser('user-2');
    await vi.runAllTimersAsync();
    expect(h.projection()).toEqual({ appearance: { theme: 'system' } });

    firstUserPull.resolve({
      settings: { appearance: { theme: 'dark' } },
      cursor: '3',
      hasMore: false,
    });
    await vi.runAllTimersAsync();

    expect(h.projection()).toEqual({ appearance: { theme: 'system' } });
    coordinator.stop();
  });

  it('stops immediately on sign-out', async () => {
    const h = createHarness('managed');
    const coordinator = createManagedCloudSettingsSyncCoordinator(h.ports);
    coordinator.start();
    await vi.runAllTimersAsync();

    h.signOut();
    h.edit({ appearance: { theme: 'system' } });
    await vi.advanceTimersByTimeAsync(100);

    expect(h.push).not.toHaveBeenCalled();
    coordinator.stop();
  });
});
