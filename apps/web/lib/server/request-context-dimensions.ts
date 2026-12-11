import type {
  AdvisoryDeviceClass,
  AdvisoryDimensionSource,
  AdvisoryOperatingSystem,
} from '@/lib/advisory-dimensions';

/**
 * Advisory request dimensions (decision D-2026-12-08-14): a coarse device class and an
 * operating-system family read off the request's headers.
 *
 * ADVISORY ONLY. The caller sets every header read here, so the result is a hint for rollout
 * targeting and usage breakdowns, never an input to entitlement, billing, access or any security
 * decision. `request-context-dimensions-boundary.test.ts` lists the only files that may import
 * this module or name its fields, and fails on any other, including every billing, entitlement
 * and access path.
 *
 * Coarse on purpose: a family and a class, no version, no model, no screen, no language, and
 * nothing that identifies a person or a device. Only the two default low-entropy client hints
 * are read (`Sec-CH-UA-Platform`, `Sec-CH-UA-Mobile`), which a browser sends without the server
 * asking, so no response header or `Accept-CH` opt-in exists. Safari and Firefox send neither, so
 * they fall to a bounded User-Agent read. An iPad that asks for the desktop site sends a Mac
 * User-Agent and reads as macOS on a desktop; that is a known limit of an advisory signal.
 */

export type AdvisoryRequestDimensions = {
  /** The surface the caller's own verification produced; passed through, never derived here. */
  readonly surface: string | null;
  readonly deviceClass: AdvisoryDeviceClass;
  readonly os: AdvisoryOperatingSystem;
  /** Always true: the operating system is a family, never a version. */
  readonly osFamilyOnly: true;
  readonly source: AdvisoryDimensionSource;
};

export type AdvisoryHeaderSource = { get(name: string): string | null };

const MAX_USER_AGENT_LENGTH = 512;
const MAX_HINT_LENGTH = 32;

/** Automated clients are not someone's device, so they read as unknown rather than as a desktop. */
const AUTOMATED_CLIENT =
  /\b[a-z]*bot\b|crawler|spider|slurp|headless|lighthouse|curl\/|wget\/|python-requests|python-urllib|go-http-client|postmanruntime|node-fetch|undici/i;

const DESKTOP_SYSTEMS: ReadonlySet<AdvisoryOperatingSystem> = new Set([
  'windows',
  'macos',
  'linux',
  'chromeos',
]);

const HINT_PLATFORMS: Readonly<Record<string, AdvisoryOperatingSystem>> = {
  windows: 'windows',
  macos: 'macos',
  linux: 'linux',
  android: 'android',
  ios: 'ios',
  'chrome os': 'chromeos',
  'chromium os': 'chromeos',
};

const UNKNOWN_DIMENSIONS = {
  deviceClass: 'unknown',
  os: 'unknown',
  osFamilyOnly: true,
  source: 'unknown',
} as const satisfies Omit<AdvisoryRequestDimensions, 'surface'>;

function boundedHeader(headers: AdvisoryHeaderSource, name: string, limit: number): string {
  return (headers.get(name) ?? '').slice(0, limit).trim();
}

function platformFromHint(raw: string): AdvisoryOperatingSystem | null {
  return HINT_PLATFORMS[raw.replace(/^"|"$/g, '').trim().toLowerCase()] ?? null;
}

function userAgentSystem(userAgent: string): AdvisoryOperatingSystem | null {
  if (/iPhone|iPod|iPad/.test(userAgent)) return 'ios';
  if (/Android/.test(userAgent)) return 'android';
  if (/CrOS/.test(userAgent)) return 'chromeos';
  if (/Windows/.test(userAgent)) return 'windows';
  if (/Macintosh|Mac OS X/.test(userAgent)) return 'macos';
  if (/Linux|X11/.test(userAgent)) return 'linux';
  return null;
}

/** The class a User-Agent states for an operating system it named; unknown when it cannot say. */
function userAgentDevice(
  userAgent: string,
  os: AdvisoryOperatingSystem,
): Exclude<AdvisoryDeviceClass, 'unknown'> | null {
  if (os === 'ios') return /iPad/.test(userAgent) ? 'tablet' : 'mobile';
  // Android phones carry "Mobile" and tablets do not (MDN, "Browser detection using the user agent").
  if (os === 'android') return /Mobile/.test(userAgent) ? 'mobile' : 'tablet';
  return DESKTOP_SYSTEMS.has(os) ? 'desktop' : null;
}

function hintedDevice(
  os: AdvisoryOperatingSystem,
  mobileHint: string,
  userAgent: string,
): Exclude<AdvisoryDeviceClass, 'unknown'> | null {
  if (mobileHint === '?1') return 'mobile';
  if (os === 'android') return mobileHint === '?0' ? 'tablet' : userAgentDevice(userAgent, os);
  if (os === 'ios') return userAgentDevice(userAgent, os);
  return DESKTOP_SYSTEMS.has(os) ? 'desktop' : null;
}

/**
 * Reads the client hints first, then the User-Agent, and answers `unknown` for whatever neither
 * states. Pure: no I/O, no state, bounded work for any header size.
 */
export function deriveAdvisoryRequestDimensions(
  headers: AdvisoryHeaderSource,
  surface: string | null,
): AdvisoryRequestDimensions {
  const userAgent = boundedHeader(headers, 'user-agent', MAX_USER_AGENT_LENGTH);
  if (AUTOMATED_CLIENT.test(userAgent)) return { surface, ...UNKNOWN_DIMENSIONS };

  const hintedOs = platformFromHint(boundedHeader(headers, 'sec-ch-ua-platform', MAX_HINT_LENGTH));
  if (hintedOs) {
    const mobileHint = boundedHeader(headers, 'sec-ch-ua-mobile', MAX_HINT_LENGTH);
    return {
      surface,
      deviceClass: hintedDevice(hintedOs, mobileHint, userAgent) ?? 'unknown',
      os: hintedOs,
      osFamilyOnly: true,
      source: 'client_hint',
    };
  }

  const os = userAgentSystem(userAgent);
  if (os) {
    return {
      surface,
      deviceClass: userAgentDevice(userAgent, os) ?? 'unknown',
      os,
      osFamilyOnly: true,
      source: 'user_agent',
    };
  }
  return { surface, ...UNKNOWN_DIMENSIONS };
}

/** The label stored beside an analytics event: null where nothing was established. */
export function storedDimensionLabels(dimensions: AdvisoryRequestDimensions | undefined): {
  readonly deviceClass: Exclude<AdvisoryDeviceClass, 'unknown'> | null;
  readonly os: Exclude<AdvisoryOperatingSystem, 'unknown'> | null;
} {
  return {
    deviceClass: dimensions && dimensions.deviceClass !== 'unknown' ? dimensions.deviceClass : null,
    os: dimensions && dimensions.os !== 'unknown' ? dimensions.os : null,
  };
}
