import type { ImprovementIssueKind } from '@agiworkforce/cloud-contracts/improvement';
import { isHighRiskKind } from '@agiworkforce/cloud-contracts/improvement-risk';

/**
 * What the person looking may do and where their other pages are, resolved on the server.
 * It decides only what is drawn; every route checks the capability again.
 */
export interface ImprovementViewer {
  userId: string;
  mayReadReports: boolean;
  mayTriage: boolean;
  mayEngineer: boolean;
  mayApprove: boolean;
  mayApproveHigh: boolean;
  mayConfigure: boolean;
  /** Their own console page. */
  homeHref: string;
  /** Where the engine's switch is, for somebody who may use it. */
  switchHref: string | null;
  settingsHref: string | null;
  feedbackHref: string | null;
}

/** Whether a problem or a report of it may end, or go on as another kind, by this person's hand. */
export function mayLeave(
  viewer: ImprovementViewer,
  from: ImprovementIssueKind | null,
  to: ImprovementIssueKind | null,
): boolean {
  if (from === null || !isHighRiskKind(from) || viewer.mayApproveHigh) return true;
  return to !== null && isHighRiskKind(to);
}
