import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/client/csrf', () => ({
  addCsrfHeaders: vi.fn(async () => ({ 'x-csrf-token': 'test-token' })),
}));

import { DEVICE_INSTALL_ID_HEADER } from '@agiworkforce/cloud-contracts';
import { DEVICE_REGISTRY_PROFILE_COMMAND } from '@agiworkforce/local-runtime-contract';
import { LinkedDevicesPanel, type LinkedDevice } from '../LinkedDevicesPanel';
import { PRODUCT_NAMES } from '@agiworkforce/types';

const DESKTOP = {
  id: '11111111-2222-4333-8444-555555555555',
  kind: 'desktop' as const,
  name: 'Work laptop',
  platform: 'macos',
  version: '1.4.0',
  lastSeenAt: '2026-08-19T10:00:00.000Z',
  registeredAt: '2026-06-01T10:00:00.000Z',
  hasLiveCredential: true,
};

function jsonResponse(body: unknown, ok = true, status = 200) {
  return { ok, status, json: async () => body, text: async () => JSON.stringify(body) };
}

const fetchMock = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal('fetch', fetchMock);
});

describe('LinkedDevicesPanel', () => {
  it('tells two apps on one computer apart and never reports an unknown sign-in', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({
        devices: [
          { ...DESKTOP, name: 'Mac.attlocal.net', hasLiveCredential: null },
          {
            ...DESKTOP,
            id: '22222222-2222-4333-8444-555555555555',
            kind: 'vscode' as const,
            name: 'Mac.attlocal.net',
            hasLiveCredential: null,
          },
        ],
        totalCount: 2,
      }),
    );

    render(<LinkedDevicesPanel />);

    expect(
      await screen.findByRole('button', {
        name: `Unlink the ${PRODUCT_NAMES.desktop} app on Mac.attlocal.net`,
      }),
    ).toBeVisible();
    expect(
      screen.getByRole('button', { name: 'Unlink the VS Code extension on Mac.attlocal.net' }),
    ).toBeVisible();
    expect(screen.queryByText(/Signed in unknown/)).toBeNull();
  });

  it('lists a linked device and says whether it still holds a credential', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ devices: [DESKTOP], totalCount: 1 }));

    render(<LinkedDevicesPanel />);

    expect(await screen.findByText(/Work laptop/)).toBeVisible();
    expect(
      screen.getByRole('button', {
        name: `Unlink the ${PRODUCT_NAMES.desktop} app on Work laptop`,
      }),
    ).toBeVisible();
  });

  describe('in the desktop app', () => {
    beforeEach(() => {
      vi.stubGlobal('agiHost', {
        version: 1,
        shell: 'electron',
        platform: 'darwin',
        invokeRuntime: async (command: string) => ({
          ok: command === DEVICE_REGISTRY_PROFILE_COMMAND,
          value: { installId: 'install-of-this-app' },
        }),
      });
    });
    afterEach(() => {
      vi.unstubAllGlobals();
    });

    it('marks this computer among others of the same name, also while another sign-in holds it', async () => {
      const mac = { ...DESKTOP, name: 'Mac', isCurrent: false, isThisInstall: false };
      fetchMock.mockResolvedValue(
        jsonResponse({
          devices: [
            { ...mac, id: '22222222-2222-4333-8444-555555555555' },
            { ...mac, version: '9.9.9', isThisInstall: true },
          ],
          totalCount: 2,
        }),
      );

      render(<LinkedDevicesPanel />);

      const mark = await screen.findByText('This device');
      expect(mark.parentElement?.parentElement).toHaveTextContent('9.9.9');
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/settings/devices',
        expect.objectContaining({
          headers: { [DEVICE_INSTALL_ID_HEADER]: 'install-of-this-app' },
        }),
      );
    });

    it('leaves this computer out of unlinking the others while another sign-in holds it', async () => {
      const mac = { ...DESKTOP, name: 'Mac', isCurrent: false, isThisInstall: true };
      const others = [
        { ...DESKTOP, id: '22222222-2222-4333-8444-555555555555', name: 'Old Mac' },
        { ...DESKTOP, id: '33333333-2222-4333-8444-555555555555', name: 'Older Mac' },
      ].map((device) => ({ ...device, isCurrent: false, isThisInstall: false }));
      fetchMock
        .mockResolvedValueOnce(jsonResponse({ devices: [mac, ...others], totalCount: 3 }))
        .mockResolvedValue(jsonResponse({ message: 'Device unlinked', revokedCredentials: 1 }));

      render(<LinkedDevicesPanel />);
      await userEvent.click(
        await screen.findByRole('button', { name: 'Unlink all other devices' }),
      );
      expect(await screen.findByText('Unlink 2 other devices?')).toBeVisible();
      await userEvent.click(screen.getByRole('button', { name: 'Unlink other devices' }));

      expect(await screen.findByRole('status')).toHaveTextContent('Unlinked 2 devices.');
      expect(
        fetchMock.mock.calls
          .filter(([, init]) => (init as RequestInit).method === 'DELETE')
          .map(([url]) => url),
      ).toEqual(others.map((device) => `/api/settings/devices/${device.id}`));
      expect(screen.getByText('This device')).toBeVisible();
      expect(screen.queryByRole('button', { name: 'Unlink all other devices' })).toBeNull();
    });

    describe('while another sign-in holds the entry of this computer', () => {
      const HELD = { ...DESKTOP, isCurrent: false, isThisInstall: true };
      const OTHER = {
        ...DESKTOP,
        id: '22222222-2222-4333-8444-555555555555',
        name: 'Old phone',
        isCurrent: false,
        isThisInstall: false,
      };
      const ONE = `Unlink the ${PRODUCT_NAMES.desktop} app on Work laptop`;
      const ACTIVE =
        'This computer’s entry is held by another sign-in that is still active, which can be another computer set up from a copy of this one.';
      const UNKNOWN = ACTIVE.replace('is still active', 'may still be active');

      async function questionOf(button: string, held: LinkedDevice): Promise<HTMLElement> {
        fetchMock.mockResolvedValue(jsonResponse({ devices: [held, OTHER], totalCount: 2 }));
        render(<LinkedDevicesPanel />);
        if (held.hasLiveCredential === false) {
          await userEvent.click(await screen.findByText('Signed out (1)'));
        }
        await userEvent.click(await screen.findByRole('button', { name: button }));
        return screen.findByRole('alertdialog');
      }

      it.each([
        ['is active', true, ACTIVE],
        ['could not be checked', null, UNKNOWN],
      ])('says so in both questions when that sign-in %s', async (_name, live, words) => {
        const held = { ...HELD, hasLiveCredential: live };
        const all = await questionOf('Unlink all other devices', held);
        expect(all).toHaveTextContent('Unlink 1 other device?');
        expect(all).toHaveTextContent(
          `This device stays signed in. ${words} Unlink it in its own row to end it.`,
        );
        cleanup();

        const one = await questionOf(ONE, held);
        expect(one).toHaveTextContent(`${words} That sign-in ends and you stay signed in here.`);
        expect(one).not.toHaveTextContent('This is the computer you are using now');
        expect(one).not.toHaveTextContent('That device is signed out');
      });

      it('names no other holder once that sign-in has ended', async () => {
        const held = { ...HELD, hasLiveCredential: false };
        const all = await questionOf('Unlink all other devices', held);
        expect(all).toHaveTextContent('This device stays signed in.');
        expect(all).not.toHaveTextContent('held by another sign-in');
        cleanup();

        expect(await questionOf(ONE, held)).toHaveTextContent(
          'This is the computer you are using now',
        );
      });
    });
  });

  it('names no install in a browser', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ devices: [DESKTOP], totalCount: 1 }));

    render(<LinkedDevicesPanel />);

    await screen.findByText(/Work laptop/);
    expect(fetchMock.mock.calls[0]?.[1]).toMatchObject({ headers: {} });
    expect(screen.queryByText('This device')).toBeNull();
  });

  it('folds signed-out devices into a collapsed group below the signed-in ones', async () => {
    const signedOut = {
      ...DESKTOP,
      id: '22222222-2222-4333-8444-555555555555',
      kind: 'cli' as const,
      name: 'Old laptop',
      hasLiveCredential: false,
    };
    fetchMock.mockResolvedValue(jsonResponse({ devices: [signedOut, DESKTOP], totalCount: 2 }));
    const user = userEvent.setup();

    render(<LinkedDevicesPanel />);

    expect(await screen.findByText(/Work laptop/)).toBeVisible();
    const group = screen.getByText('Signed out (1)');
    expect(group.querySelector('svg')).not.toBeNull();
    expect(screen.getByText(/Old laptop/)).not.toBeVisible();
    await user.click(group);
    expect(screen.getByText(/Old laptop/)).toBeVisible();
    expect(screen.getByRole('button', { name: /Unlink .*Old laptop/ })).toBeVisible();
  });

  it('says so plainly when no app is linked instead of rendering an empty table', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ devices: [], totalCount: 0 }));

    render(<LinkedDevicesPanel />);

    expect(await screen.findByText('No app is linked to this account.')).toBeVisible();
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('sends CSRF headers with the unlink and drops the row only on success', async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ devices: [DESKTOP], totalCount: 1 }))
      .mockResolvedValueOnce(jsonResponse({ message: 'Device unlinked', revokedCredentials: 2 }));

    render(<LinkedDevicesPanel />);
    await userEvent.click(
      await screen.findByRole('button', {
        name: `Unlink the ${PRODUCT_NAMES.desktop} app on Work laptop`,
      }),
    );
    // Unlinking revokes credentials, so it asks before sending anything.
    await userEvent.click(await screen.findByRole('button', { name: 'Unlink device' }));

    await waitFor(() => {
      const [url, init] = fetchMock.mock.calls[1] as [string, RequestInit];
      expect(url).toBe(`/api/settings/devices/${DESKTOP.id}`);
      expect(init.method).toBe('DELETE');
      expect(init.headers).toMatchObject({ 'x-csrf-token': 'test-token' });
    });

    await waitFor(() => expect(screen.queryByText(/Work laptop/)).toBeNull());
  });

  it('names the browser a legacy Chrome row sent as its operating system version, as the browser', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({
        devices: [
          {
            ...DESKTOP,
            kind: 'chrome' as const,
            name: null,
            platform: 'macos',
            version: '1.2.0',
            osVersion: '158.0.0.0',
            architecture: 'arm64',
          },
        ],
        totalCount: 1,
      }),
    );

    render(<LinkedDevicesPanel />);

    expect(
      await screen.findByText(/Chrome extension, 1\.2\.0, Chrome 158\.0\.0\.0, macOS arm64/),
    ).toBeVisible();
    expect(screen.queryByText(/macOS 158/)).toBeNull();
  });

  it('shows a current Chrome row as the extension and browser it reports, then the operating system', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({
        devices: [
          {
            ...DESKTOP,
            kind: 'chrome' as const,
            name: null,
            platform: 'macos',
            version: '1.2.0 (Chrome 158.0.0.0)',
            osVersion: null,
            architecture: 'arm64',
          },
        ],
        totalCount: 1,
      }),
    );

    render(<LinkedDevicesPanel />);

    expect(
      await screen.findByText('Chrome extension, 1.2.0 (Chrome 158.0.0.0), macOS arm64'),
    ).toBeVisible();
  });

  describe('unlinking every other device', () => {
    const FIRST = { ...DESKTOP, isCurrent: false };
    const SECOND = {
      ...DESKTOP,
      id: '22222222-2222-4333-8444-555555555555',
      name: 'Old phone',
      isCurrent: false,
    };
    const THIRD = {
      ...DESKTOP,
      id: '33333333-2222-4333-8444-555555555555',
      name: 'Old tablet',
      isCurrent: false,
    };
    const deleted = () =>
      fetchMock.mock.calls
        .slice(1)
        .filter(([, init]) => (init as RequestInit).method === 'DELETE')
        .map(([url]) => url);

    async function openConfirm() {
      await userEvent.click(
        await screen.findByRole('button', { name: 'Unlink all other devices' }),
      );
      expect(await screen.findByText(/Those devices are signed out/)).toBeVisible();
      expect(screen.getByRole('alertdialog')).toHaveAttribute('lang', 'en');
      await userEvent.click(screen.getByRole('button', { name: 'Unlink other devices' }));
    }

    it('asks first, then uses the per-device path for each and never the device this browser signed in through', async () => {
      const current = { ...DESKTOP, isCurrent: true };
      fetchMock
        .mockResolvedValueOnce(jsonResponse({ devices: [current, SECOND, THIRD], totalCount: 3 }))
        .mockResolvedValue(jsonResponse({ message: 'Device unlinked', revokedCredentials: 1 }));

      render(<LinkedDevicesPanel />);
      expect(await screen.findByText('This device')).toBeVisible();
      await userEvent.click(screen.getByRole('button', { name: 'Unlink all other devices' }));
      expect(fetchMock).toHaveBeenCalledTimes(1);
      await userEvent.click(await screen.findByRole('button', { name: 'Unlink other devices' }));

      await waitFor(() => expect(deleted()).toHaveLength(2));
      expect(deleted()).toEqual([
        `/api/settings/devices/${SECOND.id}`,
        `/api/settings/devices/${THIRD.id}`,
      ]);
      await waitFor(() => expect(screen.queryByText(/Old phone/)).toBeNull());
      expect(screen.getByText(/Work laptop/)).toBeVisible();
      expect(
        screen.getByRole('button', {
          name: `Unlink the ${PRODUCT_NAMES.desktop} app on Work laptop`,
        }),
      ).toBeVisible();
      expect(await screen.findByRole('status')).toHaveTextContent('Unlinked 2 devices.');
    });

    it('closes the confirmation as soon as it is accepted and keeps progress on the panel to the last device', async () => {
      const releases: Array<(value: unknown) => void> = [];
      const held = () => new Promise((resolve) => releases.push(resolve));
      fetchMock
        .mockResolvedValueOnce(jsonResponse({ devices: [FIRST, SECOND], totalCount: 2 }))
        .mockImplementationOnce(held)
        .mockImplementationOnce(held);

      render(<LinkedDevicesPanel />);
      await openConfirm();

      await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
      expect(screen.getByRole('button', { name: 'Unlinking 1 of 2…' })).toBeDisabled();

      releases[0]?.(jsonResponse({ message: 'Device unlinked' }));
      // One row is left and its request is still out: the progress stays.
      expect(await screen.findByRole('button', { name: 'Unlinking 2 of 2…' })).toBeDisabled();

      releases[1]?.(jsonResponse({ message: 'Device unlinked' }));
      expect(await screen.findByRole('status')).toHaveTextContent('Unlinked 2 devices.');
    });

    it('says plainly when no device could be unlinked', async () => {
      fetchMock
        .mockResolvedValueOnce(jsonResponse({ devices: [FIRST, SECOND], totalCount: 2 }))
        .mockResolvedValueOnce(jsonResponse({ error: 'Something broke' }, false, 500))
        .mockResolvedValueOnce(jsonResponse({ error: 'Something broke' }, false, 500));

      render(<LinkedDevicesPanel />);
      await openConfirm();

      const result = await screen.findByRole('status');
      expect(result).toHaveTextContent('2 devices could not be unlinked.');
    });

    it('names the device that stays signed in, and says so in the desktop app too', async () => {
      fetchMock.mockResolvedValueOnce(
        jsonResponse({ devices: [{ ...DESKTOP, isCurrent: true }, SECOND], totalCount: 2 }),
      );
      render(<LinkedDevicesPanel />);
      await userEvent.click(
        await screen.findByRole('button', { name: 'Unlink all other devices' }),
      );

      expect(await screen.findByText(/This device stays signed in\./)).toBeVisible();
      expect(screen.queryByText(/This browser/)).toBeNull();
    });

    it('reports a single failing other device in the singular', async () => {
      fetchMock
        .mockResolvedValueOnce(
          jsonResponse({ devices: [{ ...DESKTOP, isCurrent: true }, SECOND], totalCount: 2 }),
        )
        .mockResolvedValueOnce(jsonResponse({ error: 'Something broke' }, false, 500));

      render(<LinkedDevicesPanel />);
      await openConfirm();

      expect(await screen.findByRole('status')).toHaveTextContent(
        'The other device could not be unlinked.',
      );
    });

    it('counts a device that is already gone as unlinked and carries on to the rest', async () => {
      fetchMock
        .mockResolvedValueOnce(jsonResponse({ devices: [FIRST, SECOND, THIRD], totalCount: 3 }))
        .mockResolvedValueOnce(jsonResponse({ message: 'Device unlinked' }))
        .mockResolvedValueOnce(jsonResponse({ error: 'Device not found' }, false, 404))
        .mockResolvedValueOnce(jsonResponse({ message: 'Device unlinked' }));

      render(<LinkedDevicesPanel />);
      await openConfirm();

      expect(await screen.findByRole('status')).toHaveTextContent('Unlinked 3 devices.');
      expect(deleted()).toHaveLength(3);
      expect(await screen.findByText('No app is linked to this account.')).toBeVisible();
    });

    it('carries on past a failure, names what was not unlinked and retries only the rest', async () => {
      fetchMock
        .mockResolvedValueOnce(jsonResponse({ devices: [FIRST, SECOND, THIRD], totalCount: 3 }))
        .mockResolvedValueOnce(jsonResponse({ message: 'Device unlinked' }))
        .mockResolvedValueOnce(jsonResponse({ error: 'Something broke' }, false, 500))
        .mockResolvedValueOnce(jsonResponse({ message: 'Device unlinked' }));

      render(<LinkedDevicesPanel />);
      await openConfirm();

      const result = await screen.findByRole('status');
      expect(result).toHaveTextContent('Unlinked 2 of 3 devices. 1 could not be unlinked.');
      expect(result).not.toHaveTextContent('Old phone');
      expect(screen.getByText('Could not be unlinked')).toBeVisible();
      expect(deleted()).toEqual([
        `/api/settings/devices/${FIRST.id}`,
        `/api/settings/devices/${SECOND.id}`,
        `/api/settings/devices/${THIRD.id}`,
      ]);
      expect(
        screen.getByText(/Old phone/, { selector: 'div[style*="font-size: 14px"]' }),
      ).toBeVisible();

      fetchMock.mockResolvedValueOnce(jsonResponse({ message: 'Device unlinked' }));
      await userEvent.click(screen.getByRole('button', { name: 'Retry' }));

      await waitFor(() => expect(deleted()).toHaveLength(4));
      expect(deleted()[3]).toBe(`/api/settings/devices/${SECOND.id}`);
      expect(await screen.findByRole('status')).toHaveTextContent('Unlinked 1 device.');
    });

    it('waits out the per-minute limit on the one-device path and carries on', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      try {
        const limited = {
          ok: false,
          status: 429,
          headers: new Headers({ 'Retry-After': '30' }),
          json: async () => ({ error: 'Too many requests' }),
        };
        fetchMock
          .mockResolvedValueOnce(jsonResponse({ devices: [FIRST, SECOND], totalCount: 2 }))
          .mockResolvedValueOnce(jsonResponse({ message: 'Device unlinked' }))
          .mockResolvedValueOnce(limited)
          .mockResolvedValue(jsonResponse({ message: 'Device unlinked' }));

        render(<LinkedDevicesPanel />);
        await openConfirm();
        await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3));
        expect(screen.getByText(/Old phone/)).toBeVisible();

        await vi.advanceTimersByTimeAsync(30_000);
        await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(4));
        expect(await screen.findByRole('status')).toHaveTextContent('Unlinked 2 devices.');
      } finally {
        vi.useRealTimers();
      }
    });

    it('offers no bulk action when the list does not say which device is this one', async () => {
      fetchMock.mockResolvedValue(
        jsonResponse({ devices: [DESKTOP, { ...SECOND, isCurrent: undefined }], totalCount: 2 }),
      );
      render(<LinkedDevicesPanel />);
      await screen.findByText(/Old phone/);
      expect(screen.queryByRole('button', { name: 'Unlink all other devices' })).toBeNull();
    });

    it('offers nothing to unlink when only one device is listed', async () => {
      fetchMock.mockResolvedValue(jsonResponse({ devices: [FIRST], totalCount: 1 }));
      render(<LinkedDevicesPanel />);
      await screen.findByText(/Work laptop/);
      expect(screen.queryByRole('button', { name: 'Unlink all other devices' })).toBeNull();
    });
  });

  it('tells a person that unlinking the device they are using signs them out here', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({ devices: [{ ...DESKTOP, isCurrent: true }], totalCount: 1 }),
    );

    render(<LinkedDevicesPanel />);
    await userEvent.click(
      await screen.findByRole('button', {
        name: `Unlink the ${PRODUCT_NAMES.desktop} app on Work laptop`,
      }),
    );

    expect(await screen.findByText(/You will be signed out here/)).toBeVisible();
  });

  it('keeps the device listed when the unlink fails and says why', async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ devices: [DESKTOP], totalCount: 1 }))
      .mockResolvedValueOnce(jsonResponse({ error: 'Device not found' }, false, 404));

    render(<LinkedDevicesPanel />);
    await userEvent.click(
      await screen.findByRole('button', {
        name: `Unlink the ${PRODUCT_NAMES.desktop} app on Work laptop`,
      }),
    );
    // Unlinking revokes credentials, so it asks before sending anything.
    await userEvent.click(await screen.findByRole('button', { name: 'Unlink device' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Device not found');
    expect(screen.getByText(/Work laptop/)).toBeVisible();
  });

  it('offers a retry rather than a blank panel when the list cannot be read', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ error: 'Upstream unavailable' }, false, 503));

    render(<LinkedDevicesPanel />);

    expect(await screen.findByRole('alert')).toHaveTextContent('Upstream unavailable');
    expect(screen.getByRole('button', { name: /Try again/ })).toBeVisible();
  });

  it('shows skeleton rows instead of loading text, then renders one row per device', async () => {
    let resolveFetch: (value: unknown) => void = () => {};
    fetchMock.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveFetch = resolve;
      }),
    );

    render(<LinkedDevicesPanel />);

    expect(screen.queryByText(/loading linked devices/i)).toBeNull();
    expect(document.querySelector('.animate-pulse')).not.toBeNull();

    resolveFetch(jsonResponse({ devices: [DESKTOP], totalCount: 1 }));

    await screen.findByText(/Work laptop/);
    expect(document.querySelector('[class*="rounded-lg border"]')).toBeNull();
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('carries the unlink explanation as the section description, not a trailing paragraph', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ devices: [DESKTOP], totalCount: 1 }));

    render(<LinkedDevicesPanel />);

    const heading = await screen.findByText('Linked devices');
    const description = screen.getByText(/The device signs out when it next connects\./);
    expect(heading.compareDocumentPosition(description)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it('shows what a registered device is, whether it is awake and what it can do', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({
        devices: [
          {
            ...DESKTOP,
            id: '22222222-2222-4333-8444-555555555555',
            kind: 'cli',
            name: 'Build box',
            platform: 'linux',
            version: '0.9.2',
            osVersion: '6.8',
            architecture: 'x64',
            workspaceId: '33333333-4444-4555-8666-777777777777',
            presence: 'sleeping',
            capabilities: {
              browser: false,
              computerUse: false,
              localModels: true,
              localMcp: true,
              remoteControl: false,
            },
          },
        ],
        totalCount: 1,
      }),
    );

    render(<LinkedDevicesPanel />);

    expect(await screen.findByText('Build box')).toBeVisible();
    expect(
      screen.getByText(`${PRODUCT_NAMES.cli}, 0.9.2, Linux 6.8 x64, Workspace sign-in`),
    ).toBeVisible();
    expect(screen.getByText(/^Sleeping, Signed in/)).toBeVisible();
    expect(screen.getByText('Can use Local models, Local MCP')).toBeVisible();
  });

  it('says nothing of a device that reports no capability', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({
        devices: [
          {
            ...DESKTOP,
            capabilities: {
              browser: false,
              computerUse: false,
              localModels: false,
              localMcp: false,
              remoteControl: false,
            },
          },
        ],
        totalCount: 1,
      }),
    );

    render(<LinkedDevicesPanel />);

    expect(await screen.findByText(/Work laptop/)).toBeVisible();
    expect(screen.queryByText(/capabilities/i)).toBeNull();
  });

  it('does not list Remote Control as something a device can use while it is coming soon', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({
        devices: [
          {
            ...DESKTOP,
            capabilities: {
              browser: false,
              computerUse: false,
              localModels: true,
              localMcp: false,
              remoteControl: true,
            },
          },
        ],
        totalCount: 1,
      }),
    );

    render(<LinkedDevicesPanel />);

    expect(await screen.findByText('Can use Local models')).toBeVisible();
    expect(screen.queryByText(/Remote Control/)).toBeNull();
  });

  it('renames a device with CSRF headers and keeps the new name', async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ devices: [DESKTOP], totalCount: 1 }))
      .mockResolvedValueOnce(jsonResponse({ id: DESKTOP.id, name: 'Studio Mac' }));

    render(<LinkedDevicesPanel />);
    await userEvent.click(
      await screen.findByRole('button', {
        name: `Rename the ${PRODUCT_NAMES.desktop} app on Work laptop`,
      }),
    );
    const input = screen.getByRole('textbox', { name: 'New name for Work laptop' });
    await userEvent.clear(input);
    await userEvent.type(input, 'Studio Mac');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => {
      const [url, init] = fetchMock.mock.calls[1] as [string, RequestInit];
      expect(url).toBe(`/api/settings/devices/${DESKTOP.id}`);
      expect(init.method).toBe('PATCH');
      expect(init.body).toBe(JSON.stringify({ name: 'Studio Mac' }));
      expect(init.headers).toMatchObject({ 'x-csrf-token': 'test-token' });
    });
    expect(await screen.findByText('Studio Mac')).toBeVisible();
  });

  it('keeps the old name and says why when the rename fails', async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ devices: [DESKTOP], totalCount: 1 }))
      .mockResolvedValueOnce(jsonResponse({ error: 'Device not found' }, false, 404));

    render(<LinkedDevicesPanel />);
    await userEvent.click(
      await screen.findByRole('button', {
        name: `Rename the ${PRODUCT_NAMES.desktop} app on Work laptop`,
      }),
    );
    await userEvent.type(screen.getByRole('textbox', { name: 'New name for Work laptop' }), ' 2');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Device not found');
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.getByText('Work laptop')).toBeVisible();
  });
});
