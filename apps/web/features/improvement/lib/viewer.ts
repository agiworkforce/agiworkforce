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
