import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// These answers are read from GitHub, which `downloads.json` can point back to.
vi.mock('@/lib/releases/downloads.json', () => ({
  default: { baseUrl: 'https://github.com/agiworkforce/agiworkforce/releases/download' },
}));

const { fetchMock, getOptionalEnvMock, withRateLimitMock, neonQueryMock, neonExecuteMock } =
  vi.hoisted(() => ({
    fetchMock: vi.fn(),
    getOptionalEnvMock: vi.fn(),
    withRateLimitMock: vi.fn(),
    neonQueryMock: vi.fn(),
    neonExecuteMock: vi.fn(),
  }));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/rate-limit', () => ({
  withRateLimit: withRateLimitMock,
  getClientIpForRateLimit: vi.fn(() => 'unknown'),
}));
vi.mock('@shared/utils/env', () => ({ getOptionalEnv: getOptionalEnvMock }));
vi.mock('@/lib/logger', () => ({
  logger: { debug: vi.fn(), error: vi.fn(), info: vi.fn(), warn: vi.fn() },
}));
vi.mock('@/lib/server/neon-db', () => ({
  getNeonDb: () => ({
    query: (...args: unknown[]) => neonQueryMock(...args),
    execute: (...args: unknown[]) => neonExecuteMock(...args),
  }),
}));

vi.stubGlobal('fetch', fetchMock);

import { fetchLatestDesktopRelease } from '@/lib/releases/github-desktop-releases';

import { GET as getTauriUpdate } from '../[target]/[version]/route';
import { GET as getLatestRelease } from '../latest/[platform]/route';
import { GET as getLatestCloudRelease } from '../desktop-cloud/latest/route';
import { GET as downloadDesktop } from '../../download/route';

const RAW_APPIMAGE = 'AGI.Workforce_1.10.0_amd64.AppImage';
const RAW_APPIMAGE_URL = `https://github.com/agiworkforce/agiworkforce/releases/download/v-desktop-1.10.0/${RAW_APPIMAGE}`;
const RAW_SIGNATURE_URL = `${RAW_APPIMAGE_URL}.sig`;
const CLOUD_ARM64_DMG = 'AGI-Cloud-1.2.0-arm64.dmg';
const CLOUD_X64_DMG = 'AGI-Cloud-1.2.0-x64.dmg';
const CLOUD_RELEASE_BASE_URL =
  'https://github.com/agiworkforce/agiworkforce/releases/download/v-cloud-desktop-1.2.0';
const CLOUD_ARM64_DMG_URL = `${CLOUD_RELEASE_BASE_URL}/${CLOUD_ARM64_DMG}`;
const CLOUD_X64_DMG_URL = `${CLOUD_RELEASE_BASE_URL}/${CLOUD_X64_DMG}`;

function cloudDesktopRelease() {
  return githubRelease(20, 'v-cloud-desktop-1.2.0', {
    assets: [
      githubAsset(201, CLOUD_ARM64_DMG, CLOUD_ARM64_DMG_URL),
      githubAsset(202, CLOUD_X64_DMG, CLOUD_X64_DMG_URL),
    ],
  });
}

function githubAsset(id: number, name: string, browserDownloadUrl: string) {
  return {
    id,
    name,
    browser_download_url: browserDownloadUrl,
    content_type: 'application/octet-stream',
    size: 1024,
    state: 'uploaded',
  };
}

function githubRelease(
  id: number,
  tagName: string,
  options: {
    draft?: boolean;
    prerelease?: boolean;
    assets?: ReturnType<typeof githubAsset>[];
  } = {},
) {
  return {
    id,
    tag_name: tagName,
    name: tagName,
    body: `Notes for ${tagName}`,
    published_at: '2026-07-15T00:00:00Z',
    draft: options.draft ?? false,
    prerelease: options.prerelease ?? false,
    assets: options.assets ?? [],
  };
}

function githubReleaseList() {
  return [
    githubRelease(1, 'v-cli-99.0.0'),
    githubRelease(2, 'v-desktop-1.9.9'),
    githubRelease(3, 'v-desktop-2.0.0', { draft: true }),
    githubRelease(4, 'v-desktop-3.0.0', { prerelease: true }),
    githubRelease(5, 'v-desktop-1.10.0', {
      assets: [
        githubAsset(51, `${RAW_APPIMAGE}.tar.gz`, `${RAW_APPIMAGE_URL}.tar.gz`),
        githubAsset(52, RAW_APPIMAGE, RAW_APPIMAGE_URL),
        githubAsset(53, `${RAW_APPIMAGE}.sig`, RAW_SIGNATURE_URL),
      ],
    }),
  ];
}

