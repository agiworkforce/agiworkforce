import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEVICE_HOST_HEADER } from '@agiworkforce/local-runtime-contract';

const host = vi.hoisted(() => ({
  readDeviceHostDeclaration: vi.fn(),
  waitForDesktopRegistration: vi.fn(),
}));
vi.mock('@/features/desktop-host', () => host);

import { readChatHostContext } from '../host-headers';

const DECLARATION = {
  deviceId: 'install-1',
  deviceName: 'Work MacBook',
  platform: 'darwin',
  appVersion: '1.0.0',
  capabilities: ['filesystem.read'],
  roots: [{ id: 'root-1', name: 'Documents', path: '/Users/a/Documents' }],
};

beforeEach(() => {
  vi.clearAllMocks();
  host.readDeviceHostDeclaration.mockResolvedValue(DECLARATION);
  host.waitForDesktopRegistration.mockResolvedValue(undefined);
});

describe('what a chat tells the cloud about its computer', () => {
  it('names the computer only after its sign-in was reported', async () => {
    let registered: () => void = () => undefined;
    host.waitForDesktopRegistration.mockReturnValue(
      new Promise<void>((resolve) => (registered = resolve)),
    );
    const answered = vi.fn();
    const reading = readChatHostContext().then((context) => {
      answered();
      return context;
    });
    await vi.waitFor(() => expect(host.waitForDesktopRegistration).toHaveBeenCalled());
    expect(answered).not.toHaveBeenCalled();

    registered();
    expect(Object.keys((await reading).headers)).toEqual([DEVICE_HOST_HEADER]);
  });

  it('waits for nothing in a browser, or with no step to offer', async () => {
    host.readDeviceHostDeclaration.mockResolvedValue(null);
    await expect(readChatHostContext()).resolves.toMatchObject({ surface: 'web', headers: {} });
    host.readDeviceHostDeclaration.mockResolvedValue({ ...DECLARATION, roots: [] });
    await expect(readChatHostContext()).resolves.toMatchObject({ surface: 'desktop', headers: {} });
    expect(host.waitForDesktopRegistration).not.toHaveBeenCalled();
  });
});
