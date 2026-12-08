import { DECISION_FLAG_PREFIX } from './decision-flags';
import {
  CAPABILITY_FLAG_PREFIX,
  MODEL_FLAG_PREFIX,
  PROVIDER_FLAG_PREFIX,
  ROUTE_FLAG_PREFIX,
  TENANT_LOCKDOWN_FLAG_KEY,
} from './kill-switches';
import { PLATFORM_LEVER_PREFIX } from './platform-lever-key';
import { ROLLOUT_FLAG_PREFIX } from './rollout-rings';
import { ROUTING_FLAG_PREFIX } from './routing-flags';

/**
 * Plans, upgrade access, store test purchases and usage promotions: each has its own control.
 * Deliberately not exported and not named `*_FLAG_PREFIX`: the flag-key guard reads every such
 * constant as a reserved prefix, and `billing.` also begins rate-limit and capability names.
 */
const BILLING_OWNED_PREFIX = 'billing.';

const OWNED_PREFIXES = [
  BILLING_OWNED_PREFIX,
  PLATFORM_LEVER_PREFIX,
  ROUTING_FLAG_PREFIX,
  ROLLOUT_FLAG_PREFIX,
  DECISION_FLAG_PREFIX,
  CAPABILITY_FLAG_PREFIX,
  MODEL_FLAG_PREFIX,
  PROVIDER_FLAG_PREFIX,
  ROUTE_FLAG_PREFIX,
] as const;

/**
 * Whether a flag is changed from a control of its own, with its own capability, typed
 * phrase, limit or pin (the billing gates, the platform levers, routing and model
 * rollout, the kill switches). The generic flag routes let a staff role holding
 * `flags.manage` change an ordinary flag; they do not let it reach one of these,
 * which would be a way around the control that owns it. The CEO is not limited.
 */
export function isFlagOwnedByAnotherControl(key: string): boolean {
  return (
    key === TENANT_LOCKDOWN_FLAG_KEY || OWNED_PREFIXES.some((prefix) => key.startsWith(prefix))
  );
}
