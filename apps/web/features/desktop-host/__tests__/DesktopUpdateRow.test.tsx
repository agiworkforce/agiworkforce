import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { HostBridge, HostUpdateAvailability } from '@agiworkforce/local-runtime-contract';
import { DesktopUpdateRow } from '../components/DesktopUpdateRow';
import { hostBridgeStub } from '@/test/host-bridge-stub';
import { PRODUCT_NAMES } from '@agiworkforce/types';

function installHost(overrides: Partial<HostBridge> = {}): HostBridge {
  const host: HostBridge = {
    ...hostBridgeStub(),
    platform: 'electron-darwin',
    appVersion: '1.2.0',
    invokeRuntime: async () => ({
      ok: false as const,
      error: { code: 'unsupported-platform' as const, message: 'no runtime in this test host' },
    }),
    onDeepLink: () => () => undefined,
    onVoiceHotkey: () => () => undefined,
    onRuntimeEvent: () => () => undefined,
    openExternal: async () => undefined,
    notify: async () => undefined,
    checkForUpdate: async () => ({
      available: false,
      currentVersion: '1.2.0',
      version: '1.2.0',
      downloadUrl: '',
    }),
    openUpdateInstaller: async () => undefined,
    ...overrides,
  };
  window.agiHost = host;
  return host;
}

afterEach(() => {
  delete window.agiHost;
});

