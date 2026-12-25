import 'server-only';

import { createHash } from 'node:crypto';

import { z } from 'zod';

import downloads from './downloads.json';

const GITHUB_HOST = 'github.com';
const SCHEMA_VERSION = 1;

const indexSchema = z.object({
  schemaVersion: z.literal(SCHEMA_VERSION),
  tagPrefix: z.string(),
  sha256: z.string(),
  releases: z.array(
    z.object({
      tag: z.string().min(1),
      prerelease: z.boolean(),
      publishedAt: z.string().datetime(),
      assets: z
        .array(
          z.object({
            name: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._ -]*$/),
            size: z.number().int().positive(),
            sha256: z.string().regex(/^[0-9a-f]{64}$/),
          }),
        )
        .min(1),
    }),
  ),
});

export function releaseDownloadsBaseUrl(): string {
  return downloads.baseUrl;
}

/** False while releases are read from GitHub; true once they come from our own download store. */
export function releasesComeFromIndex(): boolean {
  return new URL(releaseDownloadsBaseUrl()).hostname !== GITHUB_HOST;
}

export function isReleaseDownloadUrl(rawUrl: string): boolean {
  if (!releasesComeFromIndex()) return false;
  try {
    const url = new URL(rawUrl);
    return url.protocol === 'https:' && url.href.startsWith(`${releaseDownloadsBaseUrl()}/v-`);
  } catch {
    return false;
  }
}

/** The releases of one product, in the shape GitHub's release list has. Throws when unusable. */
export async function fetchIndexedReleases(tagPrefix: string, revalidateSeconds: number) {
  const base = releaseDownloadsBaseUrl();
  const response = await fetch(`${base}/index/${tagPrefix.replace(/-$/, '')}.json`, {
    next: { revalidate: revalidateSeconds },
    signal: AbortSignal.timeout(10_000),
  });
  if (response.status === 404) return [];
  if (!response.ok) throw new Error(`The release index answered ${response.status}`);
  const payload: unknown = await response.json();
  const index = indexSchema.parse(payload);
  // Hashed from the payload as sent: the schema's copy drops any field it does not know.
  const listed = (payload as { releases: unknown }).releases;
  if (
    index.tagPrefix !== tagPrefix ||
    index.sha256 !== createHash('sha256').update(JSON.stringify(listed)).digest('hex')
  ) {
    throw new Error('The release index does not match its own checksum');
  }
  return index.releases.map((release, position) => ({
    id: position + 1,
    tag_name: release.tag,
    name: null,
    body: '',
    published_at: release.publishedAt,
    draft: false,
    prerelease: release.prerelease,
    assets: release.assets.map((asset, assetPosition) => ({
      id: assetPosition + 1,
      name: asset.name,
      size: asset.size,
      browser_download_url: `${base}/${release.tag}/${encodeURIComponent(asset.name)}`,
    })),
  }));
}
