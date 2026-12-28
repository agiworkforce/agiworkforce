import { PRODUCT_NAMES } from '@agiworkforce/types';
import { describe, expect, it, vi } from 'vitest';
import {
  DESKTOP_CLOUD_RELEASE_AVAILABILITY_URL,
  checkDesktopCloudUpdate,
  compareDesktopCloudVersions,
  desktopCloudInstallerDownloadUrl,
  desktopUpdatePrompt,
} from '../desktopCloudUpdate';
import { CLOUD_APP_ORIGIN } from '../config';

function releaseResponse(version: string, status = 200): Response {
  return Response.json(
    {
      version,
      publishedAt: '2026-08-13T00:00:00.000Z',
      platforms: { mac: true },
      architectures: { arm64: true, x64: true },
    },
    { status },
  );
}

describe('desktop cloud update contract', () => {
  it('reports actual downloading even when no newer metadata is published', () => {
    const prompt = desktopUpdatePrompt({
      available: false,
      currentVersion: '1.2.0',
      version: '1.2.0',
      downloadUrl: '',
      downloading: true,
    });
    expect(prompt.message).toBe(`An update for ${PRODUCT_NAMES.desktop} is downloading.`);
    expect(prompt.downloadButton).toBeNull();
  });
  it('says why an update waits on a low-data network, and still offers the installer', () => {
    const prompt = desktopUpdatePrompt({
      available: true,
      currentVersion: '1.2.0',
      version: '1.3.0',
      downloadUrl: '',
      waitingForNetwork: true,
      downloadFailed: true,
    });
    expect(prompt.message).toBe(`${PRODUCT_NAMES.desktop} 1.3.0 is available.`);
    expect(prompt.detail).toContain('Low Data Mode');
    expect(prompt.detail).toContain('Pause updates on low-data networks');
    expect(prompt.downloadButton).toBe(0);
  });
  it('does not infer a download from automatic update capability', () => {
    const prompt = desktopUpdatePrompt({
      available: true,
      currentVersion: '1.2.0',
      version: '1.3.0',
      downloadUrl: '',
      installsAutomatically: true,
    });
    expect(prompt.message).not.toContain('downloading');
    expect(prompt.downloadButton).toBe(0);
  });

  it('keeps an unknown staged package restartable without newer metadata', () => {
    const prompt = desktopUpdatePrompt({
      available: false,
      currentVersion: '1.2.0',
      version: '',
      downloadUrl: '',
      stagedVersion: null,
      readyToInstall: true,
    });
    expect(prompt.message).toBe(`${PRODUCT_NAMES.desktop} update is ready to install.`);
    expect(prompt.restartButton).toBe(0);
  });
  it('uses the published availability and signed-installer routes', async () => {
    const fetchMock = vi.fn(async () => releaseResponse('1.3.0'));

    await expect(
      checkDesktopCloudUpdate('1.2.0', 'x64', fetchMock as typeof fetch),
    ).resolves.toEqual({
      available: true,
      currentVersion: '1.2.0',
      version: '1.3.0',
      latestVersion: '1.3.0',
      publishedAt: '2026-08-13T00:00:00.000Z',
      downloadUrl: desktopCloudInstallerDownloadUrl('x64'),
    });
    expect(fetchMock).toHaveBeenCalledWith(
      DESKTOP_CLOUD_RELEASE_AVAILABILITY_URL,
      expect.objectContaining({ method: 'GET', cache: 'no-store' }),
    );
  });

  it('does not advertise an equal or older published version', async () => {
    const same = vi.fn(async () => releaseResponse('1.2.0'));
    const older = vi.fn(async () => releaseResponse('1.1.9'));

    await expect(
      checkDesktopCloudUpdate('1.2.0', 'arm64', same as typeof fetch),
    ).resolves.toMatchObject({
      available: false,
    });
    await expect(
      checkDesktopCloudUpdate('1.2.0', 'arm64', older as typeof fetch),
    ).resolves.toMatchObject({
      available: false,
    });
  });

  it('handles SemVer prerelease precedence and rejects malformed versions', () => {
    expect(compareDesktopCloudVersions('2.0.0', '2.0.0-beta.9')).toBeGreaterThan(0);
    expect(compareDesktopCloudVersions('2.0.0-beta.10', '2.0.0-beta.2')).toBeGreaterThan(0);
    expect(() => compareDesktopCloudVersions('latest', '1.0.0')).toThrow(
      /invalid release version/i,
    );
  });

  /**
   * Observed 2026-09-08: launching the built app logged an unhandled
   * 'agi:check-update' error every time, because the endpoint 404s until a
   * release is tagged on GitHub with a signed .dmg, and the client threw on
   * any non-OK status.
   *
   * The distinction this keeps: a 404 is a real answer, "nothing is
   * published". A 503 is the check itself failing, and must still throw
   * rather than quietly reporting the user is up to date.
   */
  it('reports no update, without throwing, before any release is published', async () => {
    const notPublished = vi.fn(
      async () =>
        new Response(JSON.stringify({ error: { code: 'NOT_FOUND' } }), {
          status: 404,
          headers: { 'content-type': 'application/json' },
        }),
    );

    const result = await checkDesktopCloudUpdate('1.2.0', 'arm64', notPublished as typeof fetch);

    expect(result.available).toBe(false);
    expect(result.currentVersion).toBe('1.2.0');
    expect(result.latestVersion).toBeUndefined();
    expect(desktopUpdatePrompt(result)).toMatchObject({
      title: 'No update available',
      message: 'No installer is published for this update channel.',
      detail: 'Installed: 1.2.0',
      downloadButton: null,
    });
  });

  it('distinguishes a build newer than the published release from the published version', async () => {
    const fetchMock = vi.fn(async () => releaseResponse('1.2.0'));
    const result = await checkDesktopCloudUpdate('1.3.0', 'arm64', fetchMock as typeof fetch);
    expect(desktopUpdatePrompt(result)).toMatchObject({
      title: 'No update available',
      message: 'No newer version is available.',
      detail: 'Installed: 1.3.0\nLatest published: 1.2.0',
      downloadButton: null,
    });
  });

  it('sends the complete desktop handshake to the update feed', async () => {
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => releaseResponse('1.3.0'));

    await checkDesktopCloudUpdate('1.2.0', 'arm64', fetchMock as unknown as typeof fetch);

    const init = fetchMock.mock.calls[0]?.[1];
    const headers = new Headers(init?.headers);
    expect(headers.get('x-agi-surface')).toBe('desktop');
    expect(headers.get('x-agi-client-version')).toBe('1.2.0');
    expect(headers.get('x-agi-api-version')).toBeTruthy();
  });

  it('reports a held update as unavailable rather than as the app being up to date', async () => {
    const held = vi.fn(async () =>
      Response.json({ error: { code: 'UPDATES_HELD' } }, { status: 503 }),
    );

    await expect(checkDesktopCloudUpdate('1.2.0', 'arm64', held as typeof fetch)).rejects.toThrow(
      /unavailable \(503\)/i,
    );
  });

  it('treats an unavailable or malformed release response as an error, not up to date', async () => {
    const unavailable = vi.fn(async () => new Response(null, { status: 503 }));
    const missingEndpoint = vi.fn(async () => new Response('Not found', { status: 404 }));
    const malformed = vi.fn(async () => Response.json({ version: '1.3.0' }));

    await expect(
      checkDesktopCloudUpdate('1.2.0', 'arm64', unavailable as typeof fetch),
    ).rejects.toThrow(/unavailable \(503\)/i);
    await expect(
      checkDesktopCloudUpdate('1.2.0', 'arm64', missingEndpoint as typeof fetch),
    ).rejects.toThrow(/unavailable \(404\)/i);
    await expect(
      checkDesktopCloudUpdate('1.2.0', 'arm64', malformed as typeof fetch),
    ).rejects.toThrow(/incomplete release metadata/i);
  });

  /**
   * The update feed is the one thing in this app that talks to a server before
   * the user has asked for anything. A feed that is down, slow or unreachable
   * is a failed update check and nothing else: it says so in words a user can
   * act on, it does not claim the app is current, and it leaves no promise of
   * a download behind for the rest of the app to act on.
   */
  it('reports the outage rather than the app being up to date when the feed is unreachable', async () => {
    const outages: [string, () => Promise<Response>, RegExp][] = [
      [
        'the network never answered',
        () => Promise.reject(new TypeError('fetch failed')),
        /could not reach the update service/,
      ],
      [
        'the request timed out',
        () => Promise.reject(new DOMException('The operation timed out.', 'TimeoutError')),
        /could not reach the update service in time/,
      ],
      [
        'the server is down',
        async () => new Response(null, { status: 502 }),
        /unavailable \(502\)/,
      ],
      [
        'a proxy answered with a page',
        async () => new Response('<html>offline</html>', { status: 200 }),
        /invalid release response|incomplete release metadata/i,
      ],
    ];

    for (const [name, fetchImpl, expected] of outages) {
      await expect(
        checkDesktopCloudUpdate('1.2.0', 'arm64', fetchImpl as unknown as typeof fetch),
        name,
      ).rejects.toThrow(expected);
    }
  });

  it('never offers an installer for the wrong Mac architecture', async () => {
    const armOnly = vi.fn(async () =>
      Response.json({
        version: '1.3.0',
        platforms: { mac: true },
        architectures: { arm64: true, x64: false },
      }),
    );

    await expect(checkDesktopCloudUpdate('1.2.0', 'x64', armOnly as typeof fetch)).rejects.toThrow(
      new RegExp(`no signed ${PRODUCT_NAMES.desktop} x64 installer`, 'i'),
    );
  });
});

