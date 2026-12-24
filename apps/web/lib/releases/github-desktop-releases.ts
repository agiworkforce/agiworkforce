import 'server-only';

import { z } from 'zod';
import { logger } from '@/lib/logger';
import {
  RELEASE_CHANNELS,
  channelCarriesMaturity,
  type FeatureMaturity,
  type ReleaseChannel,
} from '@/lib/feature-flags/flag-definition';
import { getOptionalEnv } from '@shared/utils/env';
import { fetchIndexedReleases, isReleaseDownloadUrl, releasesComeFromIndex } from './release-index';

export const DESKTOP_RELEASE_PLATFORMS = [
  'darwin-aarch64',
  'darwin-x86_64',
  'darwin-universal',
  'windows-x86_64',
  'linux-x86_64',
] as const;
export const DESKTOP_RELEASE_CHANNELS = RELEASE_CHANNELS;

export type DesktopReleasePlatform = (typeof DESKTOP_RELEASE_PLATFORMS)[number];
export type DesktopReleaseChannel = ReleaseChannel;

/** A channel may only carry a build whose maturity it is wide enough for. */
export function desktopChannelCarriesMaturity(
  channel: DesktopReleaseChannel,
  maturity: FeatureMaturity,
): boolean {
  return channelCarriesMaturity(channel, maturity);
}

const httpsUrlSchema = z
  .string()
  .url()
  .refine((value) => new URL(value).protocol === 'https:');
const githubAssetSchema = z.object({
  id: z.number().int().positive(),
  name: z.string().min(1),
  browser_download_url: httpsUrlSchema,
  content_type: z.string().optional(),
  size: z.number().int().nonnegative().optional(),
  state: z.string().optional(),
});
const githubReleaseSchema = z.object({
  id: z.number().int().positive(),
  tag_name: z.string().min(1),
  name: z.string().nullable().optional(),
  body: z.string().nullable(),
  published_at: z.string().datetime().nullable(),
  draft: z.boolean(),
  prerelease: z.boolean(),
  assets: z.array(githubAssetSchema),
});
const githubReleaseListSchema = z.array(githubReleaseSchema);

type GitHubAssetPayload = z.infer<typeof githubAssetSchema>;

export interface DesktopReleaseAsset {
  id: number;
  name: string;
  browserDownloadUrl: string;
  size: number | null;
}

export interface StableDesktopRelease {
  id: number;
  tagName: string;
  version: string;
  notes: string;
  publishedAt: string;
  assets: DesktopReleaseAsset[];
}

interface ParsedSemanticVersion {
  normalized: string;
  core: readonly [number, number, number];
  prerelease: readonly string[];
}

export interface SignedDesktopUpdaterAsset {
  binary: DesktopReleaseAsset;
  signature: DesktopReleaseAsset;
}

export class DesktopReleaseLookupError extends Error {
  constructor() {
    super('Desktop release information is temporarily unavailable.');
    this.name = 'DesktopReleaseLookupError';
  }
}

interface FetchDesktopReleaseOptions {
  /** Distinguish failed lookup from a successfully observed absence. */
  throwOnError?: boolean;
  owner?: string;
  repo?: string;
  revalidateSeconds?: number;
  tagPrefix?: string;
}

const DESKTOP_TAG_PREFIX = 'v-desktop-';
export const DESKTOP_CLOUD_TAG_PREFIX = 'v-cloud-desktop-';

export const DEFAULT_DESKTOP_RELEASE_OWNER = 'agiworkforce';
export const DEFAULT_DESKTOP_RELEASE_REPO = 'agiworkforce';

export function resolveDesktopReleaseRepository(
  options: Pick<FetchDesktopReleaseOptions, 'owner' | 'repo'> = {},
): { owner: string; repo: string } {
  return {
    owner:
      options.owner?.trim() ||
      getOptionalEnv('DESKTOP_GITHUB_OWNER')?.trim() ||
      DEFAULT_DESKTOP_RELEASE_OWNER,
    repo:
      options.repo?.trim() ||
      getOptionalEnv('DESKTOP_GITHUB_REPO')?.trim() ||
      DEFAULT_DESKTOP_RELEASE_REPO,
  };
}

