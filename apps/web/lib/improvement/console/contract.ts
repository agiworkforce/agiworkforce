import {
  IMPROVEMENT_CLOSED_STATUSES,
  IMPROVEMENT_ISSUE_KINDS,
  IMPROVEMENT_ISSUE_STATUSES,
  IMPROVEMENT_REPORT_ORIGINS,
  IMPROVEMENT_SEVERITIES,
  IMPROVEMENT_SURFACES,
  IMPROVEMENT_TASK_KINDS,
  IMPROVEMENT_VERDICTS,
  type ImprovementAgentView,
  type ImprovementApprovalView,
  type ImprovementDeploymentView,
  type ImprovementIssueDetail,
  type ImprovementIssueEventView,
  type ImprovementIssueRow,
  type ImprovementIssueStatus,
  type ImprovementOverview,
  type ImprovementReportView,
  type ImprovementTaskView,
} from '@agiworkforce/cloud-contracts/improvement';
import { z } from 'zod';

/**
 * What the improvement console asks for and gets back, beyond the shared contract: the
 * list filters, and the shared views with a person's name beside their id. Read by the
 * routes and by the page, so it imports nothing that runs only on the server.
 */

/** The ways to read the list of problems, each a set of statuses. */
export const ISSUE_GROUPS = ['open', 'looking', 'fixing', 'releasing', 'finished', 'all'] as const;
export type IssueGroup = (typeof ISSUE_GROUPS)[number];

const LOOKING = [
  'new',
  'awaiting_investigation',
  'investigating',
  'confirmed',
  'awaiting_reproduction',
  'reopened',
] as const satisfies readonly ImprovementIssueStatus[];

const FIXING = [
  'ready_for_engineering',
  'in_progress',
  'awaiting_verification',
  'pull_request_open',
  'awaiting_approval',
] as const satisfies readonly ImprovementIssueStatus[];

const RELEASING = [
  'merged',
  'awaiting_deployment',
  'deployed',
  'monitoring',
] as const satisfies readonly ImprovementIssueStatus[];

export const ISSUE_GROUP_STATUSES: Readonly<Record<IssueGroup, readonly ImprovementIssueStatus[]>> =
  {
    open: [...LOOKING, ...FIXING, ...RELEASING],
    looking: LOOKING,
    fixing: FIXING,
    releasing: RELEASING,
    finished: IMPROVEMENT_CLOSED_STATUSES,
    all: IMPROVEMENT_ISSUE_STATUSES,
  };

/**
 * Statuses a person may set by hand. The others say what an agent, a pull request or a
 * release did, so only the work itself moves a problem there.
 */
export const STAFF_SETTABLE_STATUSES = [
  'awaiting_investigation',
  'investigating',
  'confirmed',
  'awaiting_reproduction',
  'ready_for_engineering',
  'already_resolved',
  'not_planned',
  'reopened',
] as const satisfies readonly ImprovementIssueStatus[];

export function mayStaffSetStatus(status: ImprovementIssueStatus): boolean {
  return (STAFF_SETTABLE_STATUSES as readonly string[]).includes(status);
}

/** Statuses after which no engineering work on the problem makes sense. */
export function endsWork(status: ImprovementIssueStatus): boolean {
  return (IMPROVEMENT_CLOSED_STATUSES as readonly string[]).includes(status);
}

const CursorSchema = z.string().max(600).optional();

export const IssueListQuerySchema = z
  .object({
    group: z.enum(ISSUE_GROUPS).default('open'),
    q: z.string().trim().max(200).optional(),
    status: z.enum(IMPROVEMENT_ISSUE_STATUSES).optional(),
    kind: z.enum(IMPROVEMENT_ISSUE_KINDS).optional(),
    surface: z.enum(IMPROVEMENT_SURFACES).optional(),
    severity: z.enum(IMPROVEMENT_SEVERITIES).optional(),
    cursor: CursorSchema,
  })
  .strict();