describe('desktop cloud update origin and in-place prompts', () => {
  it('reads both release routes from the configured cloud origin', () => {
    expect(DESKTOP_CLOUD_RELEASE_AVAILABILITY_URL).toBe(
      `${CLOUD_APP_ORIGIN}/api/releases/desktop-cloud/latest`,
    );
    expect(desktopCloudInstallerDownloadUrl('arm64')).toBe(
      `${CLOUD_APP_ORIGIN}/api/download?platform=mac&app=cloud&arch=arm64`,
    );
  });

  it('offers a restart, not a download, once the update is ready', () => {
    const prompt = desktopUpdatePrompt({
      available: true,
      currentVersion: '1.2.0',
      version: '1.3.0',
      downloadUrl: desktopCloudInstallerDownloadUrl('arm64'),
      readyToInstall: true,
    });

    expect(prompt.title).toBe(`${PRODUCT_NAMES.desktop} update ready`);
    expect(prompt.buttons[prompt.restartButton ?? -1]).toBe('Relaunch to update');
    expect(prompt.downloadButton).toBeNull();
  });

  it('offers neither while the update is still downloading', () => {
    const prompt = desktopUpdatePrompt({
      available: true,
      currentVersion: '1.2.0',
      version: '1.3.0',
      downloadUrl: desktopCloudInstallerDownloadUrl('arm64'),
      downloading: true,
    });

    expect(prompt.message).toContain('downloading');
    expect(prompt.buttons).toEqual(['OK']);
    expect(prompt.restartButton).toBeNull();
    expect(prompt.downloadButton).toBeNull();
  });

  it('offers the installer instead of saying it is downloading once the download failed', () => {
    const prompt = desktopUpdatePrompt({
      available: true,
      currentVersion: '1.2.0',
      version: '1.3.0',
      downloadUrl: desktopCloudInstallerDownloadUrl('arm64'),
      installsAutomatically: true,
      downloadFailed: true,
    });

    expect(prompt.message).toContain('could not be downloaded');
    expect(prompt.message).not.toContain('is downloading');
    expect(prompt.buttons[prompt.downloadButton ?? -1]).toBe('Download Installer');
    expect(prompt.restartButton).toBeNull();
  });

  it('still offers a restart when an update is ready even if an earlier download failed', () => {
    const prompt = desktopUpdatePrompt({
      available: true,
      currentVersion: '1.2.0',
      version: '1.3.0',
      downloadUrl: desktopCloudInstallerDownloadUrl('arm64'),
      readyToInstall: true,
      downloadFailed: true,
    });

    expect(prompt.buttons[prompt.restartButton ?? -1]).toBe('Relaunch to update');
  });

  it('keeps the signed installer as the answer when the update cannot install in place', () => {
    const prompt = desktopUpdatePrompt({
      available: true,
      currentVersion: '1.2.0',
      version: '1.3.0',
      downloadUrl: desktopCloudInstallerDownloadUrl('arm64'),
    });

    expect(prompt.buttons[prompt.downloadButton ?? -1]).toBe('Download Installer');
    expect(prompt.restartButton).toBeNull();
  });
});
