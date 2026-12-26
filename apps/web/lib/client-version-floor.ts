import {
  CLIENT_NAME_REQUEST_HEADER,
  CLIENT_VERSION_HEADER,
  SURFACE_REQUEST_HEADER,
  VSCODE_CLIENT_NAME,
} from '@agiworkforce/cloud-contracts';

import { compareClientVersions } from '@/lib/feature-flags/evaluate-flags';

export type RequestHeaderReader = (name: string) => string | null | undefined;

const VSCODE_SURFACE = 'vscode';

/** What the caller says it is. VS Code reaches us through the browser's origin, so its name wins. */
export function callerSurface(read: RequestHeaderReader): string {
  const client = (read(CLIENT_NAME_REQUEST_HEADER) ?? '').trim().toLowerCase();
  if (client === VSCODE_CLIENT_NAME) return VSCODE_SURFACE;
  return (read(SURFACE_REQUEST_HEADER) ?? '').trim().toLowerCase();
}

// Web is always the running deployment, and Desktop shows that same web app under its own name with
// the web app's version, so neither can be held to a minimum here.
const FLOORED_SURFACES: ReadonlySet<string> = new Set(['chrome', 'cli', 'mobile', VSCODE_SURFACE]);

const VERSION = /^\d{1,6}(?:\.\d{1,6}){1,2}$/u;
const VERSION_START = /^\d{1,6}(?:\.\d{1,6}){1,2}/u;

function readFloor(entry: string): readonly [surface: string, minimum: string] | null {
  const [surface = '', minimum = '', ...rest] = entry.split('=').map((part) => part.trim());
  const valid = rest.length === 0 && FLOORED_SURFACES.has(surface) && VERSION.test(minimum);
  return valid ? [surface, minimum] : null;
}

function entriesOf(raw: string | undefined): string[] {
  return (raw ?? '')
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean);
}

/** Why the setting is refused at start, or null when it can be used. */
export function minimumClientVersionsProblem(raw: string): string | null {
  const wrong = entriesOf(raw).find((entry) => readFloor(entry) === null);
  return wrong === undefined
    ? null
    : `"${wrong}" is not one of ${[...FLOORED_SURFACES].join(', ')} with a version, such as cli=0.0.2`;
}

export interface OutdatedClient {
  version: string;
  minimum: string;
}

/**
 * The caller's build when it is older than the minimum set for its surface. No minimum is set by
 * default, and a build that names no version is served.
 */
export function outdatedClient(
  read: RequestHeaderReader,
  raw: string | undefined = process.env['AGI_MINIMUM_CLIENT_VERSIONS'],
): OutdatedClient | null {
  const surface = callerSurface(read);
  const minimum = entriesOf(raw)
    .map(readFloor)
    .find((floor) => floor?.[0] === surface)?.[1];
  const version = VERSION_START.exec((read(CLIENT_VERSION_HEADER) ?? '').trim())?.[0];
  if (!minimum || !version || compareClientVersions(version, minimum) >= 0) return null;
  return { version, minimum };
}
