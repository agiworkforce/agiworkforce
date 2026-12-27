import { MINIMUM_SUPPORTED_RUNTIME_VERSION } from '@agiworkforce/types';

// A caller names its own version, so a pattern alone lets one request mint one
// series. These two windows are the closed set a version is checked against.
const RELEASE_SERIES = /^(\d{1,6})\.(\d{1,6})(?:\.(\d{1,6}))?/u;

// The surfaces version two ways: the runtime line the version registry floors,
// and the calendar line the packaged apps ship. Both are admitted, nothing else.
const MAJORS_AHEAD = 1;
const MINORS_PER_MAJOR = 20;
const YEARS_EITHER_SIDE = 1;
const MONTHS_PER_YEAR = 12;

// Every build so far is a 0.0 one, so in that series the patch number is the release.
const PATCHED_SERIES = '0.0';
const PATCHES_KEPT = 60;

function floorSeries(): { major: number; minor: number } {
  const match = RELEASE_SERIES.exec(MINIMUM_SUPPORTED_RUNTIME_VERSION);
  return { major: Number(match?.[1] ?? 0), minor: Number(match?.[2] ?? 0) };
}

// From the first release, not from the oldest one still served: the question a count answers is how
// many people still use the old build.
function runtimeSeries(): readonly string[] {
  const floor = floorSeries();
  const labels: string[] = [];
  for (let major = 0; major <= floor.major + MAJORS_AHEAD; major += 1) {
    const minors = (major === floor.major ? floor.minor : 0) + MINORS_PER_MAJOR;
    for (let minor = 0; minor < minors; minor += 1) labels.push(`${major}.${minor}`);
  }
  return labels;
}

function patchedReleases(): readonly string[] {
  return Array.from({ length: PATCHES_KEPT }, (_, patch) => `${PATCHED_SERIES}.${patch}`);
}

function calendarSeries(year: number): readonly string[] {
  const labels: string[] = [];
  for (let offset = -YEARS_EITHER_SIDE; offset <= YEARS_EITHER_SIDE; offset += 1) {
    for (let month = 1; month <= MONTHS_PER_YEAR; month += 1) {
      labels.push(`${year + offset}.${month}`);
    }
  }
  return labels;
}

/**
 * A build that sends no version, or one no release series admits, is counted
 * under this rather than dropped: a surface missing from the release-health
 * split reads as a surface with no traffic.
 */
export const UNKNOWN_CLIENT_VERSION_LABEL = 'unknown';

export function clientVersionLabels(now = new Date()): readonly string[] {
  return [
    ...runtimeSeries(),
    ...patchedReleases(),
    ...calendarSeries(now.getUTCFullYear()),
    UNKNOWN_CLIENT_VERSION_LABEL,
  ];
}

export const CLIENT_VERSION_LABELS: readonly string[] = clientVersionLabels();

const KNOWN = new Set(CLIENT_VERSION_LABELS);

// Patch is dropped outside the first series: it moves weekly and says least about a failure.
export function clientVersionLabel(raw: string): string | undefined {
  const match = RELEASE_SERIES.exec(raw.trim());
  if (match === null) return undefined;
  const series = `${Number(match[1])}.${Number(match[2])}`;
  const release = `${series}.${Number(match[3])}`;
  if (KNOWN.has(release)) return release;
  return KNOWN.has(series) ? series : undefined;
}
