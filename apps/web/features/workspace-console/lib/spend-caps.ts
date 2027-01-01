import { formatCredits } from '@agiworkforce/types';

/**
 * A workspace has a cap in Policy and a limit in Usage. The policy cap always refuses requests; the
 * limit does so only when it is set to block, and then the lower of the two comes first
 * (`organization_spend_ceiling_microusd`). Each page says what the other holds.
 */
export interface WorkspaceSpendCaps {
  /** Policy > Monthly spend cap, in credits. */
  policyCapCredits: number | null;
  /** Usage > Monthly spend limit, in credits. */
  limitCredits: number | null;
  limitBlocks: boolean;
}

/** For the Usage page: what Policy holds, and which of the two stops work. */
export function policyCapSentence(caps: WorkspaceSpendCaps): string {
  const { policyCapCredits, limitCredits, limitBlocks } = caps;
  if (policyCapCredits === null) return 'Policy sets no monthly cap.';
  const cap = `Policy also caps the month at ${formatCredits(policyCapCredits)}`;
  if (limitCredits === null || !limitBlocks) return `${cap}, and that cap stops work.`;
  return limitCredits < policyCapCredits
    ? `${cap}. This limit is lower, so it stops work first.`
    : `${cap}, so that cap stops work first.`;
}

/** For the Policy page: what the cap does, what Usage holds, and which of the two stops work. */
export function policyCapDescription(
  caps: WorkspaceSpendCaps & {
    /** False while the limit cannot be read; the cap then speaks for itself. */
    limitKnown: boolean;
  },
): string {
  const { policyCapCredits, limitCredits, limitBlocks, limitKnown } = caps;
  const limit = limitCredits === null ? null : formatCredits(limitCredits);
  if (policyCapCredits === null) {
    if (!limitKnown) return 'No cap. Policy does not limit cloud use.';
    if (limit === null) return 'No cap. Usage sets no limit either.';
    return limitBlocks
      ? `No cap here. The limit in Usage stops cloud use at ${limit} a month.`
      : `No cap. The limit in Usage is ${limit} and only sends notices.`;
  }
  const cap = `Cloud use stops once this workspace passes ${formatCredits(policyCapCredits)} a month.`;
  if (!limitKnown) return cap;
  if (limitCredits === null) return `${cap} Usage sets no limit.`;
  if (!limitBlocks) return `${cap} The limit in Usage is ${limit} and only sends notices.`;
  return limitCredits < policyCapCredits
    ? `${cap} The limit in Usage is lower, ${limit}, so it stops work first.`
    : `${cap} The limit in Usage is ${limit}, so this cap stops work first.`;
}
