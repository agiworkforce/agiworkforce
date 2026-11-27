import { isAccountWideUsageFeature } from '@agiworkforce/types';
import type { PaywallSlot } from '@/features/chat/types/message-metadata';

/**
 * A refusal that blocks the account rather than the turn that hit it. Same
 * shape as the inline card's slot, so the composer banner and the recovery
 * handler read the fields they already read; only the lifetime differs.
 */
export type AccountUsageBlock = PaywallSlot;

/**
 * Capacity the account has spent, as opposed to something about this request.
 * `token_cap` and `rolling_capacity` are the two the plan owns; a block that
 * suggests a standard model, or that a retry can clear, is answerable by
 * changing the next send and stays an inline card on the turn that caused it.
 */
export function isAccountWideUsageBlock(slot: PaywallSlot): boolean {
  if (slot.freeCapacity) return false;
  if (slot.suggestStandardModel === true) return false;
  return isAccountWideUsageFeature(slot.feature);
}

/**
 * A block the person clears outside the chat (a billing page, support), so
 * the composer stays open for the send that proves it cleared, and no model
 * switch can answer it.
 */
export function blockRecoversOutsideChat(slot: PaywallSlot): boolean {
  return slot.recoveryAction === 'manage_billing' || slot.recoveryAction === 'contact_support';
}

export function accountUsageBlockEqual(
  left: AccountUsageBlock | null,
  right: AccountUsageBlock | null,
): boolean {
  if (left === right) return true;
  if (!left || !right) return false;
  return (
    left.feature === right.feature &&
    left.requiredTier === right.requiredTier &&
    left.reason === right.reason &&
    left.recoveryAction === right.recoveryAction &&
    left.resetAt === right.resetAt &&
    left.showUpgradeCta === right.showUpgradeCta &&
    left.showResetTime === right.showResetTime
  );
}
