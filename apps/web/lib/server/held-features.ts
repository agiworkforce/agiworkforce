import 'server-only';

import { createError } from '@/lib/errors';

/**
 * Built, and closed in production only because the key that seals their secrets was missing. That
 * key arrived with the connectors (D-2027-01-02-01), so each is held here by name until the change
 * that records it working in a real installation takes it off.
 */
const HELD_FEATURES = {
  'agi-in-slack': 'AGI in Slack is not available yet.',
  'audit-streaming': 'Audit streaming is not available yet.',
  'developer-webhooks': 'Webhooks are not available yet.',
} as const;

export type HeldFeature = keyof typeof HELD_FEATURES;

export function isFeatureHeld(feature: HeldFeature): boolean {
  return feature in HELD_FEATURES;
}

export function assertFeatureOpen(feature: HeldFeature): void {
  if (isFeatureHeld(feature)) throw createError.capabilityUnavailable(HELD_FEATURES[feature]);
}
