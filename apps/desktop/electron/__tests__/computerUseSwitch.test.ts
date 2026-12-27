import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { blockStoreFile } from './blockedStoreFile';

type ComputerUseServiceModule = typeof import('../runtime/computerUseService');

let userData = '';

vi.mock('electron', () => ({
  Notification: { isSupported: () => false },
  app: { getPath: () => userData, focus: vi.fn(), hide: vi.fn() },
  dialog: { showMessageBox: vi.fn() },
  globalShortcut: { register: vi.fn(() => true), unregister: vi.fn() },
  powerMonitor: { getSystemIdleTime: vi.fn(() => 0) },
  screen: { getCursorScreenPoint: vi.fn(() => ({ x: 0, y: 0 })) },
  systemPreferences: {
    getMediaAccessStatus: vi.fn(() => 'denied'),
    isTrustedAccessibilityClient: vi.fn(() => false),
  },
}));

// The service builds and starts the helper that moves the mouse, which no test here needs.
vi.mock('../runtime/computerUseService', async (importOriginal) => ({
  ...(await importOriginal<ComputerUseServiceModule>()),
  computerUseSupport: () => ({ supported: true }),
  stopComputerUseHelper: vi.fn(),
}));

async function started() {
  vi.resetModules();
  const session = await import('../runtime/computerUseSession');
  const settings = await import('../settingsStore');
  const permissions = await import('../runtime/permissionManager');
  return { session, settings, permissions };
}

const GLOBAL = { kind: 'global' } as const;

describe('the computer use switch', () => {
  beforeEach(() => {
    userData = mkdtempSync(path.join(os.tmpdir(), 'agi-computer-use-switch-'));
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    rmSync(userData, { recursive: true, force: true });
  });

  it('stays off after a restart once it was turned off', async () => {
    const app = await started();
    app.settings.saveSettings({ computerUseEnabled: true });

    expect(app.session.setComputerUseEnabled(false).enabled).toBe(false);

    expect((await started()).settings.getPreferences().computerUseEnabled).toBe(false);
  });

  it('stops the run and stays on, with the reason, when turning it off cannot be saved', async () => {
    const app = await started();
    app.settings.saveSettings({ computerUseEnabled: true });
    app.permissions.recordDecision('computer.use', GLOBAL, 'granted', 'session');
    const restore = blockStoreFile(app.settings.settingsFilePath());

    expect(() => app.session.setComputerUseEnabled(false)).toThrow(/could not be saved/u);
    expect(app.session.computerUseStatus().enabled).toBe(true);
    expect(app.permissions.getPermissionState('computer.use', GLOBAL)).toBe('prompt');

    restore();
    expect((await started()).settings.getPreferences().computerUseEnabled).toBe(true);
  });
});
