import { createHash } from 'node:crypto';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const BASE = 'https://downloads.example.com';

vi.mock('../downloads.json', () => ({ default: { baseUrl: 'https://downloads.example.com' } }));

import { fetchCliReleaseAvailability } from '../github-cli-releases';
import {
  DESKTOP_CLOUD_TAG_PREFIX,
  fetchDesktopAssetSignature,
  fetchLatestDesktopRelease,
  isTrustedReleaseFileUrl,
} from '../github-desktop-releases';
import { isTrustedReleaseAssetUrl } from '../trusted-release-asset-url';

type Entry = { tag: string; prerelease: boolean; publishedAt: string; assets: unknown[] };

const file = (name: string) => ({ name, size: 10, sha256: 'a'.repeat(64) });
const entry = (tag: string, names: string[], prerelease = false): Entry => ({
  tag,
  prerelease,
  publishedAt: '2026-12-24T00:00:00.000Z',
  assets: names.map(file),
});

function index(tagPrefix: string, releases: Entry[], overrides: Record<string, unknown> = {}) {
  const sha256 = createHash('sha256').update(JSON.stringify(releases)).digest('hex');
  return JSON.stringify({ schemaVersion: 1, tagPrefix, releases, sha256, ...overrides });
}

const DESKTOP_FILES = [
  'AGI Desktop-1.2.0-arm64.dmg',
  'AGI Desktop-1.2.0-x64.dmg',
  'AGI Desktop-1.2.0-arm64.zip',
  'SHA256SUMS',
];
const CLI_FILES = [
  'agiworkforce-darwin-arm64.tar.gz',
  'SHA256SUMS',
  'SHA256SUMS.sig',
  'SHA256SUMS.sigstore.json',
];

describe('releases read from the download store', () => {
  const requests: Array<{ url: string; init?: RequestInit }> = [];
  let answers: Record<string, () => Response>;

  beforeEach(() => {
    requests.length = 0;
    answers = {
      [`${BASE}/index/v-cloud-desktop.json`]: () =>
        new Response(
          index('v-cloud-desktop-', [
            entry('v-cloud-desktop-1.1.0', DESKTOP_FILES),
            entry('v-cloud-desktop-1.2.0', DESKTOP_FILES),
            entry('v-cloud-desktop-1.3.0-beta.1', DESKTOP_FILES, true),
          ]),
        ),
      [`${BASE}/index/v-cli.json`]: () =>
        new Response(index('v-cli-', [entry('v-cli-0.0.1', CLI_FILES)])),
    };
    vi.stubEnv('GITHUB_TOKEN', 'fixture-token');
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        requests.push({ url, init });
        return answers[url]?.() ?? new Response(null, { status: 404 });
      }),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  const latestDesktop = () =>
    fetchLatestDesktopRelease('stable', {
      tagPrefix: DESKTOP_CLOUD_TAG_PREFIX,
      throwOnError: true,
    });

  it('offers the newest desktop installers from the store and never asks GitHub', async () => {
    const release = await latestDesktop();
    expect(release?.version).toBe('1.2.0');
    expect(release?.assets[0]?.browserDownloadUrl).toBe(
      `${BASE}/v-cloud-desktop-1.2.0/AGI%20Desktop-1.2.0-arm64.dmg`,
    );
    expect(requests.map((request) => request.url)).toEqual([`${BASE}/index/v-cloud-desktop.json`]);
    expect(JSON.stringify(requests)).not.toContain('fixture-token');
  });

  it('offers the CLI from one request, without touching any archive', async () => {
    const availability = await fetchCliReleaseAvailability();
    expect(availability?.version).toBe('0.0.1');
    expect(availability?.downloads[0]?.downloadUrl).toBe(
      `${BASE}/v-cli-0.0.1/agiworkforce-darwin-arm64.tar.gz`,
    );
    expect(availability?.releaseNotes).toEqual({
      summary: null,
      url: 'https://agiworkforce.com/changelog',
    });
    expect(requests).toHaveLength(1);
  });

  it('reads a product with no index yet as no release', async () => {
    delete answers[`${BASE}/index/v-cloud-desktop.json`];
    await expect(latestDesktop()).resolves.toBeNull();
  });

  it.each([
    ['a changed entry', { sha256: 'b'.repeat(64) }],
    ['another product', { tagPrefix: 'v-cli-' }],
    ['an unknown layout', { schemaVersion: 2 }],
  ])('refuses an index with %s', async (_name, overrides) => {
    answers[`${BASE}/index/v-cloud-desktop.json`] = () =>
      new Response(
        index('v-cloud-desktop-', [entry('v-cloud-desktop-9.0.0', DESKTOP_FILES)], overrides),
      );
    await expect(latestDesktop()).rejects.toThrow('temporarily unavailable');
  });

  it('reports a store that is down as unavailable, not as no release', async () => {
    answers[`${BASE}/index/v-cloud-desktop.json`] = () => new Response(null, { status: 503 });
    await expect(latestDesktop()).rejects.toThrow('temporarily unavailable');
  });

  it('trusts release files of the store only', () => {
    for (const trusted of [isTrustedReleaseFileUrl, isTrustedReleaseAssetUrl]) {
      expect(trusted(`${BASE}/v-cli-0.0.1/SHA256SUMS`)).toBe(true);
      expect(trusted(`${BASE}.evil.example/v-cli-0.0.1/SHA256SUMS`)).toBe(false);
      expect(trusted(`${BASE}/other/file`)).toBe(false);
      expect(trusted('https://evil.example/v-cli-0.0.1/SHA256SUMS')).toBe(false);
    }
  });

  it('sends no GitHub credential to the store', async () => {
    const url = `${BASE}/v-desktop-1.0.0/agi.AppImage.sig`;
    answers[url] = () => new Response('signature');
    await expect(
      fetchDesktopAssetSignature({ id: 1, name: 'agi.sig', browserDownloadUrl: url, size: 9 }),
    ).resolves.toBe('signature');
    expect(JSON.stringify(requests)).not.toContain('fixture-token');
  });
});