function updaterRelease(id: number, version: string, prerelease: boolean) {
  const tag = `v-desktop-${version}`;
  const name = `AGI.Workforce_${version}_amd64.AppImage`;
  const url = `https://github.com/agiworkforce/agiworkforce/releases/download/${tag}/${name}`;
  return {
    release: githubRelease(id, tag, {
      prerelease,
      assets: [
        githubAsset(id * 10 + 1, name, url),
        githubAsset(id * 10 + 2, `${name}.sig`, `${url}.sig`),
      ],
    }),
    url,
  };
}

function makeRequest(url: string): never {
  return new Request(url, { method: 'GET' }) as never;
}

const UNTRUSTED_ASSET_URL = 'https://evil.example.com/agi.AppImage';

function useDatabaseReleaseRow(row: Record<string, unknown>) {
  getOptionalEnvMock.mockImplementation((name: string) =>
    name === 'DATABASE_URL' ? 'postgres://releases.test/db' : undefined,
  );
  neonQueryMock.mockResolvedValue([row]);
}

beforeEach(() => {
  withRateLimitMock.mockResolvedValue(null);
  neonQueryMock.mockResolvedValue([]);
  neonExecuteMock.mockResolvedValue(undefined);
  getOptionalEnvMock.mockImplementation((name: string) => {
    if (name === 'DESKTOP_GITHUB_OWNER') return 'agiworkforce';
    if (name === 'DESKTOP_GITHUB_REPO') return 'agiworkforce';
    return undefined;
  });
  fetchMock.mockImplementation(async (input: string | URL | Request) => {
    const url = String(input);
    if (url.startsWith('https://github.com/') && url.endsWith('.sig')) {
      return new Response('tauri-signature\n', { status: 200 });
    }
    if (url === RAW_APPIMAGE_URL) {
      return new Response('appimage-bytes', {
        status: 200,
        headers: {
          'content-length': '14',
          'content-type': 'application/octet-stream',
        },
      });
    }
    return Response.json(githubReleaseList());
  });
});

afterEach(() => {
  vi.clearAllMocks();
});

