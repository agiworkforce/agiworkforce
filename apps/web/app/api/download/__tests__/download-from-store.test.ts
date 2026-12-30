import { createHash } from 'node:crypto';

import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const BASE = 'https://downloads.example.com';

vi.mock('@/lib/releases/downloads.json', () => ({
  default: { baseUrl: 'https://downloads.example.com' },
}));
vi.mock('server-only', () => ({}));
vi.mock('@/lib/rate-limit', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  withRateLimit: vi.fn().mockResolvedValue(null),
}));

import { GET } from '../route';

const releases = ['1.1.0', '1.2.0'].map((version) => ({
  tag: `v-cloud-desktop-${version}`,
  prerelease: false,
  publishedAt: '2026-12-30T00:00:00.000Z',
  assets: ['arm64', 'x64'].map((arch) => ({
    name: `AGI-Cloud-${version}-${arch}.dmg`,
    size: 10,
    sha256: 'a'.repeat(64),
  })),
}));
const index = {
  schemaVersion: 1,
  tagPrefix: 'v-cloud-desktop-',
  releases,
  sha256: createHash('sha256').update(JSON.stringify(releases)).digest('hex'),
};

describe('the desktop installer from the download store', () => {
  const requests: string[] = [];

  beforeEach(() => {
    requests.length = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        requests.push(url);
        return url === `${BASE}/index/v-cloud-desktop.json`
          ? Response.json(index)
          : new Response(null, { status: 404 });
      }),
    );
  });

  afterEach(() => vi.unstubAllGlobals());

  const download = (query: string) =>
    GET(new NextRequest(`https://agiworkforce.com/api/download?platform=mac&${query}`));

  it.each(['arm64', 'x64'])('sends the browser to the newest %s file there', async (arch) => {
    const response = await download(`app=cloud&arch=${arch}`);
    expect(response.status).toBe(302);
    expect(response.headers.get('Location')).toBe(
      `${BASE}/v-cloud-desktop-1.2.0/AGI-Cloud-1.2.0-${arch}.dmg`,
    );
    expect(requests).toEqual([`${BASE}/index/v-cloud-desktop.json`]);
  });

  it('sends a page that names an older version back to the download page', async () => {
    const response = await download('arch=arm64&version=1.1.0');
    expect(response.status).toBe(303);
    expect(new URL(response.headers.get('Location')!).pathname).toBe('/download');
  });
});
