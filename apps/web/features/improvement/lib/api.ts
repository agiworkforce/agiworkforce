import {
  IMPROVEMENT_ADMIN_PATH,
  type ImprovementAgentChange,
  type ImprovementAgentView,
  type ImprovementIssueChange,
  type ImprovementIssueKind,
  type ImprovementReportChange,
  type ImprovementTaskChange,
} from '@agiworkforce/cloud-contracts/improvement';

import { sendWithStepUp } from '@/features/admin/components/staff-admin-request';
import {
  improvementAgentResource,
  improvementApprovalResource,
  improvementAreaResource,
} from '@/features/admin/lib/step-up-resources';
import { adminWrite } from '@/features/admin/services/founder-console-client';
import type { UseStepUp } from '@/features/settings/hooks/useStepUp';
import type {
  AgentListPage,
  ApprovalListPage,
  AreaListPage,
  ConsoleIssueDetail,
  ConsoleOverview,
  IssueListPage,
  IssueListQuery,
  ReportListPage,
  ReportListQuery,
  TaskListPage,
  TaskListQuery,
} from '@/lib/improvement/console/contract';
import { requestJson } from '@/shared/utils/request-json';

type Filters = Readonly<Record<string, string | undefined>>;

function url(path: string, filters: Filters = {}): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) if (value) params.set(key, value);
  const search = params.toString();
  return `${IMPROVEMENT_ADMIN_PATH}${path}${search ? `?${search}` : ''}`;
}

export const fetchOverview = () => requestJson<ConsoleOverview>(url(''));
export const fetchIssues = (query: Partial<IssueListQuery>) =>
  requestJson<IssueListPage>(url('/issues', query));
export const fetchIssue = (issueId: string) =>
  requestJson<ConsoleIssueDetail>(url(`/issues/${encodeURIComponent(issueId)}`));
export const fetchReports = (query: Partial<ReportListQuery>) =>
  requestJson<ReportListPage>(url('/reports', query));
export const fetchTasks = (query: Partial<TaskListQuery>) =>
  requestJson<TaskListPage>(url('/tasks', query));
export const fetchApprovals = () => requestJson<ApprovalListPage>(url('/approvals'));
export const fetchAgents = () => requestJson<AgentListPage>(url('/agents'));
export const fetchAreas = () => requestJson<AreaListPage>(url('/areas'));

/** The problem a person names by its number, or null when there is none. */
export async function findIssue(
  reference: string,
): Promise<{ id: string; ref: string; title: string; kind: ImprovementIssueKind } | null> {
  const page = await fetchIssues({ q: reference.trim(), group: 'all' });
  const found = page.issues[0];
  return found && page.issues.length === 1 ? found : null;
}

export const changeIssue = (issueId: string, change: ImprovementIssueChange) =>
  adminWrite<ConsoleIssueDetail>(url(`/issues/${encodeURIComponent(issueId)}`), 'PATCH', change);

export const changeReport = (reportId: string, change: ImprovementReportChange) =>
  adminWrite<unknown>(url(`/reports/${encodeURIComponent(reportId)}`), 'PATCH', change);

export const changeTask = (taskId: string, change: ImprovementTaskChange) =>
  adminWrite<unknown>(url(`/tasks/${encodeURIComponent(taskId)}`), 'POST', change);

export function decideApproval(
  withStepUp: UseStepUp['withStepUp'],
  approvalId: string,
  body: { decision: 'approved' | 'rejected'; headSha: string | null; note: string },
): Promise<ApprovalListPage> {
  return sendWithStepUp(
    withStepUp,
    url(`/approvals/${encodeURIComponent(approvalId)}`),
    'POST',
    body,
    improvementApprovalResource(approvalId, body.decision, body.headSha),
    'The decision was not saved.',
  );
}

export async function changeAgent(
  withStepUp: UseStepUp['withStepUp'],
  key: string,
  change: ImprovementAgentChange,
): Promise<ImprovementAgentView> {
  return sendWithStepUp(
    withStepUp,
    url(`/agents/${encodeURIComponent(key)}`),
    'PATCH',
    change,
    await improvementAgentResource(key, change),
    'The change was not saved.',
  );
}

export function resumeArea(
  withStepUp: UseStepUp['withStepUp'],
  area: string,
): Promise<AreaListPage> {
  return sendWithStepUp(
    withStepUp,
    url(`/areas/${encodeURIComponent(area)}`),
    'POST',
    { action: 'resume' },
    improvementAreaResource(area),
    'Agents were not let back in.',
  );
}

export const pauseArea = (area: string, reason: string) =>
  adminWrite<AreaListPage>(url(`/areas/${encodeURIComponent(area)}`), 'POST', {
    action: 'pause',
    reason,
  });
