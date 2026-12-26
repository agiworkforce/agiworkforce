import {
  REPORTED_PROBLEMS_PATH,
  type ImprovementCustomerStatus,
  type ReportedProblem,
} from '@agiworkforce/cloud-contracts/improvement';

import { addCsrfHeaders, clearCsrfToken } from '@/lib/client/csrf';
import { isCsrfRejection } from '@/lib/client/csrf-rejection';

export const REPORTED_PROBLEM_STATUS_LABEL: Readonly<Record<ImprovementCustomerStatus, string>> = {
  received: 'Received',
  investigating: 'Being investigated',
  fix_in_progress: 'Fix in progress',
  fix_waiting_for_release: 'Fix waiting for a release',
  fix_released: 'Fix released',
  fixed: 'Fixed',
  closed: 'Closed',
  not_planned: 'Not planned',
};

/** The caller's reports, or null when they could not be read. */
export async function fetchReportedProblems(
  signal?: AbortSignal,
): Promise<ReportedProblem[] | null> {
  try {
    const response = await fetch(REPORTED_PROBLEMS_PATH, {
      headers: { Accept: 'application/json' },
      ...(signal ? { signal } : {}),
    });
    if (!response.ok) return null;
    const body = (await response.json()) as { problems?: unknown };
    return Array.isArray(body.problems) ? (body.problems as ReportedProblem[]) : null;
  } catch {
    return null;
  }
}

/** Whether the server took it, and the problem as it stands now. */
export async function sayStillHappens(
  reportId: string,
): Promise<{ sent: boolean; problem: ReportedProblem | null }> {
  const send = async () =>
    fetch(`${REPORTED_PROBLEMS_PATH}/${encodeURIComponent(reportId)}/still-happens`, {
      method: 'POST',
      headers: await addCsrfHeaders({ Accept: 'application/json' }),
    });
  try {
    let response = await send();
    if (await isCsrfRejection(response)) {
      clearCsrfToken();
      response = await send();
    }
    if (!response.ok) return { sent: false, problem: null };
    const body = (await response.json()) as { problem?: ReportedProblem | null };
    return { sent: true, problem: body.problem ?? null };
  } catch {
    return { sent: false, problem: null };
  }
}
