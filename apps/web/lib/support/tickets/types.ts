import type {
  EscalationPageOutcome,
  EscalationSeverity,
  EscalationTracker,
} from '@agiworkforce/cloud-contracts/support';

export interface CreateEscalationInput {
  ticketId: string;
  referenceId: string;
  severity: EscalationSeverity;
  summary: string;
  escalatedByUserId: string;
  tracker: EscalationTracker;
  pagedAt: string | null;
  pageOutcome: EscalationPageOutcome | null;
  responders: readonly string[];
}