export function resolveDesktopCloudReleaseRepository(
  options: Pick<FetchDesktopReleaseOptions, 'owner' | 'repo'> = {},
): { owner: string; repo: string } {
  return {
    owner:
      options.owner?.trim() ||
      getOptionalEnv('DESKTOP_CLOUD_GITHUB_OWNER')?.trim() ||
      DEFAULT_DESKTOP_RELEASE_OWNER,
    repo:
      options.repo?.trim() ||
      getOptionalEnv('DESKTOP_CLOUD_GITHUB_REPO')?.trim() ||
      DEFAULT_DESKTOP_RELEASE_REPO,
  };
}

const SEMVER_PATTERN =
  /^(?:v)?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z]+(?:[.-][0-9A-Za-z]+)*))?(?:\+([0-9A-Za-z]+(?:[.-][0-9A-Za-z]+)*))?$/;
const MAX_RELEASE_PAGES = 10;

function toAsset(asset: GitHubAssetPayload): DesktopReleaseAsset {
  return {
    id: asset.id,
    name: asset.name,
    browserDownloadUrl: asset.browser_download_url,
    size: asset.size ?? null,
  };
}

export function parseSemanticVersion(version: string): ParsedSemanticVersion | null {
  const match = SEMVER_PATTERN.exec(version.trim());
  if (!match) return null;
  return {
    normalized: version.trim().replace(/^v/u, ''),
    core: [Number(match[1]), Number(match[2]), Number(match[3])],
    prerelease: match[4]?.split('.') ?? [],
  };
}

export function compareSemanticVersions(left: string, right: string): number | null {
  const parsedLeft = parseSemanticVersion(left);
  const parsedRight = parseSemanticVersion(right);
  if (!parsedLeft || !parsedRight) return null;

  for (let index = 0; index < parsedLeft.core.length; index += 1) {
    const difference = parsedLeft.core[index]! - parsedRight.core[index]!;
    if (difference !== 0) return difference > 0 ? 1 : -1;
  }

  if (parsedLeft.prerelease.length === 0 || parsedRight.prerelease.length === 0) {
    if (parsedLeft.prerelease.length === parsedRight.prerelease.length) return 0;
    return parsedLeft.prerelease.length === 0 ? 1 : -1;
  }

  const identifierCount = Math.max(parsedLeft.prerelease.length, parsedRight.prerelease.length);
  for (let index = 0; index < identifierCount; index += 1) {
    const leftIdentifier = parsedLeft.prerelease[index];
    const rightIdentifier = parsedRight.prerelease[index];
    if (leftIdentifier === undefined || rightIdentifier === undefined) {
      return leftIdentifier === undefined ? -1 : 1;
    }
    if (leftIdentifier === rightIdentifier) continue;

    const leftNumeric = /^\d+$/u.test(leftIdentifier);
    const rightNumeric = /^\d+$/u.test(rightIdentifier);
    if (leftNumeric && rightNumeric) {
      const leftNumber = BigInt(leftIdentifier);
      const rightNumber = BigInt(rightIdentifier);
      if (leftNumber === rightNumber) continue;
      return leftNumber > rightNumber ? 1 : -1;
    }
    if (leftNumeric !== rightNumeric) return leftNumeric ? -1 : 1;
    return leftIdentifier > rightIdentifier ? 1 : -1;
  }
  return 0;
}

export function desktopReleaseChannelForVersion(version: string): DesktopReleaseChannel | null {
  const parsed = parseSemanticVersion(version);
  if (!parsed) return null;
  if (parsed.prerelease.length === 0) return 'stable';
  const label = parsed.prerelease[0]!.toLowerCase();
  return label === 'alpha' || label === 'nightly' || label === 'canary' ? 'nightly' : 'beta';
}

export function isDesktopReleaseChannel(value: string): value is DesktopReleaseChannel {
  return DESKTOP_RELEASE_CHANNELS.some((channel) => channel === value);
}

