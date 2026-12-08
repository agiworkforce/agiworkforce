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

/** Plans, upgrade access, store test purchases and usage promotions: each has its own control. */
// Not exported or named *_FLAG_PREFIX: check:feature-flags would then treat every 'billing.' string
// (permissions, audit events) as a hand-spelled flag key.
const BILLING_GATE_KEY_START = 'billing.';

const OWNED_PREFIXES = [
  BILLING_GATE_KEY_START,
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
