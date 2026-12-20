import { REFUND_POLICY_DEFAULTS, type RefundPolicy } from '@/lib/billing/refund-requests';

/**
 * The settings registry as the refund engine reads it, for unit tests: the
 * registry's declared defaults unless a test sets `refundPolicySettings.policy`,
 * and `null` (the store could not be read) when it sets `unreadable`.
 */
export const refundPolicySettings: { policy: RefundPolicy; unreadable: boolean } = {
  policy: { ...REFUND_POLICY_DEFAULTS },
  unreadable: false,
};

export function resetRefundPolicySettings(): void {
  refundPolicySettings.policy = { ...REFUND_POLICY_DEFAULTS };
  refundPolicySettings.unreadable = false;
}

const KEYS: Readonly<Record<string, keyof RefundPolicy>> = {
  REFUND_UNUSED_WINDOW_DAYS: 'unusedWindowDays',
  REFUND_DISCRETIONARY_PER_ACCOUNT: 'discretionaryPerAccount',
  REFUND_AUTO_CEILING_MICROUSD: 'autoCeilingMicrousd',
};

export async function readRefundPolicySettingStrict(
  key: string,
): Promise<{ value: number } | null> {
  if (refundPolicySettings.unreadable) return null;
  const field = KEYS[key];
  if (!field) throw new Error(`Unexpected setting read in a refund test: ${key}`);
  return { value: refundPolicySettings.policy[field] };
}
