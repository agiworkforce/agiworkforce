import { render, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DeviceRegistryProfile, HostBridge } from '@agiworkforce/local-runtime-contract';
import { DesktopRuntimeError } from '@agiworkforce/local-runtime-contract';

const readDeviceRegistryProfile = vi.fn<() => Promise<DeviceRegistryProfile>>();
const readDeviceHostDeclaration = vi.fn();
let session = { isLoaded: true, isSignedIn: true, sessionId: 'sess-1' as string | null };

vi.mock('../lib/runtime-client', () => ({ readDeviceRegistryProfile }));
vi.mock('../lib/device-steps', () => ({ readDeviceHostDeclaration }));
vi.mock('@/lib/client/csrf', () => ({
  addCsrfHeaders: vi.fn(async (headers: Record<string, string>) => ({
    ...headers,
    'x-csrf-token': 'csrf',
  })),
}));
vi.mock('@/lib/identity/client', () => ({ useSession: () => session }));

const {
  buildDesktopHeartbeat,
  forgetDesktopRegistration,
  sendDesktopHeartbeat,
  waitForDesktopRegistration,
} = await import('../lib/device-heartbeat');
const { useDeviceHeartbeat } = await import('../hooks/use-device-heartbeat');

const host = {
  shell: 'electron',
  platform: 'darwin',
  appVersion: '1.8.0',
} as unknown as HostBridge;

const PROFILE: DeviceRegistryProfile = {
  installId: '0d6f2f7e-5a43-4f0b-9d0e-4c1d3e2b1a00',
  name: 'Studio Mac',
  platform: 'darwin',
  osVersion: '25.6.0',
  architecture: 'arm64',
  appVersion: '1.8.0',
  capabilities: {
    browser: true,
    computerUse: true,
    localModels: false,
    localMcp: false,
    remoteControl: true,
  },
};

const fetchMock = vi.fn();

function Harness({ bridge }: { bridge: HostBridge | null }) {
  useDeviceHeartbeat(bridge);
  return null;
}

beforeEach(() => {
  vi.clearAllMocks();
  forgetDesktopRegistration();
  session = { isLoaded: true, isSignedIn: true, sessionId: 'sess-1' };
  fetchMock.mockResolvedValue({ ok: true });
  vi.stubGlobal('fetch', fetchMock);
  readDeviceRegistryProfile.mockResolvedValue(PROFILE);
});

afterEach(() => {
  delete window.agiHost;
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('the desktop heartbeat', () => {
  it('reports OS, architecture, version, shell and capabilities in the registry vocabulary', () => {
    expect(buildDesktopHeartbeat(host, PROFILE)).toEqual({
      surface: 'desktop',
      installId: PROFILE.installId,
      name: 'Studio Mac',
      os: 'macos',
      osVersion: '25.6.0',
      architecture: 'arm64',
      appVersion: '1.8.0',
      shell: 'electron',
      capabilities: PROFILE.capabilities,
    });
  });

  it('sends nothing the server would refuse', () => {
    expect(buildDesktopHeartbeat(host, { ...PROFILE, installId: 'x' })).toBeNull();
  });

  it('posts with CSRF headers to the heartbeat route', async () => {
    await expect(sendDesktopHeartbeat(host)).resolves.toBe(true);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('/api/devices/heartbeat');
    expect(init.method).toBe('POST');
    expect(init.headers).toMatchObject({ 'x-csrf-token': 'csrf' });
    expect(JSON.parse(String(init.body))).toMatchObject({ surface: 'desktop', os: 'macos' });
  });

  it('falls back to the host declaration on a shell without the registry command', async () => {
    readDeviceRegistryProfile.mockRejectedValue(
      new DesktopRuntimeError({ code: 'unknown-command', message: 'no command' }),
    );
    readDeviceHostDeclaration.mockResolvedValue({
      deviceId: PROFILE.installId,
      deviceName: 'Old Mac',
      platform: 'darwin',
      appVersion: '1.2.0',
      capabilities: [],
      roots: [],
    });

    await expect(sendDesktopHeartbeat(host)).resolves.toBe(true);
    expect(
      JSON.parse(String((fetchMock.mock.calls[0] as [string, RequestInit])[1].body)),
    ).toMatchObject({
      name: 'Old Mac',
      appVersion: '1.2.0',
      capabilities: { remoteControl: false },
    });
  });

  it('beats once signed in inside the shell, and never in a browser or signed out', async () => {
    const view = render(<Harness bridge={null} />);
    expect(fetchMock).not.toHaveBeenCalled();

    session = { isLoaded: true, isSignedIn: false, sessionId: null };
    view.rerender(<Harness bridge={host} />);
    expect(fetchMock).not.toHaveBeenCalled();

    session = { isLoaded: true, isSignedIn: true, sessionId: 'sess-1' };
    view.rerender(<Harness bridge={host} />);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
  });

  it('lets a chat wait until the server has this computer under the new sign-in', async () => {
    window.agiHost = host;
    const view = render(<Harness bridge={host} />);
    await waitForDesktopRegistration();
    await waitForDesktopRegistration();
    expect(fetchMock).toHaveBeenCalledTimes(1);

    let answer: (response: { ok: boolean }) => void = () => undefined;
    fetchMock.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    session = { isLoaded: true, isSignedIn: true, sessionId: 'sess-2' };
    view.rerender(<Harness bridge={host} />);
    const ready = vi.fn();
    const waiting = waitForDesktopRegistration().then(ready);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(ready).not.toHaveBeenCalled();

    answer({ ok: true });
    await waiting;
    expect(ready).toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('asks again before the next chat when the server did not take the last heartbeat', async () => {
    window.agiHost = host;
    fetchMock.mockResolvedValueOnce({ ok: false });
    await waitForDesktopRegistration();
    await waitForDesktopRegistration();
    await waitForDesktopRegistration();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('holds no chat up when the server does not answer', async () => {
    vi.useFakeTimers();
    window.agiHost = host;
    fetchMock.mockReturnValue(new Promise(() => undefined));
    const ready = vi.fn();
    void waitForDesktopRegistration().then(ready);
    await vi.advanceTimersByTimeAsync(2_900);
    expect(ready).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(200);
    expect(ready).toHaveBeenCalled();
  });
});