describe('DesktopUpdateRow', () => {
  it('offers a manual installer when automatic capability has no active download', async () => {
    installHost({
      checkForUpdate: async () => ({
        available: true,
        currentVersion: '1.2.0',
        version: '1.3.0',
        downloadUrl: '',
        installsAutomatically: true,
      }),
    });
    render(<DesktopUpdateRow />);
    await userEvent.click(screen.getByRole('button', { name: 'Check for updates' }));
    expect(await screen.findByRole('button', { name: 'Download installer' })).toBeEnabled();
    expect(screen.getByRole('status')).not.toHaveTextContent('downloading');
  });

  it('says why a newer version is not downloading on a low-data network', async () => {
    installHost({
      checkForUpdate: async () => ({
        available: true,
        currentVersion: '1.2.0',
        version: '1.3.0',
        downloadUrl: '',
        waitingForNetwork: true,
      }),
    });
    render(<DesktopUpdateRow />);
    await userEvent.click(screen.getByRole('button', { name: 'Check for updates' }));

    const status = await screen.findByRole('status');
    expect(status).toHaveTextContent('Version 1.3.0 is available.');
    expect(status).toHaveTextContent('waits for another network');
    expect(screen.getByRole('button', { name: 'Download installer' })).toBeEnabled();
  });

  it('shows why a check did not complete, and nothing about a version', async () => {
    const failure = `${PRODUCT_NAMES.desktop} could not reach the update service in time.`;
    installHost({
      checkForUpdate: async () => ({
        available: false,
        currentVersion: '1.2.0',
        version: '1.2.0',
        downloadUrl: '',
        failure,
      }),
    });
    render(<DesktopUpdateRow />);

    await userEvent.click(screen.getByRole('button', { name: 'Check for updates' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(failure);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('uses staged identity and keeps restart available when latest metadata failed', async () => {
    installHost({
      restartToUpdate: vi.fn(),
      checkForUpdate: async () => ({
        available: true,
        currentVersion: '1.2.0',
        version: '',
        stagedVersion: null,
        downloadUrl: '',
        readyToInstall: true,
        metadataError: 'Latest version could not be checked.',
      }),
    });
    render(<DesktopUpdateRow />);
    await userEvent.click(screen.getByRole('button', { name: 'Check for updates' }));
    expect(await screen.findByRole('button', { name: 'Relaunch to update' })).toBeEnabled();
    expect(screen.getByRole('status')).toHaveTextContent('An update is ready.');
    expect(screen.getByRole('alert')).toHaveTextContent('Latest version could not be checked.');
  });

  it('labels the installer fallback honestly on a host without restart', async () => {
    const openUpdateInstaller = vi.fn();
    installHost({
      restartToUpdate: undefined,
      openUpdateInstaller,
      checkForUpdate: async () => ({
        available: true,
        currentVersion: '1.2.0',
        version: '1.3.0',
        downloadUrl: '',
        readyToInstall: true,
      }),
    });
    render(<DesktopUpdateRow />);
    await userEvent.click(screen.getByRole('button', { name: 'Check for updates' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Download installer' }));
    expect(openUpdateInstaller).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('button', { name: 'Relaunch to update' })).toBeNull();
  });

  it('renders nothing in a browser', () => {
    const { container } = render(<DesktopUpdateRow />);
    expect(container).toBeEmptyDOMElement();
  });

  it.each([
    [undefined, 'No installer is published for this update channel.'],
    ['1.1.0', 'No newer version is available.'],
    ['1.2.0', 'This is the latest version.'],
  ])(
    'reports the update status when the published version is %j',
    async (latestVersion, status) => {
      installHost({
        checkForUpdate: async () => ({
          available: false,
          currentVersion: '1.2.0',
          version: latestVersion ?? '1.2.0',
          ...(latestVersion ? { latestVersion } : {}),
          downloadUrl: latestVersion ? 'https://agiworkforce.com/api/download' : '',
        }),
      });
      render(<DesktopUpdateRow />);
      expect(screen.getByText(/1\.2\.0/u)).toBeInTheDocument();

      await userEvent.click(screen.getByRole('button', { name: 'Check for updates' }));
      expect(await screen.findByRole('status')).toHaveTextContent(status);
      expect(screen.queryByRole('button', { name: 'Download installer' })).toBeNull();
    },
  );

  it('offers the installer when a newer version is published', async () => {
    const openUpdateInstaller = vi.fn().mockResolvedValue(undefined);
    installHost({
      checkForUpdate: async () => ({
        available: true,
        currentVersion: '1.2.0',
        version: '1.3.0',
        downloadUrl: 'https://agiworkforce.com/api/download?platform=mac&app=cloud&arch=arm64',
      }),
      openUpdateInstaller,
    });
    render(<DesktopUpdateRow />);

    await userEvent.click(screen.getByRole('button', { name: 'Check for updates' }));
    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent('Version 1.3.0 is available.');
    });

    await userEvent.click(screen.getByRole('button', { name: 'Download installer' }));
    expect(openUpdateInstaller).toHaveBeenCalledTimes(1);
  });

  it('offers a restart once the shell has downloaded the update', async () => {
    const openUpdateInstaller = vi.fn().mockResolvedValue(undefined);
    const restartToUpdate = vi.fn().mockResolvedValue(undefined);
    installHost({
      restartToUpdate,
      checkForUpdate: async () => ({
        available: true,
        currentVersion: '1.2.0',
        version: '1.3.0',
        downloadUrl: 'https://agiworkforce.com/api/download?platform=mac&app=cloud&arch=arm64',
        readyToInstall: true,
        checkedAt: '2026-10-10T12:00:00.000Z',
      }),
      openUpdateInstaller,
    });
    render(<DesktopUpdateRow />);

    await userEvent.click(screen.getByRole('button', { name: 'Check for updates' }));
    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent('Version 1.3.0 is ready.');
    });
    expect(screen.getByText(/^Last checked /u)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Download installer' })).toBeNull();

    await userEvent.click(screen.getByRole('button', { name: 'Relaunch to update' }));
    expect(restartToUpdate).toHaveBeenCalledTimes(1);
    expect(openUpdateInstaller).not.toHaveBeenCalled();
  });

  it('says so when the restart into the update fails, without the raw bridge error', async () => {
    installHost({
      restartToUpdate: vi
        .fn()
        .mockRejectedValue(
          new Error(
            "Error invoking remote method 'agi:restart-to-update': Error: No downloaded update is ready to install.",
          ),
        ),
      checkForUpdate: async () => ({
        available: true,
        currentVersion: '1.2.0',
        version: '1.3.0',
        downloadUrl: 'https://agiworkforce.com/api/download?platform=mac&app=cloud&arch=arm64',
        readyToInstall: true,
      }),
    });
    render(<DesktopUpdateRow />);

    await userEvent.click(screen.getByRole('button', { name: 'Check for updates' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Relaunch to update' }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(
      `${PRODUCT_NAMES.desktop} could not restart to install the update.`,
    );
    expect(alert).not.toHaveTextContent('Error invoking remote method');
    expect(screen.getByRole('button', { name: 'Relaunch to update' })).toBeEnabled();
  });

  it.each([
    ['deferred', 'status', `The update will install the next time ${PRODUCT_NAMES.desktop} quits.`],
    ['not-ready', 'alert', 'The update has not finished downloading.'],
  ] as const)('says what happened when the restart is %s', async (outcome, role, text) => {
    installHost({
      restartToUpdate: vi.fn().mockResolvedValue(outcome),
      checkForUpdate: async () => ({
        available: true,
        currentVersion: '1.2.0',
        version: '1.3.0',
        downloadUrl: 'https://agiworkforce.com/api/download?platform=mac&app=cloud&arch=arm64',
        readyToInstall: true,
      }),
    });
    render(<DesktopUpdateRow />);

    await userEvent.click(screen.getByRole('button', { name: 'Check for updates' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Relaunch to update' }));

    await waitFor(() => {
      expect(screen.getByRole(role)).toHaveTextContent(text);
    });
  });

  it('offers nothing to click while the update downloads', async () => {
    installHost({
      checkForUpdate: async () => ({
        available: true,
        currentVersion: '1.2.0',
        version: '1.3.0',
        downloadUrl: 'https://agiworkforce.com/api/download?platform=mac&app=cloud&arch=arm64',
        downloading: true,
      }),
    });
    render(<DesktopUpdateRow />);

    await userEvent.click(screen.getByRole('button', { name: 'Check for updates' }));
    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent(
        'Downloading an update. We’ll tell you when it’s ready.',
      );
    });
    expect(screen.queryByRole('button', { name: 'Download installer' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Relaunch to update' })).toBeNull();
    expect(screen.queryByText(/^Last checked /u)).toBeNull();
  });

  it('offers a relaunch when the download finishes without requiring another check', async () => {
    let emit: Parameters<HostBridge['onRuntimeEvent']>[0] | undefined;
    const unsubscribe = vi.fn();
    const checkForUpdate = vi.fn(async () => ({
      available: true,
      currentVersion: '1.2.0',
      version: '1.3.0',
      downloadUrl: '',
      downloading: true,
    }));
    installHost({
      checkForUpdate,
      restartToUpdate: vi.fn(),
      onRuntimeEvent: (listener) => {
        emit = listener;
        return unsubscribe;
      },
    });
    const { unmount } = render(<DesktopUpdateRow />);

    await userEvent.click(screen.getByRole('button', { name: 'Check for updates' }));
    expect(screen.getByRole('status')).toHaveTextContent(
      'Downloading an update. We’ll tell you when it’s ready.',
    );
    expect(emit).toBeDefined();
    act(() => emit?.({ kind: 'update-ready', version: '1.3.0' }));
    expect(screen.getByRole('status')).toHaveTextContent('Version 1.3.0 is ready.');
    expect(screen.getByRole('button', { name: 'Relaunch to update' })).toBeEnabled();
    expect(checkForUpdate).toHaveBeenCalledTimes(1);
    unmount();
    expect(unsubscribe).toHaveBeenCalledTimes(1);
  });

  it('keeps the staged update visible when an older update check completes later', async () => {
    let emit: Parameters<HostBridge['onRuntimeEvent']>[0] | undefined;
    let complete!: (value: HostUpdateAvailability) => void;
    const check = new Promise<HostUpdateAvailability>((resolve) => {
      complete = resolve;
    });
    installHost({
      checkForUpdate: () => check,
      restartToUpdate: vi.fn(),
      onRuntimeEvent: (listener) => {
        emit = listener;
        return () => undefined;
      },
    });
    render(<DesktopUpdateRow />);
    await userEvent.click(screen.getByRole('button', { name: 'Check for updates' }));

    act(() => emit?.({ kind: 'update-ready', version: '' }));
    await act(async () =>
      complete({
        available: false,
        currentVersion: '1.2.0',
        version: '1.2.0',
        downloadUrl: '',
      }),
    );

    expect(screen.getByRole('status')).toHaveTextContent('An update is ready.');
    expect(screen.getByRole('button', { name: 'Relaunch to update' })).toBeEnabled();
  });

  it('reports a failed check without claiming the app is current', async () => {
    installHost({
      checkForUpdate: async () => {
        throw new Error(`${PRODUCT_NAMES.desktop} update information is unavailable (503).`);
      },
    });
    render(<DesktopUpdateRow />);

    await userEvent.click(screen.getByRole('button', { name: 'Check for updates' }));
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(
        'Something went wrong on our side. Try again shortly.',
      );
    });
    expect(screen.queryByRole('status')).toBeNull();
    expect(screen.getByRole('button', { name: 'Check for updates' })).toBeEnabled();
  });
});