describe('desktop release routes', () => {
  it('returns the newest stable signed desktop AppImage from the Tauri updater route', async () => {
    const response = await getTauriUpdate(
      makeRequest('https://agi.example/api/releases/linux-x86_64/1.9.0'),
      { params: Promise.resolve({ target: 'linux-x86_64', version: '1.9.0' }) },
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      version: '1.10.0',
      notes: 'Notes for v-desktop-1.10.0',
      pub_date: '2026-07-15T00:00:00Z',
      platforms: {
        'linux-x86_64': {
          url: RAW_APPIMAGE_URL,
          signature: 'tauri-signature',
        },
      },
    });
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringMatching(/\/releases\?per_page=/),
      expect.any(Object),
    );
    expect(fetchMock).not.toHaveBeenCalledWith(
      expect.stringMatching(/\/releases\/latest$/),
      expect.any(Object),
    );
  });

  it('returns a Tauri manifest backed by the raw signed AppImage from the latest route', async () => {
    const response = await getLatestRelease(
      makeRequest('https://agi.example/api/releases/latest/linux-x86_64'),
      { params: Promise.resolve({ platform: 'linux-x86_64' }) },
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      version: '1.10.0',
      platforms: {
        'linux-x86_64': {
          url: RAW_APPIMAGE_URL,
          signature: 'tauri-signature',
        },
      },
    });
  });

  it('returns no update when GitHub returns a malformed release payload', async () => {
    fetchMock.mockResolvedValueOnce(Response.json({ tag_name: 'v-desktop-9.9.9' }));

    const response = await getTauriUpdate(
      makeRequest('https://agi.example/api/releases/linux-x86_64/1.9.0'),
      { params: Promise.resolve({ target: 'linux-x86_64', version: '1.9.0' }) },
    );

    expect(response.status).toBe(204);
  });

  it('returns no update when the selected desktop asset has no matching signature', async () => {
    fetchMock.mockResolvedValueOnce(
      Response.json([
        githubRelease(6, 'v-desktop-1.10.0', {
          assets: [githubAsset(61, RAW_APPIMAGE, RAW_APPIMAGE_URL)],
        }),
      ]),
    );

    const response = await getTauriUpdate(
      makeRequest('https://agi.example/api/releases/linux-x86_64/1.9.0'),
      { params: Promise.resolve({ target: 'linux-x86_64', version: '1.9.0' }) },
    );

    expect(response.status).toBe(204);
  });

  it('never fetches a release signature from an untrusted host', async () => {
    const untrustedSignatureUrl = `https://metadata.internal.example/${RAW_APPIMAGE}.sig`;
    fetchMock.mockResolvedValueOnce(
      Response.json([
        githubRelease(6, 'v-desktop-1.10.0', {
          assets: [
            githubAsset(61, RAW_APPIMAGE, RAW_APPIMAGE_URL),
            githubAsset(62, `${RAW_APPIMAGE}.sig`, untrustedSignatureUrl),
          ],
        }),
      ]),
    );

    const response = await getTauriUpdate(
      makeRequest('https://agi.example/api/releases/linux-x86_64/1.9.0'),
      { params: Promise.resolve({ target: 'linux-x86_64', version: '1.9.0' }) },
    );

    expect(response.status).toBe(204);
    expect(fetchMock).not.toHaveBeenCalledWith(untrustedSignatureUrl, expect.any(Object));
  });

  it('streams the Apple silicon installer by default from the newest desktop release', async () => {
    fetchMock.mockImplementation(async (input: string | URL | Request) => {
      const url = String(input);
      if (url === CLOUD_ARM64_DMG_URL) {
        return new Response('arm64-dmg-bytes', {
          status: 200,
          headers: { 'content-length': '15', 'content-type': 'application/x-apple-diskimage' },
        });
      }
      return Response.json([cloudDesktopRelease()]);
    });

    const response = await downloadDesktop(
      makeRequest('https://agi.example/api/download?platform=mac'),
    );

    expect(response.status).toBe(200);
    expect(response.headers.get('content-disposition')).toContain(`filename="${CLOUD_ARM64_DMG}"`);
    expect(await response.text()).toBe('arm64-dmg-bytes');
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringMatching(/\/releases\?per_page=/),
      expect.any(Object),
    );
  });

  it('reads the desktop installer from the shared release repository when no override is set', async () => {
    getOptionalEnvMock.mockReturnValue(undefined);
    fetchMock.mockImplementation(async (input: string | URL | Request) => {
      const url = String(input);
      if (url === CLOUD_ARM64_DMG_URL) return new Response('arm64-dmg-bytes', { status: 200 });
      return Response.json([cloudDesktopRelease()]);
    });

    const response = await downloadDesktop(
      makeRequest('https://agi.example/api/download?platform=mac'),
    );

    expect(response.status).toBe(200);
    const releaseListCall = fetchMock.mock.calls.find(([input]) =>
      /\/releases\?per_page=/.test(String(input)),
    );
    expect(String(releaseListCall?.[0])).toContain('/repos/agiworkforce/agiworkforce/releases');
    expect(String(releaseListCall?.[0])).not.toContain('agiworkforce-desktop-app');
  });

  it('answers unavailable for Linux and Windows, which have no published installer', async () => {
    for (const platform of ['linux', 'windows']) {
      const response = await downloadDesktop(
        makeRequest(`https://agi.example/api/download?platform=${platform}`),
      );
      expect(response.status).toBe(503);
      expect(await response.json()).toEqual({ error: 'Installer unavailable', platform });
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('reports the exact macOS architectures that are published', async () => {
    fetchMock.mockResolvedValue(Response.json([cloudDesktopRelease()]));

    const response = await getLatestCloudRelease(
      makeRequest('https://agi.example/api/releases/desktop-cloud/latest'),
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      version: '1.2.0',
      platforms: { mac: true },
      architectures: { arm64: true, x64: true },
    });
  });

  it('streams the requested architecture without cross-architecture fallback', async () => {
    fetchMock.mockImplementation(async (input: string | URL | Request) => {
      const url = String(input);
      if (url === CLOUD_X64_DMG_URL) {
        return new Response('x64-dmg-bytes', {
          status: 200,
          headers: { 'content-length': '13', 'content-type': 'application/x-apple-diskimage' },
        });
      }
      return Response.json([cloudDesktopRelease()]);
    });

    const response = await downloadDesktop(
      makeRequest('https://agi.example/api/download?platform=mac&app=cloud&arch=x64'),
    );

    expect(response.status).toBe(200);
    expect(await response.text()).toBe('x64-dmg-bytes');
    expect(fetchMock).toHaveBeenCalledWith(CLOUD_X64_DMG_URL, expect.any(Object));
    expect(fetchMock).not.toHaveBeenCalledWith(CLOUD_ARM64_DMG_URL, expect.any(Object));
  });

  it('rejects an unknown architecture before fetching a release', async () => {
    const response = await downloadDesktop(
      makeRequest('https://agi.example/api/download?platform=mac&app=cloud&arch=universal'),
    );

    expect(response.status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('serves the requested version with a cacheable response only when it is the release on offer', async () => {
    fetchMock.mockImplementation(async (input: string | URL | Request) => {
      if (String(input) === CLOUD_ARM64_DMG_URL) return new Response('arm64-dmg-bytes');
      return Response.json([cloudDesktopRelease()]);
    });

    const response = await downloadDesktop(
      makeRequest('https://agi.example/api/download?platform=mac&arch=arm64&version=1.2.0'),
    );

    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('public, max-age=3600');
    expect(await response.text()).toBe('arm64-dmg-bytes');
  });

  it('sends a request for a superseded version back to the download page without any installer bytes', async () => {
    fetchMock.mockImplementation(async () => Response.json([cloudDesktopRelease()]));

    const response = await downloadDesktop(
      makeRequest('https://agi.example/api/download?platform=mac&arch=arm64&version=1.1.0'),
    );

    expect(response.status).toBe(303);
    expect(new URL(response.headers.get('location') ?? '').pathname).toBe('/download');
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(fetchMock).not.toHaveBeenCalledWith(CLOUD_ARM64_DMG_URL, expect.any(Object));
  });

  it('never lets a shared cache hold the installer of an unversioned latest request', async () => {
    fetchMock.mockImplementation(async (input: string | URL | Request) => {
      if (String(input) === CLOUD_ARM64_DMG_URL) return new Response('arm64-dmg-bytes');
      return Response.json([cloudDesktopRelease()]);
    });

    const response = await downloadDesktop(
      makeRequest('https://agi.example/api/download?platform=mac&arch=arm64'),
    );

    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
  });

  describe('installer response deadline', () => {
    let installerSignal: AbortSignal | undefined;

    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      vi.spyOn(AbortSignal, 'timeout').mockImplementation((ms: number) => {
        const controller = new AbortController();
        setTimeout(
          () => controller.abort(new DOMException('The operation timed out.', 'TimeoutError')),
          ms,
        );
        return controller.signal;
      });
      installerSignal = undefined;
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    function installerFrom(
      body: (signal: AbortSignal | undefined) => ReadableStream<Uint8Array>,
    ): void {
      fetchMock.mockImplementation(async (input: string | URL | Request, init?: RequestInit) => {
        if (String(input) !== CLOUD_ARM64_DMG_URL) return Response.json([cloudDesktopRelease()]);
        installerSignal = init?.signal ?? undefined;
        return new Response(body(installerSignal), { status: 200 });
      });
    }

    function chunkEvery(intervalMs: number, chunks: string[]) {
      return (signal: AbortSignal | undefined) => {
        const encoder = new TextEncoder();
        return new ReadableStream<Uint8Array>({
          start(controller) {
            signal?.addEventListener('abort', () => controller.error(signal.reason));
            const send = (index: number) => {
              if (signal?.aborted) return;
              if (index === chunks.length) {
                controller.close();
                return;
              }
              controller.enqueue(encoder.encode(chunks[index]));
              setTimeout(() => send(index + 1), intervalMs);
            };
            send(0);
          },
        });
      };
    }

    function endless(signal: AbortSignal | undefined): ReadableStream<Uint8Array> {
      return new ReadableStream<Uint8Array>({
        start(controller) {
          signal?.addEventListener('abort', () => controller.error(signal.reason));
        },
        pull(controller) {
          controller.enqueue(new TextEncoder().encode('chunk-'));
        },
      });
    }

    async function startDownload(): Promise<Response> {
      const response = await downloadDesktop(
        makeRequest('https://agi.example/api/download?platform=mac&arch=arm64'),
      );
      expect(response.status).toBe(200);
      return response;
    }

    it('keeps streaming an installer whose transfer outlasts the response deadline while bytes keep moving', async () => {
      const chunks = Array.from({ length: 30 }, (_, index) => `part-${index}-`);
      installerFrom(chunkEvery(20_000, chunks));

      const response = await startDownload();
      const text = response.text();
      await vi.advanceTimersByTimeAsync(10 * 60_000);

      expect(await text).toBe(chunks.join(''));
      expect(installerSignal?.aborted).toBe(false);
    });

    it('stops the installer transfer when the client stops reading', async () => {
      installerFrom(endless);

      const reader = (await startDownload()).body!.getReader();
      await reader.read();
      await vi.advanceTimersByTimeAsync(30_000);

      expect(installerSignal?.aborted).toBe(true);
      await expect(reader.read()).rejects.toThrow();
    });

    it('stops the installer transfer when the client goes away', async () => {
      installerFrom(endless);

      const reader = (await startDownload()).body!.getReader();
      await reader.read();
      await reader.cancel();

      expect(installerSignal?.aborted).toBe(true);
    });

    it('ends a download whose installer host stops sending', async () => {
      installerFrom(chunkEvery(10 * 60_000, ['first-', 'never-']));

      const response = await startDownload();
      const ended = expect(response.text()).rejects.toThrow('stopped making progress');
      await vi.advanceTimersByTimeAsync(30_000);

      await ended;
      expect(installerSignal?.aborted).toBe(true);
    });

    it('still gives up on an installer host that never answers', async () => {
      fetchMock.mockImplementation(async (input: string | URL | Request, init?: RequestInit) => {
        if (String(input) !== CLOUD_ARM64_DMG_URL) return Response.json([cloudDesktopRelease()]);
        return new Promise<Response>((_, reject) => {
          init?.signal?.addEventListener('abort', () => reject(init.signal?.reason));
        });
      });

      const pending = downloadDesktop(
        makeRequest('https://agi.example/api/download?platform=mac&arch=arm64'),
      );
      await vi.advanceTimersByTimeAsync(30_000);
      const response = await pending;

      expect(response.status).toBeGreaterThanOrEqual(500);
    });
  });

  it('rejects an oversized version before fetching a release', async () => {
    const response = await downloadDesktop(
      makeRequest(`https://agi.example/api/download?platform=mac&version=${'9'.repeat(65)}`),
    );

    expect(response.status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('preserves the download route allowlist for selected release assets', async () => {
    const untrustedUrl = `https://downloads.evil.example/${CLOUD_ARM64_DMG}`;
    fetchMock.mockResolvedValueOnce(
      Response.json([
        githubRelease(7, 'v-cloud-desktop-1.2.0', {
          assets: [githubAsset(71, CLOUD_ARM64_DMG, untrustedUrl)],
        }),
      ]),
    );

    const response = await downloadDesktop(
      makeRequest('https://agi.example/api/download?platform=mac'),
    );

    expect(response.status).toBe(503);
    expect(fetchMock).not.toHaveBeenCalledWith(untrustedUrl, expect.any(Object));
  });

  it('refuses an update manifest whose release row points at an untrusted asset host', async () => {
    useDatabaseReleaseRow({
      id: 'release-1',
      version: '1.10.0',
      platform: 'linux-x86_64',
      download_url: UNTRUSTED_ASSET_URL,
      signature: 'tauri-signature',
      notes: null,
      pub_date: '2026-07-15T00:00:00Z',
      file_size_bytes: 1024,
      is_critical: false,
    });

    const response = await getLatestRelease(
      makeRequest('https://agi.example/api/releases/latest/linux-x86_64'),
      { params: Promise.resolve({ platform: 'linux-x86_64' }) },
    );

    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({ error: { code: 'NOT_FOUND' } });
    expect(neonExecuteMock).not.toHaveBeenCalled();
  });

  it('finds the stable desktop release when other product releases fill an earlier page', async () => {
    fetchMock.mockImplementation(async (input: string | URL | Request) => {
      const url = String(input);
      if (url === RAW_SIGNATURE_URL) {
        return new Response('tauri-signature', { status: 200 });
      }
      if (url.includes('page=2')) {
        return Response.json([
          githubRelease(8, 'v-desktop-1.10.0', {
            assets: [
              githubAsset(81, RAW_APPIMAGE, RAW_APPIMAGE_URL),
              githubAsset(82, `${RAW_APPIMAGE}.sig`, RAW_SIGNATURE_URL),
            ],
          }),
        ]);
      }
      return Response.json([githubRelease(9, 'v-cli-99.0.0')], {
        headers: {
          link: '<https://api.github.com/repos/agiworkforce/agiworkforce/releases?per_page=100&page=2>; rel="next"',
        },
      });
    });

    const response = await getTauriUpdate(
      makeRequest('https://agi.example/api/releases/linux-x86_64/1.9.0'),
      { params: Promise.resolve({ target: 'linux-x86_64', version: '1.9.0' }) },
    );

    expect(response.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining('page=2'), expect.any(Object));
  });

  it('keeps beta and nightly Tauri clients on their inferred release channels', async () => {
    const beta = updaterRelease(10, '1.11.0-beta.2', true);
    const olderBeta = updaterRelease(11, '1.11.0-beta.1', true);
    const nightly = updaterRelease(12, '1.12.0-nightly.4', true);
    const newerStable = updaterRelease(13, '9.0.0', false);
    fetchMock.mockImplementation(async (input: string | URL | Request) => {
      const url = String(input);
      if (url.startsWith('https://github.com/') && url.endsWith('.sig')) {
        return new Response('channel-signature\n', { status: 200 });
      }
      return Response.json([newerStable.release, nightly.release, olderBeta.release, beta.release]);
    });

    const betaResponse = await getTauriUpdate(
      makeRequest('https://agi.example/api/releases/linux-x86_64/1.11.0-beta.1'),
      {
        params: Promise.resolve({
          target: 'linux-x86_64',
          version: '1.11.0-beta.1',
        }),
      },
    );
    expect(betaResponse.status).toBe(200);
    expect(await betaResponse.json()).toMatchObject({
      version: '1.11.0-beta.2',
      platforms: { 'linux-x86_64': { url: beta.url } },
    });

    const nightlyResponse = await getTauriUpdate(
      makeRequest('https://agi.example/api/releases/linux-x86_64/1.12.0-nightly.3'),
      {
        params: Promise.resolve({
          target: 'linux-x86_64',
          version: '1.12.0-nightly.3',
        }),
      },
    );
    expect(nightlyResponse.status).toBe(200);
    expect(await nightlyResponse.json()).toMatchObject({
      version: '1.12.0-nightly.4',
      platforms: { 'linux-x86_64': { url: nightly.url } },
    });
  });

  it('serves beta and nightly GitHub fallbacks only when explicitly requested', async () => {
    const beta = updaterRelease(14, '2.0.0-beta.3', true);
    const nightly = updaterRelease(15, '2.1.0-nightly.5', true);
    const stable = updaterRelease(16, '8.0.0', false);
    fetchMock.mockImplementation(async (input: string | URL | Request) => {
      const url = String(input);
      if (url.startsWith('https://github.com/') && url.endsWith('.sig')) {
        return new Response('channel-signature\n', { status: 200 });
      }
      return Response.json([stable.release, nightly.release, beta.release]);
    });

    const betaManifest = await getLatestRelease(
      makeRequest('https://agi.example/api/releases/latest/linux-x86_64?channel=beta'),
      { params: Promise.resolve({ platform: 'linux-x86_64' }) },
    );
    expect(betaManifest.status).toBe(200);
    expect(await betaManifest.json()).toMatchObject({
      version: '2.0.0-beta.3',
      platforms: { 'linux-x86_64': { url: beta.url } },
    });

    const nightlyManifest = await getLatestRelease(
      makeRequest('https://agi.example/api/releases/latest/linux-x86_64?channel=nightly'),
      { params: Promise.resolve({ platform: 'linux-x86_64' }) },
    );
    expect(nightlyManifest.status).toBe(200);
    expect(await nightlyManifest.json()).toMatchObject({
      version: '2.1.0-nightly.5',
      platforms: { 'linux-x86_64': { url: nightly.url } },
    });
  });

  it('serves desktop updates from the default repository when the release env vars are unset', async () => {
    getOptionalEnvMock.mockReturnValue(undefined);

    const updaterResponse = await getTauriUpdate(
      makeRequest('https://agi.example/api/releases/linux-x86_64/1.9.0'),
      { params: Promise.resolve({ target: 'linux-x86_64', version: '1.9.0' }) },
    );
    expect(updaterResponse.status).toBe(200);
    expect(await updaterResponse.json()).toMatchObject({
      version: '1.10.0',
      platforms: { 'linux-x86_64': { url: RAW_APPIMAGE_URL, signature: 'tauri-signature' } },
    });

    const latestResponse = await getLatestRelease(
      makeRequest('https://agi.example/api/releases/latest/linux-x86_64'),
      { params: Promise.resolve({ platform: 'linux-x86_64' }) },
    );
    expect(latestResponse.status).toBe(200);

    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('https://api.github.com/repos/agiworkforce/agiworkforce/releases'),
      expect.any(Object),
    );
  });

  it('rejects unknown release channels instead of falling back to stable', async () => {
    const response = await getLatestRelease(
      makeRequest('https://agi.example/api/releases/latest/linux-x86_64?channel=preview'),
      { params: Promise.resolve({ platform: 'linux-x86_64' }) },
    );

    expect(response.status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([404, 429, 500])(
    'reports upstream HTTP %s as unavailable, not an absent cloud release',
    async (status) => {
      fetchMock.mockImplementation(async () => new Response(null, { status }));
      const response = await getLatestCloudRelease(
        makeRequest('https://agi.example/api/releases/desktop-cloud/latest'),
      );
      expect(response.status).toBe(503);
      expect(response.headers.get('cache-control')).toBe('no-store');
      expect(await response.json()).toMatchObject({
        error: { code: 'RELEASE_LOOKUP_UNAVAILABLE' },
      });
      await expect(fetchLatestDesktopRelease('stable')).resolves.toBeNull();
    },
  );

  it.each(['transport', 'json', 'schema'])(
    'distinguishes %s lookup failure from a real absence',
    async (kind) => {
      fetchMock.mockImplementation(async () => {
        if (kind === 'transport') throw new Error('offline');
        if (kind === 'json') return new Response('not JSON');
        return Response.json([{ id: 'not a release' }]);
      });
      const response = await getLatestCloudRelease(
        makeRequest('https://agi.example/api/releases/desktop-cloud/latest'),
      );
      expect(response.status).toBe(503);
      expect(response.headers.get('cache-control')).toBe('no-store');
      await expect(fetchLatestDesktopRelease('stable')).resolves.toBeNull();
    },
  );

  it('refuses a malformed second page rather than returning an earlier candidate', async () => {
    fetchMock
      .mockImplementationOnce(async () =>
        Response.json([cloudDesktopRelease()], {
          headers: { link: '<https://api.github.com/page2>; rel="next"' },
        }),
      )
      .mockImplementationOnce(async () => Response.json({ unexpected: true }));
    const response = await getLatestCloudRelease(
      makeRequest('https://agi.example/api/releases/desktop-cloud/latest'),
    );
    expect(response.status).toBe(503);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('refuses incomplete pagination even when an early page has a candidate', async () => {
    fetchMock.mockImplementation(async () =>
      Response.json([cloudDesktopRelease()], {
        headers: { link: '<https://api.github.com/next>; rel="next"' },
      }),
    );
    const response = await getLatestCloudRelease(
      makeRequest('https://agi.example/api/releases/desktop-cloud/latest'),
    );
    expect(response.status).toBe(503);
    expect(fetchMock).toHaveBeenCalledTimes(10);
    expect(response.headers.get('cache-control')).toBe('no-store');
  });

  it.each([
    ['empty', []],
    ['no matching tag', [githubRelease(1, 'v-cli-1.2.0')]],
    ['no installer', [githubRelease(1, 'v-cloud-desktop-1.2.0')]],
  ])('preserves a truthful 404 for %s release metadata', async (_label, payload) => {
    fetchMock.mockImplementation(async () => Response.json(payload));
    const response = await getLatestCloudRelease(
      makeRequest('https://agi.example/api/releases/desktop-cloud/latest'),
    );
    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({ error: { code: 'NOT_FOUND' } });
  });

  it('answers a page probe with 200 and an explicit no-release state instead of a 404', async () => {
    fetchMock.mockImplementation(async () => Response.json([]));
    const response = await getLatestCloudRelease(
      new Request('https://agi.example/api/releases/desktop-cloud/latest', {
        headers: { 'x-release-probe': '1' },
      }) as never,
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ released: false });
    expect(response.headers.get('cache-control')).toBe('no-store');
  });

  it('keeps rate limiting before strict release lookup', async () => {
    withRateLimitMock.mockResolvedValue(new Response(null, { status: 429 }));
    const response = await getLatestCloudRelease(
      makeRequest('https://agi.example/api/releases/desktop-cloud/latest'),
    );
    expect(response.status).toBe(429);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