export type IssueListQuery = z.infer<typeof IssueListQuerySchema>;

/**
 * `needs_person` is what the analyst could not place: it failed, asked for more
 * information, or found too little to say.
 */
export const REPORT_GROUPS = ['all', 'needs_person', 'waiting', 'sorted', 'skipped'] as const;
export type ReportGroup = (typeof REPORT_GROUPS)[number];

export const ReportListQuerySchema = z
  .object({
    group: z.enum(REPORT_GROUPS).default('all'),
    surface: z.enum(IMPROVEMENT_SURFACES).optional(),
    verdict: z.enum(IMPROVEMENT_VERDICTS).optional(),
    origin: z.enum(IMPROVEMENT_REPORT_ORIGINS).optional(),
    issueId: z.string().uuid().optional(),
    cursor: CursorSchema,
  })
  .strict();
export type ReportListQuery = z.infer<typeof ReportListQuerySchema>;

export const TASK_GROUPS = ['active', 'stopped', 'finished', 'all'] as const;
export type TaskGroup = (typeof TASK_GROUPS)[number];

export const TaskListQuerySchema = z
  .object({
    group: z.enum(TASK_GROUPS).default('all'),
    kind: z.enum(IMPROVEMENT_TASK_KINDS).optional(),
    cursor: CursorSchema,
  })
  .strict();
export type TaskListQuery = z.infer<typeof TaskListQuerySchema>;

export const AreaChangeSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('resume') }).strict(),
  z.object({ action: z.literal('pause'), reason: z.string().trim().min(3).max(600) }).strict(),
]);
export type AreaChange = z.infer<typeof AreaChangeSchema>;

export const AreaNameSchema = z.string().trim().min(1).max(80);

export interface ConsoleIssueRow extends ImprovementIssueRow {
  assigneeName: string | null;
}

export interface IssueListPage {
  issues: ConsoleIssueRow[];
  nextCursor: string | null;
  /** How many problems each group holds under the same search and filters. */
  counts: Record<IssueGroup, number>;
}

export interface ConsoleIssueEvent extends ImprovementIssueEventView {
  actorName: string | null;
}

export interface ConsoleIssueDetail extends ImprovementIssueDetail {
  assigneeName: string | null;
  events: ConsoleIssueEvent[];
}

/** The report in the person's own words, for staff who may read feedback. */
export interface ReportSource {
  subject: string | null;
  message: string;
  writtenAt: string;
}

export interface ConsoleReportView extends ImprovementReportView {
  source: ReportSource | null;
}

export interface ReportListPage {
  reports: ConsoleReportView[];
  nextCursor: string | null;
  counts: Record<ReportGroup, number>;
  /**
   * Stored reports the analyst has not taken yet, so no row describes them. Counted for the
   * whole list only; under a filter it is 0, because nothing has sorted them.
   */
  notTaken: number;
}

export interface TaskListPage {
  tasks: ImprovementTaskView[];
  nextCursor: string | null;
  counts: Record<TaskGroup, number>;
}

export interface ApprovalListPage {
  pending: ImprovementApprovalView[];
  decided: ImprovementApprovalView[];
  deployments: ImprovementDeploymentView[];
}

export interface AreaPauseView {
  area: string;
  reason: string;
  openedAt: string;
  issueId: string | null;
  issueRef: string | null;
  issueTitle: string | null;
}

export interface AreaListPage {
  paused: AreaPauseView[];
}

export interface AgentListPage {
  agents: ImprovementAgentView[];
}

export interface ConsoleOverview extends ImprovementOverview {
  /** Thumbs on answers in the same window as the economics. Counted, never read by a model. */
  answers: { helpful: number; unhelpful: number };
}

/** Why the server refused, as the routes put it in `error.details.reason`. */
export type ImprovementErrorReason =
  'stale_version' | 'invalid_transition' | 'evidence_missing' | 'not_possible';