export function selectLatestDesktopRelease(
  payload: unknown,
  channel: DesktopReleaseChannel,
  tagPrefix: string = DESKTOP_TAG_PREFIX,
): StableDesktopRelease | null {
  const parsed = githubReleaseListSchema.safeParse(payload);
  if (!parsed.success) {
    logger.warn({ issues: parsed.error.issues }, 'GitHub desktop release payload is invalid');
    return null;
  }

  const candidates = parsed.data.flatMap((release) => {
    if (release.draft || !release.published_at || !release.tag_name.startsWith(tagPrefix)) {
      return [];
    }
    const parsedVersion = parseSemanticVersion(release.tag_name.slice(tagPrefix.length));
    if (!parsedVersion || desktopReleaseChannelForVersion(parsedVersion.normalized) !== channel) {
      return [];
    }
    if (release.prerelease !== (channel !== 'stable')) return [];

    return [
      {
        id: release.id,
        tagName: release.tag_name,
        version: parsedVersion.normalized,
        notes: release.body ?? '',
        publishedAt: release.published_at,
        assets: release.assets.map(toAsset),
      },
    ];
  });

  candidates.sort((left, right) => compareSemanticVersions(right.version, left.version) ?? 0);
  return candidates[0] ?? null;
}

function githubHeaders(): HeadersInit {
  const headers: HeadersInit = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'AGI-Workforce-Desktop-Releases',
    'X-GitHub-Api-Version': '2022-11-28',
  };
  const token = getOptionalEnv('GITHUB_TOKEN');
  if (token) headers['Authorization'] = `Bearer ${token}`;
  return headers;
}

export async function fetchLatestDesktopRelease(
  channel: DesktopReleaseChannel,
  options: FetchDesktopReleaseOptions = {},
): Promise<StableDesktopRelease | null> {
  const { owner, repo } = resolveDesktopReleaseRepository(options);
  const tagPrefix = options.tagPrefix ?? DESKTOP_TAG_PREFIX;

  try {
    if (releasesComeFromIndex()) {
      const indexed = await fetchIndexedReleases(tagPrefix, options.revalidateSeconds ?? 300);
      return selectLatestDesktopRelease(indexed, channel, tagPrefix);
    }

    const releases: unknown[] = [];
    for (let page = 1; page <= MAX_RELEASE_PAGES; page += 1) {
      const response = await fetch(
        `https://api.github.com/repos/${owner}/${repo}/releases?per_page=100&page=${page}`,
        {
          headers: githubHeaders(),
          next: { revalidate: options.revalidateSeconds ?? 300 },
          signal: AbortSignal.timeout(10_000),
        },
      );
      if (!response.ok) {
        logger.warn({ status: response.status }, 'GitHub desktop release request failed');
        if (options.throwOnError) throw new DesktopReleaseLookupError();
        return null;
      }

      const payload: unknown = await response.json();
      if (options.throwOnError && !githubReleaseListSchema.safeParse(payload).success) {
        throw new DesktopReleaseLookupError();
      }
      if (!Array.isArray(payload)) {
        return selectLatestDesktopRelease(payload, channel, options.tagPrefix);
      }
      releases.push(...payload);

      const hasNextPage = response.headers.get('link')?.includes('rel="next"') ?? false;
      if (!hasNextPage) return selectLatestDesktopRelease(releases, channel, options.tagPrefix);
      if (page === MAX_RELEASE_PAGES) {
        logger.warn(
          { owner, repo, maxPages: MAX_RELEASE_PAGES },
          'GitHub desktop release pagination exceeded safety limit',
        );
        if (options.throwOnError) throw new DesktopReleaseLookupError();
        return null;
      }
    }

    return null;
  } catch (error) {
    logger.warn({ error, tagPrefix }, 'Release lookup failed');
    if (options.throwOnError) {
      throw error instanceof DesktopReleaseLookupError ? error : new DesktopReleaseLookupError();
    }
    return null;
  }
}

