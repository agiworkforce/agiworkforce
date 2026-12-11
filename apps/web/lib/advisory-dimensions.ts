/**
 * The vocabulary of the advisory request dimensions (decision D-2026-12-08-14): the coarse
 * device class and operating-system family the server reads off a request.
 *
 * Advisory means a hint for rollouts, experiments and breakdowns. A client chooses its own
 * User-Agent and client-hint headers, so these values are never an input to entitlement,
 * billing, access or any security decision. This file holds only names so the flag schema and
 * the flag editor can share them; the derivation is `lib/server/request-context-dimensions.ts`.
 */

export const DEVICE_CLASSES = ['desktop', 'mobile', 'tablet', 'unknown'] as const;
export type AdvisoryDeviceClass = (typeof DEVICE_CLASSES)[number];

export const OPERATING_SYSTEMS = [
  'windows',
  'macos',
  'linux',
  'ios',
  'android',
  'chromeos',
  'unknown',
] as const;
export type AdvisoryOperatingSystem = (typeof OPERATING_SYSTEMS)[number];

export type AdvisoryDimensionSource = 'client_hint' | 'user_agent' | 'unknown';

/**
 * What a flag rule or a stored event may name. `unknown` is a state, not a value: a rule cannot
 * target "we could not tell", and a stored label is null where nothing was established.
 */
export const TARGETABLE_DEVICE_CLASSES = ['desktop', 'mobile', 'tablet'] as const;
export const TARGETABLE_OPERATING_SYSTEMS = [
  'windows',
  'macos',
  'linux',
  'ios',
  'android',
  'chromeos',
] as const;

export type TargetableDeviceClass = (typeof TARGETABLE_DEVICE_CLASSES)[number];
export type TargetableOperatingSystem = (typeof TARGETABLE_OPERATING_SYSTEMS)[number];

export function isTargetableDeviceClass(value: unknown): value is TargetableDeviceClass {
  return (
    typeof value === 'string' && (TARGETABLE_DEVICE_CLASSES as readonly string[]).includes(value)
  );
}

export function isTargetableOperatingSystem(value: unknown): value is TargetableOperatingSystem {
  return (
    typeof value === 'string' && (TARGETABLE_OPERATING_SYSTEMS as readonly string[]).includes(value)
  );
}

/** What the flag editor and its help say about these two conditions. */
export const ADVISORY_TARGETING_NOTE =
  'Device class and operating system are read from the request and can be set by the caller, so use them for rollouts and experiments only. They are ignored on billing, platform lever, routing, rollout, capability, model, provider and kill-switch flags, and a request whose device could not be told matches no rule that names one.';
