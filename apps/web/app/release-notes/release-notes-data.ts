import { LAUNCH } from '@/lib/marketing-constants';
import { RELEASES, type Release } from '@/lib/changelog-entries';
import { UNRELEASED_SURFACES, type InstallableSurfaceId } from '@/lib/surface-status';
import {
  DOC_MATURITY_LABELS,
  DOC_PLATFORM_LABELS,
  RELEASED_DOC_PLATFORMS,
  withinManagedCloudMaturity,
  type DocMaturity,
  type DocPlatform,
} from '@/lib/support/doc-metadata';

export interface ReleaseNote extends Release {
  maturity: DocMaturity;
  surfaces: readonly DocPlatform[];
}

interface ReleaseState {
  maturity: DocMaturity;
  surfaces: readonly DocPlatform[];
}

/**
 * Maturity is authored per release rather than derived: a surface being
 * published does not make every capability in that release generally available.
 */
const RELEASE_STATE: Readonly<Record<string, ReleaseState>> = Object.freeze({
  '2026-11-30': { maturity: 'ga', surfaces: ['web', 'mobile'] },
  '2026-11-29': { maturity: 'ga', surfaces: ['web'] },
  '2026-11-28': { maturity: 'ga', surfaces: ['web', 'mobile'] },
  '2026-11-27': { maturity: 'ga', surfaces: ['web'] },
  '2026-11-21': { maturity: 'ga', surfaces: ['web'] },
  '2026-11-13': { maturity: 'beta', surfaces: ['desktop', 'mobile'] },
  '2026-10-27': { maturity: 'beta', surfaces: ['web', 'desktop', 'cli', 'mobile'] },
  '2026-10-23': { maturity: 'beta', surfaces: ['web', 'desktop', 'cli'] },
  '2026-10-22': {
    maturity: 'alpha',
    surfaces: ['web', 'desktop', 'cli', 'mobile', 'vscode', 'chrome'],
  },
  '2026-10-19': {
    maturity: 'alpha',
    surfaces: ['web', 'desktop', 'cli', 'mobile', 'vscode', 'chrome'],
  },
  '2026-10-18': { maturity: 'alpha', surfaces: ['web', 'cli', 'mobile', 'vscode', 'chrome'] },
  '2026-10-11': { maturity: 'ga', surfaces: ['web'] },
  '2026-10-07': { maturity: 'ga', surfaces: ['web', 'desktop'] },
  '2026-09-29': { maturity: 'beta', surfaces: ['web', 'cli', 'mobile'] },
  '2026-09-28': {
    maturity: 'alpha',
    surfaces: ['web', 'desktop', 'cli', 'mobile', 'vscode', 'chrome'],
  },
  '2026-09-27': { maturity: 'ga', surfaces: ['web'] },
  '2026-09-20': { maturity: 'ga', surfaces: ['web'] },
  '2026-09-15': { maturity: 'beta', surfaces: ['desktop'] },
  '2026-09-05': { maturity: 'ga', surfaces: ['web'] },
  '2026-07-31': { maturity: 'ga', surfaces: ['cli', 'desktop', 'web'] },
  '2026-07-03': { maturity: 'beta', surfaces: ['cli'] },
  '2026-06-24': {
    maturity: 'ga',
    surfaces: ['web', 'cli'],
  },
  '2026-05-08': { maturity: 'ga', surfaces: ['web'] },
  '2026-05-04': { maturity: 'beta', surfaces: ['cli'] },
  '2026-05-03': { maturity: 'beta', surfaces: ['cli'] },
  '2026-02 to 2026-05': { maturity: 'alpha', surfaces: ['desktop'] },
});

export const RELEASE_NOTES: readonly ReleaseNote[] = RELEASES.map((release) => {
  const state = RELEASE_STATE[release.date];
  if (!state) throw new Error(`No release state recorded for ${release.date}`);
  return { ...release, maturity: state.maturity, surfaces: state.surfaces };
});

export const RELEASE_STATE_DATES: readonly string[] = Object.keys(RELEASE_STATE);

const FORTHCOMING_SURFACES: Readonly<
  Record<InstallableSurfaceId, { item: string; detail: string }>
> = {
  desktop: {
    item: 'Desktop',
    detail: 'macOS installer, signed and notarized by its release workflow.',
  },
  cli: { item: 'CLI', detail: 'A signed release the install script can verify.' },
  mobile: { item: 'Mobile', detail: 'App Store + Play Store listings.' },
  vscode: { item: 'VS Code extension', detail: 'Marketplace listing planned for its release.' },
  chrome: { item: 'Chrome extension', detail: 'CWS submission once visual review clears.' },
};

function isInstallableSurface(surface: string): surface is InstallableSurfaceId {
  return surface in FORTHCOMING_SURFACES;
}

export const FORTHCOMING: readonly { item: string; detail: string; target: string }[] =
  UNRELEASED_SURFACES.filter(isInstallableSurface).map((surface) => ({
    ...FORTHCOMING_SURFACES[surface],
    target: LAUNCH.shortLabel,
  }));

export function isReleasedSurface(surface: DocPlatform): boolean {
  return RELEASED_DOC_PLATFORMS.includes(surface);
}

function surfaceLabels(surfaces: readonly DocPlatform[]): string {
  return surfaces.map((surface) => DOC_PLATFORM_LABELS[surface]).join(', ');
}

// A release note speaks to every plan, Cloud included, so it is held to the
// Cloud maturity label whichever surfaces it names.
export function releaseNoteMaturity(note: ReleaseNote): DocMaturity {
  return withinManagedCloudMaturity(note.maturity);
}

export function releaseStateLine(note: ReleaseNote): string {
  const released = note.surfaces.filter(isReleasedSurface);
  const unreleased = note.surfaces.filter((surface) => !isReleasedSurface(surface));
  return [
    released.length > 0
      ? `${DOC_MATURITY_LABELS[releaseNoteMaturity(note)]} · ${surfaceLabels(released)}`
      : '',
    unreleased.length > 0 ? `Not yet released: ${surfaceLabels(unreleased)}` : '',
  ]
    .filter(Boolean)
    .join(' · ');
}

export function releasedNoteCount(
  maturity: DocMaturity,
  notes: readonly ReleaseNote[] = RELEASE_NOTES,
): number {
  return notes.filter(
    (note) => note.surfaces.some(isReleasedSurface) && releaseNoteMaturity(note) === maturity,
  ).length;
}