export function fetchLatestStableDesktopRelease(
  options: FetchDesktopReleaseOptions = {},
): Promise<StableDesktopRelease | null> {
  return fetchLatestDesktopRelease('stable', options);
}

function hasX64Marker(name: string): boolean {
  return /(?:x86_64|x64|amd64)/i.test(name);
}

function isGitHubReleaseFileUrl(rawUrl: string): boolean {
  try {
    const url = new URL(rawUrl);
    return (
      url.protocol === 'https:' &&
      url.hostname === 'github.com' &&
      /^\/[^/]+\/[^/]+\/releases\/download\//.test(url.pathname)
    );
  } catch {
    return false;
  }
}

export function isTrustedReleaseFileUrl(rawUrl: string): boolean {
  return isGitHubReleaseFileUrl(rawUrl) || isReleaseDownloadUrl(rawUrl);
}

function hasAnyArchMarker(name: string): boolean {
  return hasX64Marker(name) || /(?:aarch64|arm64|universal)/i.test(name);
}

function updaterBinaryMatches(platform: DesktopReleasePlatform, name: string): boolean {
  if (name.endsWith('.sig')) return false;
  switch (platform) {
    // macOS ships ONE universal artifact: release-desktop.yml builds
    // `--target universal-apple-darwin`, and that triple lands in the output
    // directory, never in the artifact name, so the stem carries no arch token at
    // all. Requiring one here is why both darwin selectors matched nothing. An
    // untagged archive is the universal build and serves both architectures, which
    // is what MACOS_RELEASE_RUNBOOK.md means by ingesting one URL for both.
    case 'darwin-aarch64':
      return (
        name.endsWith('.app.tar.gz') &&
        (/(?:aarch64|arm64|universal)/i.test(name) || !hasAnyArchMarker(name))
      );
    case 'darwin-x86_64':
      return (
        name.endsWith('.app.tar.gz') &&
        (hasX64Marker(name) || /universal/i.test(name) || !hasAnyArchMarker(name))
      );
    case 'darwin-universal':
      return name.endsWith('.app.tar.gz') && /universal/i.test(name);
    // `createUpdaterArtifacts: true` (tauri.conf.json) emits the v2 artifact, a
    // bare NSIS `.exe` plus its `.sig`. `.nsis.zip` is the v1Compatible shape,
    // which this pipeline does not build. The updater sniffs the downloaded bytes
    // rather than the filename, so a raw PE is a valid update payload.
    case 'windows-x86_64':
      return name.endsWith('.exe') && hasX64Marker(name);
    case 'linux-x86_64':
      return name.endsWith('.AppImage') && hasX64Marker(name);
  }
}

export function selectSignedDesktopUpdaterAsset(
  release: StableDesktopRelease,
  platform: DesktopReleasePlatform,
): SignedDesktopUpdaterAsset | null {
  const binary = release.assets.find((asset) => updaterBinaryMatches(platform, asset.name));
  if (!binary) return null;
  const signature = release.assets.find((asset) => asset.name === `${binary.name}.sig`);
  if (
    !signature ||
    !isTrustedReleaseFileUrl(binary.browserDownloadUrl) ||
    !isTrustedReleaseFileUrl(signature.browserDownloadUrl)
  ) {
    return null;
  }
  return { binary, signature };
}

export async function fetchDesktopAssetSignature(
  signatureAsset: DesktopReleaseAsset,
): Promise<string | null> {
  if (!isTrustedReleaseFileUrl(signatureAsset.browserDownloadUrl)) {
    logger.warn(
      { assetName: signatureAsset.name },
      'Desktop signature URL is outside the trusted release boundary',
    );
    return null;
  }
  try {
    const response = await fetch(signatureAsset.browserDownloadUrl, {
      ...(isGitHubReleaseFileUrl(signatureAsset.browserDownloadUrl) && {
        headers: githubHeaders(),
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) return null;
    const signature = (await response.text()).trim();
    return signature.length > 0 ? signature : null;
  } catch (error) {
    logger.warn({ error, assetName: signatureAsset.name }, 'Desktop signature request failed');
    return null;
  }
}
