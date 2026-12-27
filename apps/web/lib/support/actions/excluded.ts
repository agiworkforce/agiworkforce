/**
 * What the assistant never does for a customer (D-2026-12-13-06). Cancelling at
 * the period end, resuming and filing a refund are not here: the assistant
 * offers them inside a support conversation as cards that show the effective
 * date, the amount and the consequence, computed on the server, and they run
 * only when the customer confirms (`conversation-actions.ts`). Changing a plan
 * stays here: the assistant previews it and links to checkout or billing
 * settings, where the customer completes it.
 */
export type ExcludedSupportActionId =
  'delete_account' | 'change_plan' | 'remove_member' | 'transfer_ownership';

export interface ExcludedSupportAction {
  id: ExcludedSupportActionId;
  reason: string;
  control: { label: string; href: string };
}

export const EXCLUDED_SUPPORT_ACTIONS: Readonly<
  Record<ExcludedSupportActionId, ExcludedSupportAction>
> = Object.freeze({
  delete_account: Object.freeze({
    id: 'delete_account',
    reason:
      'Deleting an account is permanent and cannot be undone, so a support assistant will not do it for you. You do it yourself from account settings.',
    control: { label: 'Account settings', href: '/settings/account' },
  }),
  change_plan: Object.freeze({
    id: 'change_plan',
    reason:
      'Changing a plan changes what you pay, so you make the change yourself in checkout or billing settings, where the exact price and date are shown. The assistant can show what a change would mean and link you there.',
    control: { label: 'Plans and pricing', href: '/pricing' },
  }),
  remove_member: Object.freeze({
    id: 'remove_member',
    reason:
      'Removing a member takes away another person’s access. A support assistant will not act on someone else’s account, an owner or admin does it in workspace settings.',
    control: { label: 'Team members', href: '/settings/team' },
  }),
  transfer_ownership: Object.freeze({
    id: 'transfer_ownership',
    reason:
      'Ownership transfer is irreversible from the assistant’s side and affects billing and access for everyone in the organization.',
    control: { label: 'Workspace settings', href: '/settings/team' },
  }),
}) as Readonly<Record<ExcludedSupportActionId, ExcludedSupportAction>>;

export const EXCLUDED_SUPPORT_ACTION_IDS: readonly ExcludedSupportActionId[] = Object.freeze(
  Object.keys(EXCLUDED_SUPPORT_ACTIONS) as ExcludedSupportActionId[],
);

export function isExcludedSupportAction(id: string): id is ExcludedSupportActionId {
  return Object.prototype.hasOwnProperty.call(EXCLUDED_SUPPORT_ACTIONS, id);
}
