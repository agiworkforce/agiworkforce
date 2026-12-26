import 'server-only';

import type {
  ImprovementReportChange,
  ImprovementReportState,
} from '@agiworkforce/cloud-contracts/improvement';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';

import type { HoldsCapability } from '@/lib/improvement/capability';
import {
  leaveAsIs,
  moveReport,
  retryReport,
  skipReport,
  splitReport,
} from '@/lib/improvement/intake';
import type { IssueActor } from '@/lib/improvement/issue-service';

export interface ReportPlace {
  state: ImprovementReportState;
  issueId: string | null;
}

export class ImprovementReportNotFoundError extends Error {
  constructor(readonly reportId: string) {
    super('No such report');
    this.name = 'ImprovementReportNotFoundError';
  }
}

async function readPlace(tx: DatabaseAdapter, reportId: string): Promise<ReportPlace> {
  const [row] = await tx.query<{ state: ImprovementReportState; issue_id: string | null }>(
    'select state, issue_id from public.improvement_reports where id = $1::uuid',
    [reportId],
  );
  if (!row) throw new ImprovementReportNotFoundError(reportId);
  return { state: row.state, issueId: row.issue_id };
}

/** Corrects how one report was sorted, and says where it was and where it is now. */
export async function changeReport(
  tx: DatabaseAdapter,
  input: {
    reportId: string;
    change: ImprovementReportChange;
    actorUserId: string;
    holds: HoldsCapability;
  },
): Promise<{ before: ReportPlace; after: ReportPlace }> {
  const { reportId, change, holds } = input;
  const actor: IssueActor = { kind: 'staff', id: input.actorUserId };
  const before = await readPlace(tx, reportId);
  switch (change.action) {
    case 'move':
      await moveReport(tx, { reportId, issueId: change.issueId, actor, holds });
      break;
    case 'split':
      await splitReport(tx, { reportId, actor, holds });
      break;
    case 'retry':
      await retryReport(tx, { reportId, actor, holds });
      break;
    case 'skip':
      await skipReport(tx, { reportId, actor, holds });
      break;
    case 'leave_as_is':
      await leaveAsIs(tx, { reportId, actor });
      break;
  }
  return { before, after: await readPlace(tx, reportId) };
}
