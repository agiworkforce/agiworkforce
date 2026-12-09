/**
 * What a console proof is bound to, one string per consequence. The server asks for
 * the proof with the string and the page sends it with the same string, so a proof
 * given for one target, amount or action is refused for another. Both sides build
 * the string here, so the two cannot drift.
 */

/** One flag override: the flag, whose override, and who it names. */
/** A mandatory restriction names the subject it holds or reopens. */
export function mandatoryRestrictionResource(kind: string, id: string): string {
  return `restriction|${kind}|${id}`;
}

/** A break-glass request names the workspace it opens. */
export function supportAccessRequestResource(organizationId: string): string {
  return `support-access-request|${organizationId}`;
}

/** An approval names the one grant it opens. */
export function supportAccessApproveResource(grantId: string): string {
  return `support-access-approve|${grantId}`;
}

export function flagOverrideResource(
  key: string,
  subject: 'user' | 'workspace' | string,
  subjectId: string,
): string {
  return `${key}|${subject}|${subjectId}`;
}

/** A credit grant is bound to the account and the amount, in micro-dollars. */
export function creditGrantResource(userId: string, amountMicrousd: number): string {
  return `credit-grant|${userId}|${amountMicrousd}`;
}

export function usageResetResource(userId: string): string {
  return `reset-usage|${userId}`;
}

export function grantBankedResetResource(
  userId: string,
  promotionId: string,
  count: number,
): string {
  return `grant-banked-reset|${userId}|${promotionId}|${count}`;
}

export function spendBankedResetResource(userId: string): string {
  return `use-banked-reset|${userId}`;
}

/** A new upgrade code has no id yet, so its proof is bound to what the code will allow. */
export function upgradeCodeIssueResource(input: {
  code?: string | null | undefined;
  maxRedemptions: number;
  expiresAt?: string | null | undefined;
}): string {
  const code = input.code?.trim().toUpperCase() ?? '';
  const parsed = input.expiresAt ? Date.parse(input.expiresAt) : null;
  // An expiry that is not a timestamp is refused by the schema; the proof just keeps its text.
  const expires = !input.expiresAt
    ? ''
    : parsed === null || Number.isNaN(parsed)
      ? input.expiresAt
      : new Date(parsed).toISOString();
  return `upgrade-code-issue|${code}|${input.maxRedemptions}|${expires}`;
}

/**
 * A registry setting change is bound to the setting and the value it will hold, so a
 * proof given for one value is refused for another. A rollback names the value it
 * restores, or `default` when it clears the stored value.
 */
export function settingChangeResource(
  key: string,
  action: 'set' | 'rollback',
  valueJson: string,
): string {
  return `setting|${key}|${action}|${valueJson}`;
}

/** Suspend, ban or restore one account: the proof names the change and the account. */
export function accountStatusResource(action: string, targetUserId: string): string {
  return `account-status|${action}|${targetUserId}`;
}
