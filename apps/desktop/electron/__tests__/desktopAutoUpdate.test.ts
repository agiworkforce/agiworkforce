import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { autoUpdater } from 'electron';
import { recordDesktopEvent } from '../runtime/desktopTelemetryService';

type Listener = (...args: unknown[]) => void;
const handlers = new Map<string, Listener>();

vi.mock('electron', () => ({
  app: { isPackaged: true, getVersion: () => '1.2.0' },
  autoUpdater: {
    setFeedURL: vi.fn(),
    on: vi.fn((event: string, listener: Listener) => handlers.set(event, listener)),
    checkForUpdates: vi.fn(),
    quitAndInstall: vi.fn(),
  },
}));
vi.mock('../runtime/desktopTelemetryService', () => ({ recordDesktopEvent: vi.fn() }));

const platform = Object.getOwnPropertyDescriptor(process, 'platform');
let update: typeof import('../desktopAutoUpdate');
const onReady = vi.fn();
const onError = vi.fn();

beforeEach(async () => {
  vi.resetModules();
  vi.clearAllMocks();
  vi.useFakeTimers();
  handlers.clear();
  Object.defineProperty(process, 'platform', { value: 'darwin' });
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  update = await import('../desktopAutoUpdate');
});
afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.restoreAllMocks();
});
afterAll(() => {
  if (platform) Object.defineProperty(process, 'platform', platform);
});

describe('native updater state', () => {
  it('distinguishes capability, checks and downloads without overlapping attempts', () => {
    expect(update.autoUpdateState()).toBe('idle');
    update.startAutoUpdate('arm64', onReady, onError);
    expect(update.autoUpdateState()).toBe('checking');
    update.checkForAutoUpdate();
    expect(autoUpdater.checkForUpdates).toHaveBeenCalledTimes(1);
    handlers.get('update-available')?.();
    expect(update.autoUpdateState()).toBe('downloading');
    update.checkForAutoUpdate();
    expect(autoUpdater.checkForUpdates).toHaveBeenCalledTimes(1);
    handlers.get('update-not-available')?.();
    expect(update.autoUpdateState()).toBe('idle');
  });

  it('holds an automatic download while the network is one to spare, and tries again later', async () => {
    const mustWait = vi.fn(async () => true);
    update.startAutoUpdate('arm64', onReady, onError, mustWait);
    await vi.advanceTimersByTimeAsync(0);

    expect(autoUpdater.checkForUpdates).not.toHaveBeenCalled();
    expect(update.autoUpdateWaiting()).toBe(true);
    expect(update.autoUpdateState()).toBe('idle');

    mustWait.mockResolvedValue(false);
    await vi.advanceTimersByTimeAsync(60 * 60_000);

    expect(autoUpdater.checkForUpdates).toHaveBeenCalledTimes(1);
    expect(update.autoUpdateWaiting()).toBe(false);
  });

  it('asks once for two checks at the same moment, and downloads when asking fails', async () => {
    const mustWait = vi.fn(async (): Promise<boolean> => {
      throw new Error('no helper');
    });
    update.startAutoUpdate('arm64', onReady, onError, mustWait);
    await update.checkForAutoUpdate();
    await vi.advanceTimersByTimeAsync(0);

    expect(autoUpdater.checkForUpdates).toHaveBeenCalledTimes(1);
  });

  it('records synchronous check failures and allows retry', () => {
    vi.mocked(autoUpdater.checkForUpdates).mockImplementationOnce(() => {
      throw new Error('offline');
    });
    update.startAutoUpdate('arm64', onReady, onError);
    expect(update.autoUpdateDownloadFailed()).toBe(true);
    update.checkForAutoUpdate();
    expect(update.autoUpdateState()).toBe('checking');
  });

  it('records feed configuration failures without claiming download progress', () => {
    vi.mocked(autoUpdater.setFeedURL).mockImplementationOnce(() => {
      throw new Error('bad feed');
    });
    update.startAutoUpdate('arm64', onReady, onError);
    expect(update.autoUpdateState()).toBe('failed');
    update.startAutoUpdate('arm64', onReady, onError);
    update.checkForAutoUpdate();
    expect(autoUpdater.setFeedURL).toHaveBeenCalledTimes(1);
    expect(autoUpdater.checkForUpdates).not.toHaveBeenCalled();
  });

  it('records an update whose signature is not ours apart from a failed download', () => {
    update.startAutoUpdate('arm64', onReady, onError);
    const recorded = vi.mocked(recordDesktopEvent);
    handlers.get('error')?.(Object.assign(new Error('offline'), { domain: 'NSURLErrorDomain' }));
    expect(recorded).toHaveBeenLastCalledWith(expect.objectContaining({ cause: 'network' }));
    handlers.get('error')?.(
      Object.assign(new Error('did not pass validation'), {
        domain: 'SQRLCodeSignatureErrorDomain',
      }),
    );
    expect(recorded).toHaveBeenLastCalledWith({
      domain: 'updater',
      outcome: 'failed',
      cause: 'signature',
    });
    expect(update.autoUpdateState()).toBe('failed');
  });

  it('preserves a staged package across later events', () => {
    update.startAutoUpdate('arm64', onReady, onError);
    handlers.get('update-downloaded')?.({}, '', '1.3.0');
    for (const event of [
      'error',
      'checking-for-update',
      'update-not-available',
      'update-available',
    ]) {
      handlers.get(event)?.(new Error('late'));
      expect(update.autoUpdateState()).toBe('ready');
      expect(update.downloadedUpdate()).toBe('1.3.0');
    }
    update.checkForAutoUpdate();
    expect(autoUpdater.checkForUpdates).toHaveBeenCalledTimes(1);
    expect(update.autoUpdateDownloadFailed()).toBe(false);
    expect(onReady).toHaveBeenCalledWith('1.3.0');
  });

  it.each([undefined, '', 'Release title', '1.2.0'])(
    'preserves unknown staged identity for %s',
    (name) => {
      update.startAutoUpdate('arm64', onReady, onError);
      handlers.get('update-downloaded')?.({}, '', name);
      expect(update.autoUpdateState()).toBe('ready');
      expect(update.downloadedUpdate()).toBe('');
      expect(onReady).toHaveBeenCalledWith('');
      expect(update.installDownloadedUpdate()).toBe(true);
      expect(autoUpdater.quitAndInstall).toHaveBeenCalledTimes(1);
    },
  );

  it('tells of an error also when it comes after the install was asked for', () => {
    update.startAutoUpdate('arm64', onReady, onError);
    handlers.get('update-downloaded')?.({}, '', '1.3.0');
    expect(update.installDownloadedUpdate()).toBe(true);
    expect(onError).not.toHaveBeenCalled();
    handlers.get('error')?.(new Error('the signature does not match'));
    expect(onError).toHaveBeenCalledTimes(1);
    expect(update.downloadedUpdate()).toBe('1.3.0');
  });

  it('reports unsupported native updates without attempting a check', () => {
    Object.defineProperty(process, 'platform', { value: 'linux' });
    update.startAutoUpdate('arm64', onReady, onError);
    expect(update.autoUpdateState()).toBe('unsupported');
    expect(update.installDownloadedUpdate()).toBe(false);
    expect(autoUpdater.checkForUpdates).not.toHaveBeenCalled();
  });
});
