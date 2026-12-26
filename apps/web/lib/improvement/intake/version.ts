/**
 * Which of two app versions is newer. Clients send whatever their build calls itself, so a
 * version that cannot be read is an answer (null) and never an error.
 */

const VERSION = /^v?(\d{1,15}(?:\.\d{1,15}){0,5})(?:-([0-9a-z.-]{1,80}))?(?:\+[0-9a-z.-]{1,80})?$/i;

interface ParsedVersion {
  readonly numbers: readonly number[];
  /** Empty for a final release, which is newer than every pre-release of the same numbers. */
  readonly preRelease: readonly string[];
}

function parse(version: string): ParsedVersion | null {
  // Desktop and mobile builds add their build number in brackets: `1.4.0 (212)`.
  const match = VERSION.exec(version.trim().replace(/\s*\([^()]{0,40}\)$/, ''));
  if (!match) return null;
  return {
    numbers: match[1]!.split('.').map(Number),
    preRelease: match[2] ? match[2].toLowerCase().split('.') : [],
  };
}

function comparePreRelease(left: readonly string[], right: readonly string[]): number {
  if (left.length === 0 || right.length === 0) return right.length - left.length;
  for (let index = 0; index < Math.max(left.length, right.length); index += 1) {
    const a = left[index];
    const b = right[index];
    if (a === undefined || b === undefined) return a === undefined ? -1 : 1;
    if (a === b) continue;
    const aNumber = /^\d+$/.test(a);
    const bNumber = /^\d+$/.test(b);
    if (aNumber && bNumber) return Number(a) - Number(b);
    if (aNumber !== bNumber) return aNumber ? -1 : 1;
    return a < b ? -1 : 1;
  }
  return 0;
}

/** Negative when `left` is older, 0 when equal, positive when newer, null when either cannot be read. */
export function compareVersions(
  left: string | null | undefined,
  right: string | null | undefined,
): number | null {
  const a = left ? parse(left) : null;
  const b = right ? parse(right) : null;
  if (!a || !b) return null;
  for (let index = 0; index < Math.max(a.numbers.length, b.numbers.length); index += 1) {
    const difference = (a.numbers[index] ?? 0) - (b.numbers[index] ?? 0);
    if (difference !== 0) return difference;
  }
  return comparePreRelease(a.preRelease, b.preRelease);
}
