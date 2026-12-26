import { ADS_FLAG_KEYS } from '@/lib/ads/flags';
import { GUEST_CHAT_FLAG_KEY } from '@/lib/guest-chat/config';

import { BILLING_UPGRADES_OPEN_FLAG_KEY } from './billing-upgrades';
import { isUnreadFlagKey } from './config-schema';
import { COUNCIL_RELEASE_FLAG_KEY } from './council';
import { FLAG_OFF_VARIANT, type FlagDefinition } from './flag-definition';
import { readFeatureFlagConfig, staleAfterMs, type FeatureFlagConfig } from './flag-config';
import { isPlatformLeverKey } from './platform-lever-key';
import { isRouteOverrideFlagKey } from './route-override-key';
import { USAGE_PROMOTIONS_FLAG_KEY } from './usage-promotions';

export type StaleFlagReason =
  | 'expired'
  | 'fully_rolled_out'
  | 'killed_and_forgotten'
  | 'no_declared_reader'
  | 'version_disable_left_in_place';

export interface StaleFlag {
  key: string;
  reason: StaleFlagReason;
  ageDays: number;
  updatedAt: string;
  expiresAt: string | null;
  killSwitch: boolean;
}

const DAY_MS = 86_400_000;

// Switches an operator leaves on for good. One of these serving `on` to everyone
// is its working state, not a finished rollout. Archiving one whose absence reads
// off would close what it opened, and archiving the Council flag drops the
// overrides on it.
const STANDING_SWITCH_KEYS: ReadonlySet<string> = new Set([
  BILLING_UPGRADES_OPEN_FLAG_KEY,
  USAGE_PROMOTIONS_FLAG_KEY,
  GUEST_CHAT_FLAG_KEY,
  ...Object.values(ADS_FLAG_KEYS),
  COUNCIL_RELEASE_FLAG_KEY,
]);

function ageDays(updatedAt: string, nowMs: number): number {
  return Math.max(0, Math.floor((nowMs - Date.parse(updatedAt)) / DAY_MS));
}

function reasonFor(
  definition: FlagDefinition,
  nowMs: number,
  thresholdMs: number,
): StaleFlagReason | null {
  if (definition.expiresAt !== null && Date.parse(definition.expiresAt) <= nowMs) return 'expired';
  const idleMs = nowMs - Date.parse(definition.updatedAt);
  if (idleMs < thresholdMs) return null;
  if (isUnreadFlagKey(definition.key)) return 'no_declared_reader';
  if (definition.killSwitch) return 'killed_and_forgotten';
  if (holdsVersionsOff(definition)) return 'version_disable_left_in_place';
  if (definition.rules.length === 0 && definition.defaultVariant !== FLAG_OFF_VARIANT) {
    return STANDING_SWITCH_KEYS.has(definition.key) ? null : 'fully_rolled_out';
  }
  return null;
}

// A range closed during an incident and never lifted. Those builds are still
// being refused, months after whoever closed them stopped watching.
function holdsVersionsOff(definition: FlagDefinition): boolean {
  return definition.rules.some(
    (rule) => rule.variant === FLAG_OFF_VARIANT && rule.conditions.clientVersion !== undefined,
  );
}

// A flag is stale when it has stopped deciding anything: its window closed, it
// serves one answer to everyone, no reader spells it, or it is a forgotten kill.
export function findStaleFlags(
  definitions: readonly FlagDefinition[],
  nowMs: number = Date.now(),
  config: FeatureFlagConfig = readFeatureFlagConfig(),
): StaleFlag[] {
  const thresholdMs = staleAfterMs(config);
  const stale: StaleFlag[] = [];
  for (const definition of definitions) {
    if (definition.archivedAt !== null) continue;
    const reason = reasonFor(definition, nowMs, thresholdMs);
    if (!reason) continue;
    stale.push({
      key: definition.key,
      reason,
      ageDays: ageDays(definition.updatedAt, nowMs),
      updatedAt: definition.updatedAt,
      expiresAt: definition.expiresAt,
      killSwitch: definition.killSwitch,
    });
  }
  return stale;
}

// Which stale flags a cleanup run may archive without a human deciding. Nothing
// that is currently holding something off is in it, whether it holds off
// everybody or one range of builds: archiving either re-enables what it closed.
export function archivableStaleFlags(
  stale: readonly StaleFlag[],
  config: FeatureFlagConfig = readFeatureFlagConfig(),
): StaleFlag[] {
  return stale
    .filter(
      (flag) =>
        !flag.killSwitch &&
        flag.reason !== 'version_disable_left_in_place' &&
        // Its absence reads released, so archiving an expired one could open what it closed.
        flag.key !== COUNCIL_RELEASE_FLAG_KEY &&
        !isPlatformLeverKey(flag.key) &&
        !isRouteOverrideFlagKey(flag.key),
    )
    .slice(0, config.staleCleanupBatch);
}
