import 'server-only';

import type {
  ImprovementCustomerStatus,
  ReportedProblem,
} from '@agiworkforce/cloud-contracts/improvement';
import { z } from 'zod';

import { listReportedProblems } from '@/lib/improvement/reporter';
import {
  SUPPORT_TOOL_MAX_ROWS,
  type SupportToolContext,
  type SupportToolDefinition,
  type SupportToolOutcome,
  type SupportToolRow,
} from '../types';
import { requireAccount } from './subject-account';

const NoInputSchema = z.object({}).strict();
type NoInput = z.infer<typeof NoInputSchema>;

/** What each status means, so a reply repeats a fact instead of reading one into a word. */
const MEANING: Readonly<Record<ImprovementCustomerStatus, string>> = {
  received: 'The report arrived. Nobody has confirmed a cause yet.',
  investigating: 'The problem is known and being investigated.',
  fix_in_progress: 'The cause is known and a change is being made.',
  fix_waiting_for_release: 'A change is made and waits for a release of this app.',
  fix_released: 'The team recorded a change for it as released and is watching it.',
  fixed: 'The team recorded the problem as solved.',
  closed:
    'The team closed the report. No released change is on record for it, so it is not known to be fixed.',
  not_planned: 'The team looked at it and does not plan to change it.',
};

/** What more is known when a build with the change was seen live on the app they reported from. */
const MEANING_ONCE_RELEASED: Partial<Record<ImprovementCustomerStatus, string>> = {
  fix_released: 'A change is released for this app and is being watched.',
  fixed: 'A change is released for this app and the problem has not come back.',
};

function meaningOf(problem: Pick<ReportedProblem, 'status' | 'releasedVersion'>): string {
  return (
    (problem.releasedVersion !== null && MEANING_ONCE_RELEASED[problem.status]) ||
    MEANING[problem.status]
  );
}

export const problemsStatusTool: SupportToolDefinition<NoInput> = {
  name: 'problems.status',
  kind: 'read',
  description:
    "The problems this customer reported from their account and where each stands: received, investigating, fix_in_progress, fix_waiting_for_release, fix_released, fixed, closed (with no fix on record) or not_planned, with the version that holds a released fix. Only their own reports, never another person's. Use for 'is my bug fixed' and for a problem they may have reported before. Never say something is fixed unless a row says fix_released or fixed.",
  input: NoInputSchema,
  needsAccount: true,
  async run(context: SupportToolContext): Promise<SupportToolOutcome> {
    const problems = await listReportedProblems(context.db, requireAccount(context));
    const rows: SupportToolRow[] = problems.slice(0, SUPPORT_TOOL_MAX_ROWS).map((problem) => ({
      problem: problem.subject,
      app: problem.surface,
      reported_on: problem.reportedAt.slice(0, 10),
      status: problem.status,
      meaning: meaningOf(problem),
      released_in_version: problem.releasedVersion,
    }));
    return {
      status: 'succeeded',
      summary:
        rows.length === 0
          ? 'Read the reported problems: this account has reported none.'
          : `Read the reported problems: ${problems.length} from this account.`,
      findings: {
        reported: problems.length,
        problems: rows,
        ...(problems.some((problem) => problem.mayReportStillHappening)
          ? { say_it_still_happens_at: 'Settings, Help' }
          : {}),
      },
    };
  },
};
