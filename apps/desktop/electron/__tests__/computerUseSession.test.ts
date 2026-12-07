import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const withdrawGrant = vi.fn();
const revokePermission = vi.fn();
const stopComputerUseHelper = vi.fn();
const setClipboardAside = vi.fn(async () => undefined);
const restoreClipboard = vi.fn(async () => undefined);
const getPermissionState = vi.fn((capability: string) => {
  void capability;
  return 'denied';
});

vi.mock('electron', () => ({
  Notification: { isSupported: () => false },
  app: { focus: vi.fn(), hide: vi.fn() },
  globalShortcut: { register: vi.fn(() => true), unregister: vi.fn() },
  powerMonitor: { getSystemIdleTime: vi.fn(() => 0) },
  screen: { getCursorScreenPoint: vi.fn(() => ({ x: 0, y: 0 })) },
}));
vi.mock('../settingsStore', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getPreferences: () => ({ computerUseEnabled: true }),
  saveSettings: vi.fn(),
}));
vi.mock('../runtime/computerUseService', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  computerUseSupport: () => ({ supported: true }),
  forgetLastFrame: vi.fn(),
  restoreClipboard,
  setClipboardAside,
  stopComputerUseHelper,
}));
vi.mock('../runtime/desktopTelemetryService', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  recordDesktopEvent: vi.fn(),
}));
vi.mock('../runtime/permissionManager', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getPermissionState,
  revokePermission,
  withdrawGrant,
}));
vi.mock('../runtime/systemPermissions', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  listForAccessibility: vi.fn(),
  systemPermissionStatus: vi.fn(() => 'granted'),
}));

const {
  configureComputerUse,
  enterScreenStep,
  finishComputerUse,
  handBackComputerUse,
  stopComputerUse,
  takeOverComputerUse,
} = await import('../runtime/computerUseSession');

beforeEach(() => {
  vi.clearAllMocks();
  getPermissionState.mockImplementation(() => 'denied');
});

describe('the clipboard while a run is active', () => {
  afterEach(() => {
    handBackComputerUse();
    finishComputerUse(null);
  });

  it('a menu paste finds an empty clipboard without the grant, and the clipboard comes back on pause and at the end', async () => {
    getPermissionState.mockImplementation((capability) =>
      capability === 'computer.use' ? 'granted' : 'prompt',
    );

    await enterScreenStep(null, 'computer_click');
    expect(setClipboardAside).toHaveBeenCalledOnce();
    expect(restoreClipboard).not.toHaveBeenCalled();

    takeOverComputerUse();
    expect(restoreClipboard).toHaveBeenCalledOnce();

    handBackComputerUse();
    await enterScreenStep(null, 'computer_screenshot');
    expect(setClipboardAside).toHaveBeenCalledTimes(2);

    stopComputerUseHelper.mockClear();
    finishComputerUse(null);
    expect(stopComputerUseHelper).toHaveBeenCalledOnce();
  });

  it('leaves the clipboard in place while the grant stands, and gives it back once it is granted mid-run', async () => {
    await enterScreenStep(null, 'computer_click');
    expect(setClipboardAside).toHaveBeenCalledOnce();

    getPermissionState.mockImplementation(() => 'granted');
    await enterScreenStep(null, 'computer_click');
    expect(restoreClipboard).toHaveBeenCalledOnce();
    expect(setClipboardAside).toHaveBeenCalledOnce();
  });

  it('runs no step when the clipboard cannot be set aside', async () => {
    setClipboardAside.mockRejectedValueOnce(new Error('could not be set aside'));

    await expect(enterScreenStep(null, 'computer_click')).rejects.toThrow('could not be set aside');
  });
});

describe('stopping computer use', () => {
  it('withdraws the grant so the next step cannot simply restart it', () => {
    stopComputerUse();

    expect(withdrawGrant).toHaveBeenCalledWith('computer.use', { kind: 'global' });
    expect(stopComputerUseHelper).toHaveBeenCalledOnce();
  });

  // A refusal is the user's answer. Stopping takes access away; clearing a no
  // would let whatever asked raise the same prompt until it was allowed.
  it('never clears a refusal, so stopping cannot bring the prompt back', () => {
    const onChange = vi.fn();
    configureComputerUse({ onChange, onNotificationClick: vi.fn(), onResumeOwed: vi.fn() });

    stopComputerUse();

    expect(revokePermission).not.toHaveBeenCalled();
    expect(onChange).toHaveBeenCalledOnce();
  });
});
