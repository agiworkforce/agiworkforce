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

/**
 * A decision on an agent's change names the approval, what was decided and the commit the
 * person was shown, so a proof for one commit never lets a later one through.
 */
export function improvementApprovalResource(
  approvalId: string,
  decision: 'approved' | 'rejected',
  headSha: string | null,
): string {
  return `improvement-approval|${approvalId}|${decision}|${headSha ?? 'no-commit'}`;
}

/**
 * A change to an AI employee names it and a digest of every value it will hold. The digest
 * keeps the string inside the length a proof may have, whatever the instructions' length.
 * Runs in the browser and on the server (Web Crypto in both).
 */
export async function improvementAgentResource(
  key: string,
  change: {
    expectedVersion: number;
    enabled?: boolean | undefined;
    modelTier?: string | undefined;
    instructions?: string | undefined;
    dailyBudgetMicrousd?: number | undefined;
  },
): Promise<string> {
  const values = JSON.stringify([
    change.expectedVersion,
    change.enabled ?? null,
    change.modelTier?.trim() ?? null,
    change.instructions?.trim() ?? null,
    change.dailyBudgetMicrousd ?? null,
  ]);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(values));
  const hex = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0'));
  return `improvement-agent|${key}|${hex.join('')}`;
}

/** Letting agents back into an area where they were stopped. */
export function improvementAreaResource(area: string): string {
  return `improvement-area|${area.trim()}|resume`;
}
