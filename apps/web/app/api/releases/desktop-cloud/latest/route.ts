import 'server-only';

import { NextRequest, NextResponse } from 'next/server';
import { withErrorHandler } from '@/lib/error-handler';
import { withRateLimit } from '@/lib/rate-limit';
import {
  DESKTOP_CLOUD_TAG_PREFIX,
  DesktopReleaseLookupError,
  type StableDesktopRelease,
  fetchLatestDesktopRelease,
  resolveDesktopCloudReleaseRepository,
} from '@/lib/releases/github-desktop-releases';
import {
  NO_RELEASE_BODY,
  RELEASE_PROBE_HEADER,
  isReleaseProbe,
} from '@/lib/releases/release-probe';
import { DESKTOP_UPDATE_VARY_HEADER, desktopUpdateHeld } from '@/lib/releases/desktop-update-hold';

const UPDATES_HELD_MESSAGE = 'Updates for this version are paused while we look into a problem.';

async function handleGetLatestCloudDesktopRelease(request: NextRequest): Promise<NextResponse> {
  const rateLimitResponse = await withRateLimit(request, 'release-latest');
  if (rateLimitResponse) {
    return rateLimitResponse;
  }

  if (await desktopUpdateHeld(request)) {
    return NextResponse.json(
      { error: { code: 'UPDATES_HELD', message: UPDATES_HELD_MESSAGE } },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  let release: StableDesktopRelease | null;
  try {
    release = await fetchLatestDesktopRelease('stable', {
      tagPrefix: DESKTOP_CLOUD_TAG_PREFIX,
      ...resolveDesktopCloudReleaseRepository(),
      throwOnError: true,
    });
  } catch (error) {
    if (!(error instanceof DesktopReleaseLookupError)) throw error;
    return NextResponse.json(
      { error: { code: 'RELEASE_LOOKUP_UNAVAILABLE', message: error.message } },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  const arm64Installer = release?.assets.find(
    (asset) => asset.name.endsWith('.dmg') && /arm64|aarch64/i.test(asset.name),
  );
  const x64Installer = release?.assets.find(
    (asset) => asset.name.endsWith('.dmg') && /x64|x86_64/i.test(asset.name),
  );
  const macInstaller = release?.assets.find(
    (asset) => asset.name.endsWith('.dmg') && /arm64|aarch64|x64|x86_64/i.test(asset.name),
  );
  if (!release || !macInstaller) {
    if (isReleaseProbe(request)) {
      return NextResponse.json(NO_RELEASE_BODY, {
        headers: { 'Cache-Control': 'no-store', Vary: RELEASE_PROBE_HEADER },
      });
    }
    return NextResponse.json(
      { error: { code: 'NOT_FOUND', message: 'No cloud desktop release is published' } },
      { status: 404 },
    );
  }

  return NextResponse.json(
    {
      version: release.version,
      publishedAt: release.publishedAt,
      platforms: { mac: true },
      architectures: { arm64: Boolean(arm64Installer), x64: Boolean(x64Installer) },
    },
    {
      headers: {
        'Cache-Control': 'public, max-age=300, s-maxage=300',
        Vary: DESKTOP_UPDATE_VARY_HEADER,
      },
    },
  );
}

export const GET = withErrorHandler(handleGetLatestCloudDesktopRelease, {
  answersOutdatedClients: true,
});
