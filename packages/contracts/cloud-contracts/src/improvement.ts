import { z } from 'zod';

import { FEEDBACK_SOURCES } from './response-rating';
import { IMPROVEMENT_RISK_CLASSES } from './improvement-risk';

/**
 * The product improvement engine: what a report, a canonical issue, an engineering
 * task and a delivered fix are, which status may follow which, and what the console
 * and the engineering runner send. The web server owns every decision; the runner
 * only does the work it is handed and reports what it observed. Design:
 * docs/specs/product-improvement-engine/README.md.
 */

export const IMPROVEMENT_ADMIN_PATH = '/api/admin/improvement';
export const IMPROVEMENT_RUNNER_PATH = '/api/improvement/runner';

/** What people write on: `AGI-42`. */
export const IMPROVEMENT_ISSUE_PREFIX = 'AGI';

export function improvementIssueRef(number: number): string {
  return `${IMPROVEMENT_ISSUE_PREFIX}-${number}`;
}

export const IMPROVEMENT_ISSUE_KINDS = [
  'bug',
  'regression',
  'feature_request',
  'user_experience',
  'performance',
  'reliability',
  'integration',
  'documentation',
  'account_billing',
  'security',
  'unclear',
] as const;
export type ImprovementIssueKind = (typeof IMPROVEMENT_ISSUE_KINDS)[number];

export const IMPROVEMENT_SEVERITIES = ['critical', 'high', 'medium', 'low'] as const;
export type ImprovementSeverity = (typeof IMPROVEMENT_SEVERITIES)[number];

/** `other` is a surface the report did not name; it is never guessed. */
export const IMPROVEMENT_SURFACES = [...FEEDBACK_SOURCES, 'other'] as const;
export type ImprovementSurface = (typeof IMPROVEMENT_SURFACES)[number];

export const IMPROVEMENT_ISSUE_STATUSES = [
  'new',
  'awaiting_investigation',
  'investigating',
  'confirmed',
  'duplicate',
  'already_resolved',
  'awaiting_reproduction',
  'ready_for_engineering',
  'in_progress',
  'awaiting_verification',
  'pull_request_open',
  'awaiting_approval',
  'merged',
  'awaiting_deployment',
  'deployed',
  'monitoring',
  'resolved',
  'reopened',
  'not_planned',
] as const;
export type ImprovementIssueStatus = (typeof IMPROVEMENT_ISSUE_STATUSES)[number];

/**
 * Where an issue may go next. Work can fall back to an earlier step when it fails, and
 * anything finished can only be reopened, so a problem that returns keeps its history.
 */
export const IMPROVEMENT_ISSUE_TRANSITIONS: Readonly<
  Record<ImprovementIssueStatus, readonly ImprovementIssueStatus[]>
> = {
  new: [
    'awaiting_investigation',
    'investigating',
    'confirmed',
    'duplicate',
    'already_resolved',
    'awaiting_reproduction',
    'ready_for_engineering',
    'not_planned',
  ],
  awaiting_investigation: [
    'investigating',
    'confirmed',
    'duplicate',
    'already_resolved',
    'awaiting_reproduction',
    'ready_for_engineering',
    'not_planned',
  ],
  investigating: [
    'awaiting_investigation',
    'confirmed',
    'duplicate',
    'already_resolved',
    'awaiting_reproduction',
    'ready_for_engineering',
    'not_planned',
  ],
  confirmed: [
    'investigating',
    'duplicate',
    'already_resolved',
    'awaiting_reproduction',
    'ready_for_engineering',
    'not_planned',
  ],
  awaiting_reproduction: [
    'awaiting_investigation',
    'investigating',
    'confirmed',
    'duplicate',
    'already_resolved',
    'ready_for_engineering',
    'not_planned',
  ],
  ready_for_engineering: [
    'investigating',
    'awaiting_approval',
    'in_progress',
    'pull_request_open',
    'duplicate',
    'not_planned',
  ],
  in_progress: [
    'ready_for_engineering',
    'awaiting_verification',
    'pull_request_open',
    'awaiting_approval',
    'not_planned',
  ],
  awaiting_verification: ['in_progress', 'ready_for_engineering', 'pull_request_open'],
  pull_request_open: ['awaiting_approval', 'merged', 'ready_for_engineering', 'not_planned'],
  awaiting_approval: [
    'pull_request_open',
    'in_progress',
    'merged',
    'ready_for_engineering',
    'not_planned',
  ],
  merged: ['awaiting_deployment', 'deployed', 'reopened'],
  awaiting_deployment: ['deployed', 'reopened'],
  deployed: ['monitoring', 'reopened'],
  monitoring: ['resolved', 'reopened'],
  resolved: ['reopened'],
  reopened: [
    'awaiting_investigation',
    'investigating',
    'confirmed',
    'awaiting_reproduction',
    'ready_for_engineering',
    'not_planned',
  ],
  duplicate: ['reopened'],
  already_resolved: ['reopened'],
  not_planned: ['reopened'],
};

/** Statuses in which an issue is finished, so a new report of it is news. */
export const IMPROVEMENT_CLOSED_STATUSES = [
  'duplicate',
  'already_resolved',
  'resolved',
  'not_planned',
] as const satisfies readonly ImprovementIssueStatus[];

/** Statuses that state something about delivery, which only evidence may set. */
export const IMPROVEMENT_DELIVERY_STATUSES = [
  'pull_request_open',
  'merged',
  'awaiting_deployment',
  'deployed',
  'monitoring',
  'resolved',
] as const satisfies readonly ImprovementIssueStatus[];

export function isClosedIssueStatus(status: ImprovementIssueStatus): boolean {
  return (IMPROVEMENT_CLOSED_STATUSES as readonly string[]).includes(status);
}

export function isDeliveryIssueStatus(status: ImprovementIssueStatus): boolean {
  return (IMPROVEMENT_DELIVERY_STATUSES as readonly string[]).includes(status);
}

export function mayTransitionIssue(
  from: ImprovementIssueStatus,
  to: ImprovementIssueStatus,
): boolean {
  return IMPROVEMENT_ISSUE_TRANSITIONS[from].includes(to);
}

/** How a report relates to what is already known. Letters follow the founder's brief of 2026-12-26. */
export const IMPROVEMENT_VERDICTS = [
  /** A: nothing recorded matches. */
  'new_problem',
  /** B: an open issue already covers it. */
  'duplicate_open',
  /** C: a fix is live on the reporter's surface in the version they use, or later. */
  'fixed_and_deployed',
  /** D: a fix is merged and has not reached the reporter's surface. */
  'fix_not_deployed',
  /** E: it was fixed, and the report comes from a version that holds the fix. */
  'regression',
  /** F: the same words, on a surface the known issue does not cover. */
  'other_surface',
  /** G: a request for something new. */
  'feature_request',
  /** H: not enough to say. */
  'unclassified',
] as const;
export type ImprovementVerdict = (typeof IMPROVEMENT_VERDICTS)[number];

export const IMPROVEMENT_REPORT_STATES = [
  'pending',
  'analyzed',
  'needs_information',
  'failed',
  'skipped',
] as const;
export type ImprovementReportState = (typeof IMPROVEMENT_REPORT_STATES)[number];

export const IMPROVEMENT_REPORT_ORIGINS = ['feedback', 'support_case', 'staff'] as const;
export type ImprovementReportOrigin = (typeof IMPROVEMENT_REPORT_ORIGINS)[number];

/** What a customer or the support assistant may be told about an issue. */
export const IMPROVEMENT_CUSTOMER_STATUSES = [
  'received',
  'investigating',
  'fix_in_progress',
  'fix_waiting_for_release',
  'fix_released',
  'fixed',
  /** Closed with no released fix on record, so nothing is promised. */
  'closed',
  'not_planned',
] as const;
export type ImprovementCustomerStatus = (typeof IMPROVEMENT_CUSTOMER_STATUSES)[number];

/**
 * What each status comes to before the releases are looked at. The two that say a fix is out
 * are said to a person only when a release of their app shows it (`lib/improvement/reporter`).
 */
export const IMPROVEMENT_CUSTOMER_STATUS: Readonly<
  Record<ImprovementIssueStatus, ImprovementCustomerStatus>
> = {
  new: 'received',
  awaiting_investigation: 'received',
  investigating: 'investigating',
  confirmed: 'investigating',
  duplicate: 'investigating',
  already_resolved: 'closed',
  awaiting_reproduction: 'investigating',
  ready_for_engineering: 'investigating',
  in_progress: 'fix_in_progress',
  awaiting_verification: 'fix_in_progress',
  pull_request_open: 'fix_in_progress',
  awaiting_approval: 'fix_in_progress',
  merged: 'fix_waiting_for_release',
  awaiting_deployment: 'fix_waiting_for_release',
  deployed: 'fix_released',
  monitoring: 'fix_released',
  resolved: 'fixed',
  reopened: 'investigating',
  not_planned: 'not_planned',
};

export const IMPROVEMENT_TASK_KINDS = ['investigate', 'fix'] as const;
export type ImprovementTaskKind = (typeof IMPROVEMENT_TASK_KINDS)[number];

export const IMPROVEMENT_TASK_STATES = [
  'queued',
  'running',
  'succeeded',
  'failed',
  'blocked',
  'cancelled',
] as const;
export type ImprovementTaskState = (typeof IMPROVEMENT_TASK_STATES)[number];

/** It waits for a runner or is with one, so it can still be stopped. */
export function isActiveImprovementTask(state: ImprovementTaskState): boolean {
  return state === 'queued' || state === 'running';
}

/** It ended without doing what it was asked, so it can be tried again. */
export function endedShortOfImprovement(state: ImprovementTaskState): boolean {
  return state === 'failed' || state === 'blocked' || state === 'cancelled';
}

export const IMPROVEMENT_STEP_STATES = ['passed', 'failed', 'skipped'] as const;
export type ImprovementStepState = (typeof IMPROVEMENT_STEP_STATES)[number];

/** The runner's steps in order. Each one is stored with what was run and what came back. */
export const IMPROVEMENT_STEPS = [
  'workspace',
  'investigate',
  'implement',
  'change_policy',
  'test_fails_without_fix',
  'tests',
  'lint',
  'review',
  'commit',
  'push',
  'pull_request',
] as const;
export type ImprovementStep = (typeof IMPROVEMENT_STEPS)[number];

export const IMPROVEMENT_APPROVAL_ACTIONS = ['start_fix', 'merge', 'deploy'] as const;
export type ImprovementApprovalAction = (typeof IMPROVEMENT_APPROVAL_ACTIONS)[number];

export const IMPROVEMENT_APPROVAL_STATES = [
  'pending',
  'approved',
  'rejected',
  'superseded',
] as const;
export type ImprovementApprovalState = (typeof IMPROVEMENT_APPROVAL_STATES)[number];

export const IMPROVEMENT_FIX_STATES = ['open', 'merged', 'closed'] as const;
export type ImprovementFixState = (typeof IMPROVEMENT_FIX_STATES)[number];

export const IMPROVEMENT_CHECK_STATES = ['none', 'pending', 'passing', 'failing'] as const;
export type ImprovementCheckState = (typeof IMPROVEMENT_CHECK_STATES)[number];

export const IMPROVEMENT_RELEASE_STATES = ['waiting', 'released', 'rolled_back'] as const;
export type ImprovementReleaseState = (typeof IMPROVEMENT_RELEASE_STATES)[number];

/**
 * One attempt to put a merged commit live on the web. A deployment never starts without
 * an approval for exactly its commit, or the founder's standing setting for low risk.
 */
export const IMPROVEMENT_DEPLOYMENT_STATES = [
  'awaiting_approval',
  'approved',
  'running',
  'verified',
  'failed',
  'rolled_back',
  'rollback_failed',
  'cancelled',
] as const;
export type ImprovementDeploymentState = (typeof IMPROVEMENT_DEPLOYMENT_STATES)[number];

/** Records the engine can match a report against besides its own issues. */
export const IMPROVEMENT_HISTORY_KINDS = [
  'known_flaw',
  'github_issue',
  'pull_request',
  'commit',
  'release_note',
] as const;
export type ImprovementHistoryKind = (typeof IMPROVEMENT_HISTORY_KINDS)[number];

const COMMIT_SHA = /^[0-9a-f]{40}$/;
/** It is shown to customers, so it is a version and holds no other words. */
const RELEASE_VERSION =
  /^\d{1,6}(\.\d{1,6}){0,3}(-(alpha|beta|canary|dev|nightly|next|preview|rc)(\.\d{1,6}){0,2})?$/;
const RepositoryPathSchema = z
  .string()
  .min(1)
  .max(400)
  .refine((path) => !path.startsWith('/') && !path.split('/').includes('..'), {
    message: 'a path inside the repository',
  });

export const CommitShaSchema = z.string().regex(COMMIT_SHA);
const ShortTextSchema = z.string().trim().min(1).max(600);
const LongTextSchema = z.string().trim().min(1).max(6_000);
const MicrousdSchema = z.number().int().min(0).max(1_000_000_000);

/* -------------------------------------------------------------------------- */
/* Runner                                                                      */
/* -------------------------------------------------------------------------- */

export const RunnerIdSchema = z
  .string()
  .trim()
  .regex(/^[a-z0-9][a-z0-9._-]{1,62}$/);

export const RunnerClaimRequestSchema = z.object({
  runnerId: RunnerIdSchema,
  engine: z.string().trim().min(1).max(40),
  kinds: z.array(z.enum(IMPROVEMENT_TASK_KINDS)).min(1).max(IMPROVEMENT_TASK_KINDS.length),
});
export type RunnerClaimRequest = z.infer<typeof RunnerClaimRequestSchema>;

export const RunnerIssueBriefSchema = z.object({
  ref: z.string(),
  title: z.string(),
  kind: z.enum(IMPROVEMENT_ISSUE_KINDS),
  severity: z.enum(IMPROVEMENT_SEVERITIES),
  problem: z.string(),
  expected: z.string().nullable(),
  reproduction: z.string().nullable(),
  rootCause: z.string().nullable(),
  surfaces: z.array(z.enum(IMPROVEMENT_SURFACES)),
  components: z.array(z.string()),
  /** Versions and error codes the reports named, already cleared of personal data. */
  observations: z.array(z.string()),
  reopenedCount: z.number().int().min(0),
});
export type RunnerIssueBrief = z.infer<typeof RunnerIssueBriefSchema>;

export const RunnerTaskSchema = z.object({
  id: z.string().uuid(),
  kind: z.enum(IMPROVEMENT_TASK_KINDS),
  attempt: z.number().int().min(1),
  leaseToken: z.string().uuid(),
  leaseSeconds: z.number().int().min(60),
  budgetMicrousd: MicrousdSchema,
  maxMinutes: z.number().int().min(1).max(240),
  /** The model tier the founder chose for this role; the engine turns it into its own model name. */
  modelTier: z.string(),
  instructions: z.string(),
  branch: z.string(),
  issue: RunnerIssueBriefSchema,
  /** What earlier attempts at this issue found, newest first. */
  history: z.array(z.string()),
});
export type RunnerTask = z.infer<typeof RunnerTaskSchema>;

export const RunnerHeartbeatRequestSchema = z.object({
  leaseToken: z.string().uuid(),
  spentMicrousd: MicrousdSchema,
});
export type RunnerHeartbeatRequest = z.infer<typeof RunnerHeartbeatRequestSchema>;

export const RunnerHeartbeatResponseSchema = z.object({
  /** The task is no longer this runner's to do: cancelled, paused, out of budget or its lease lost. */
  stop: z.boolean(),
  reason: z.string().nullable(),
});
export type RunnerHeartbeatResponse = z.infer<typeof RunnerHeartbeatResponseSchema>;

export const RunnerStepRequestSchema = z.object({
  leaseToken: z.string().uuid(),
  step: z.enum(IMPROVEMENT_STEPS),
  state: z.enum(IMPROVEMENT_STEP_STATES),
  summary: ShortTextSchema,
  /** The command that ran and its exit code, so a result can be repeated. */
  command: z.string().trim().max(1_000).nullable().default(null),
  exitCode: z.number().int().min(-1).max(255).nullable().default(null),
  durationMs: z.number().int().min(0).max(86_400_000),
  costMicrousd: MicrousdSchema.default(0),
  outputTail: z.string().max(4_000).nullable().default(null),
});
export type RunnerStepRequest = z.input<typeof RunnerStepRequestSchema>;

export const InvestigationResultSchema = z.object({
  outcome: z.enum(['cause_found', 'cannot_reproduce', 'not_a_defect', 'already_fixed']),
  rootCause: LongTextSchema,
  /** The files the cause was read in, with line numbers, not a guess. */
  evidence: z.array(z.string().trim().min(1).max(300)).min(1).max(20),
  proposedChange: LongTextSchema.nullable(),
  files: z.array(RepositoryPathSchema).max(40),
  testPlan: LongTextSchema.nullable(),
  confidence: z.number().min(0).max(1),
});
export type InvestigationResult = z.infer<typeof InvestigationResultSchema>;

/** The most files one change may hold, which is also the most a runner lists. */
export const IMPROVEMENT_CHANGED_FILES_MAX = 200;

export const FixResultSchema = z.object({
  summary: LongTextSchema,
  rootCause: LongTextSchema,
  changedFiles: z.array(RepositoryPathSchema).min(1).max(IMPROVEMENT_CHANGED_FILES_MAX),
  regressionTests: z.array(RepositoryPathSchema).max(40),
  /** The new tests were run against the code without the fix and failed. */
  testsFailWithoutFix: z.boolean(),
  linesChanged: z.number().int().min(0).max(100_000),
  baseSha: CommitShaSchema,
  headSha: CommitShaSchema,
  branch: z.string().trim().min(1).max(200),
  pullRequest: z.object({
    number: z.number().int().positive(),
    url: z.string().url().max(400),
  }),
});
export type FixResult = z.infer<typeof FixResultSchema>;

export const RunnerFinishRequestSchema = z.discriminatedUnion('outcome', [
  z.object({
    outcome: z.literal('investigated'),
    leaseToken: z.string().uuid(),
    spentMicrousd: MicrousdSchema,
    result: InvestigationResultSchema,
  }),
  z.object({
    outcome: z.literal('fixed'),
    leaseToken: z.string().uuid(),
    spentMicrousd: MicrousdSchema,
    result: FixResultSchema,
  }),
  z.object({
    outcome: z.literal('failed'),
    leaseToken: z.string().uuid(),
    spentMicrousd: MicrousdSchema,
    reason: ShortTextSchema,
    /** A policy stop, not a failed try: a retry would end the same way, so a person decides. */
    blocked: z.boolean().default(false),
  }),
]);
export type RunnerFinishRequest = z.input<typeof RunnerFinishRequestSchema>;

/** A fix the runner should look up on GitHub and in the releases, and what it last knew. */
export const RunnerWatchedFixSchema = z.object({
  fixId: z.string().uuid(),
  issueRef: z.string(),
  pullRequestNumber: z.number().int().positive(),
  branch: z.string(),
  headSha: z.string(),
  mergeSha: z.string().nullable(),
  surfaces: z.array(z.enum(IMPROVEMENT_SURFACES)),
  /** Set only when the policy allows the merge of exactly this head commit, holding these files. */
  merge: z.object({ headSha: z.string(), files: z.array(z.string()) }).nullable(),
  /** The merge of this head commit was asked for before, so it is only looked up and not asked for again. */
  mergeRequested: z.boolean(),
});
export type RunnerWatchedFix = z.infer<typeof RunnerWatchedFixSchema>;

export const RunnerFixObservationSchema = z.object({
  fixId: z.string().uuid(),
  /** When the oldest thing in this observation was read, so a slow runner cannot undo a newer reading. */
  readAt: z.string().datetime({ offset: true }),
  state: z.enum(IMPROVEMENT_FIX_STATES),
  headSha: CommitShaSchema,
  /** Where the pull request really comes from. The repository is null when it was deleted. */
  headBranch: z.string().min(1).max(255),
  headRepository: z.string().min(3).max(200).nullable(),
  /** Every path GitHub lists for the head commit, old names included. Null when there are too many. */
  files: z.array(RepositoryPathSchema).max(IMPROVEMENT_CHANGED_FILES_MAX).nullable(),
  checks: z.enum(IMPROVEMENT_CHECK_STATES),
  mergeSha: CommitShaSchema.nullable(),
  mergedAt: z.string().datetime({ offset: true }).nullable(),
  mergeRequested: z.boolean().default(false),
  /** Whether it is in the merge queue now. Null when that was not looked up. */
  queued: z.boolean().nullable().default(null),
  /** Which surfaces serve a build that contains the merge commit, and how that was read. */
  releases: z
    .array(
      z.object({
        surface: z.enum(IMPROVEMENT_SURFACES),
        state: z.enum(IMPROVEMENT_RELEASE_STATES),
        version: z.string().regex(RELEASE_VERSION).nullable(),
        commitSha: CommitShaSchema.nullable(),
        evidence: ShortTextSchema,
      }),
    )
    .max(IMPROVEMENT_SURFACES.length),
});
export type RunnerFixObservation = z.input<typeof RunnerFixObservationSchema>;

export const RunnerObservationsRequestSchema = z.object({
  runnerId: RunnerIdSchema,
  fixes: z.array(RunnerFixObservationSchema).max(50),
  /**
   * What a runner that holds a deploy command could put live: the newest merged fix that
   * production does not serve. `onlyEngineChanges` is false when anybody else's commit would
   * go live with it, and such a deployment always waits for the CEO.
   */
  deployCandidate: z
    .object({
      commitSha: CommitShaSchema,
      servingSha: CommitShaSchema,
      onlyEngineChanges: z.boolean(),
    })
    .nullable()
    .default(null),
});
export type RunnerObservationsRequest = z.input<typeof RunnerObservationsRequestSchema>;

/** An approved deployment handed to the runner that holds the deploy command. */
export const RunnerDeploymentSchema = z.object({
  deploymentId: z.string().uuid(),
  leaseToken: z.string().uuid(),
  commitSha: z.string(),
});
export type RunnerDeployment = z.infer<typeof RunnerDeploymentSchema>;

export const RunnerDeploymentResultSchema = z.object({
  leaseToken: z.string().uuid(),
  /** `already_live`: production held the commit before anything was started, so nothing was. */
  state: z.enum(['verified', 'failed', 'rolled_back', 'rollback_failed', 'already_live']),
  previousSha: CommitShaSchema.nullable(),
  /** The commit production reported after the attempt, read from it and not assumed. */
  servingSha: CommitShaSchema.nullable(),
  evidence: ShortTextSchema,
});
export type RunnerDeploymentResult = z.infer<typeof RunnerDeploymentResultSchema>;

export const RunnerWatchResponseSchema = z.object({
  /** `owner/name` as the web server is configured. A runner set to another one stops. */
  repository: z.string().nullable(),
  fixes: z.array(RunnerWatchedFixSchema),
  /** The merge commit of every fix the web app does not serve yet, not only of the fixes above. */
  waitingForWeb: z.array(z.string()),
  deployment: RunnerDeploymentSchema.nullable(),
});
export type RunnerWatchResponse = z.infer<typeof RunnerWatchResponseSchema>;

export const RunnerHistoryEntrySchema = z.object({
  kind: z.enum(IMPROVEMENT_HISTORY_KINDS),
  /** The record's own name: a flaw id, `#123`, a commit, a version. */
  ref: z.string().trim().min(1).max(120),
  title: z.string().trim().min(1).max(300),
  body: z.string().trim().max(2_000).default(''),
  state: z.enum(['open', 'closed', 'merged', 'released']),
  commitSha: CommitShaSchema.nullable().default(null),
  occurredAt: z.string().datetime({ offset: true }).nullable().default(null),
  /** Surfaces whose live build contains the commit. Empty when none does or it is not a commit. */
  releasedOn: z.array(z.enum(IMPROVEMENT_SURFACES)).max(IMPROVEMENT_SURFACES.length).default([]),
});
export type RunnerHistoryEntry = z.input<typeof RunnerHistoryEntrySchema>;

export const RunnerWatchRequestSchema = z.object({
  runnerId: RunnerIdSchema,
  engine: z.string().trim().min(1).max(40),
  /**
   * Null only looks. A runner about to deploy sends a key it made: it is given the deployment
   * and no fixes, and asking again with the same key after a lost answer gives the same one.
   */
  deployLease: z.string().uuid().nullable(),
});
export type RunnerWatchRequest = z.infer<typeof RunnerWatchRequestSchema>;

export const RunnerHistoryRequestSchema = z.object({
  runnerId: RunnerIdSchema,
  entries: z.array(RunnerHistoryEntrySchema).min(1).max(200),
});

/* -------------------------------------------------------------------------- */
/* Console                                                                     */
/* -------------------------------------------------------------------------- */

const VersionSchema = z.number().int().min(1);

export const ImprovementIssueChangeSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('set_status'),
    expectedVersion: VersionSchema,
    status: z.enum(IMPROVEMENT_ISSUE_STATUSES),
    note: z.string().trim().min(3).max(1_000),
  }),
  z.object({
    action: z.literal('edit'),
    expectedVersion: VersionSchema,
    title: z.string().trim().min(3).max(160).optional(),
    kind: z.enum(IMPROVEMENT_ISSUE_KINDS).optional(),
    severity: z.enum(IMPROVEMENT_SEVERITIES).optional(),
    components: z.array(z.string().trim().min(1).max(80)).max(12).optional(),
  }),
  z.object({
    action: z.literal('merge_into'),
    expectedVersion: VersionSchema,
    targetIssueId: z.string().uuid(),
  }),
  z.object({
    action: z.literal('assign'),
    expectedVersion: VersionSchema,
    assigneeUserId: z.string().trim().min(1).max(255).nullable(),
  }),
  z.object({
    action: z.literal('start_task'),
    expectedVersion: VersionSchema,
    task: z.enum(IMPROVEMENT_TASK_KINDS),
  }),
  z.object({
    action: z.literal('note'),
    expectedVersion: VersionSchema,
    note: z.string().trim().min(1).max(2_000),
  }),
  /** A person read the text of a problem that came from a report which tried to direct an agent. */
  z.object({
    action: z.literal('let_agents_work'),
    expectedVersion: VersionSchema,
  }),
]);
export type ImprovementIssueChange = z.infer<typeof ImprovementIssueChangeSchema>;

export const ImprovementReportChangeSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('move'), issueId: z.string().uuid() }),
  z.object({ action: z.literal('split') }),
  z.object({ action: z.literal('retry') }),
  z.object({ action: z.literal('skip') }),
  /** The report asked a person something, and the answer is that nothing changes. */
  z.object({ action: z.literal('leave_as_is') }),
]);
export type ImprovementReportChange = z.infer<typeof ImprovementReportChangeSchema>;

export const ImprovementApprovalDecisionSchema = z.object({
  decision: z.enum(['approved', 'rejected']),
  /** The head commit the person was shown; a newer one needs a new decision. */
  headSha: CommitShaSchema.nullable(),
  note: z.string().trim().max(1_000).default(''),
});
export type ImprovementApprovalDecision = z.input<typeof ImprovementApprovalDecisionSchema>;

export const ImprovementTaskChangeSchema = z.object({ action: z.enum(['cancel', 'retry']) });
export type ImprovementTaskChange = z.infer<typeof ImprovementTaskChangeSchema>;

export const ImprovementAgentChangeSchema = z.object({
  expectedVersion: z.number().int().min(0),
  enabled: z.boolean().optional(),
  modelTier: z.string().trim().min(1).max(40).optional(),
  instructions: z.string().trim().max(4_000).optional(),
  dailyBudgetMicrousd: MicrousdSchema.optional(),
});
export type ImprovementAgentChange = z.infer<typeof ImprovementAgentChangeSchema>;

/** One problem as the person who reported it sees it. No other reporter and no internal text. */
export interface ReportedProblem {
  reportId: string;
  /** The person's own subject line. */
  subject: string;
  surface: ImprovementSurface;
  reportedAt: string;
  status: ImprovementCustomerStatus;
  /** Set only when a build with the fix was seen live on the surface they reported from. */
  releasedVersion: string | null;
  mayReportStillHappening: boolean;
}

export const REPORTED_PROBLEMS_PATH = '/api/feedback/reports';

/** What a report that may not decide it by itself asks a person about its problem. */
export const IMPROVEMENT_REPORT_QUESTIONS = ['reopen', 'raise_kind'] as const;
export type ImprovementReportQuestion = (typeof IMPROVEMENT_REPORT_QUESTIONS)[number];

export interface ImprovementReportView {
  id: string;
  origin: ImprovementReportOrigin;
  feedbackId: string | null;
  ticketId: string | null;
  state: ImprovementReportState;
  surface: ImprovementSurface;
  appVersion: string | null;
  kind: ImprovementIssueKind | null;
  severity: ImprovementSeverity | null;
  confidence: number | null;
  observed: string | null;
  expected: string | null;
  proposedByCustomer: string | null;
  verdict: ImprovementVerdict | null;
  verdictReason: string | null;
  issueId: string | null;
  issueRef: string | null;
  issueTitle: string | null;
  issueKind: ImprovementIssueKind | null;
  suspicious: boolean;
  /** Empty when nobody has to answer anything. */
  questions: ImprovementReportQuestion[];
  failureReason: string | null;
  costMicrousd: number;
  customerNotifiedAt: string | null;
  createdAt: string;
  analyzedAt: string | null;
}

export interface ImprovementIssueRow {
  id: string;
  ref: string;
  title: string;
  kind: ImprovementIssueKind;
  severity: ImprovementSeverity;
  status: ImprovementIssueStatus;
  surfaces: ImprovementSurface[];
  components: string[];
  riskClass: ImprovementRiskClassName | null;
  reportCount: number;
  accountCount: number;
  assigneeUserId: string | null;
  assignedAgent: string | null;
  /** No agent works on it until a person has read its text. */
  agentsWaitForPerson: boolean;
  reopenedCount: number;
  lastReportedAt: string | null;
  updatedAt: string;
  version: number;
}

export type ImprovementRiskClassName = (typeof IMPROVEMENT_RISK_CLASSES)[number];

export interface ImprovementIssueEventView {
  id: number;
  kind: string;
  actorKind: 'engine' | 'agent' | 'runner' | 'staff';
  actorId: string | null;
  fromStatus: ImprovementIssueStatus | null;
  toStatus: ImprovementIssueStatus | null;
  note: string | null;
  createdAt: string;
}

export interface ImprovementStepView {
  step: ImprovementStep;
  state: ImprovementStepState;
  summary: string;
  command: string | null;
  exitCode: number | null;
  durationMs: number;
  costMicrousd: number;
  outputTail: string | null;
  createdAt: string;
}

export interface ImprovementTaskView {
  id: string;
  issueId: string;
  issueRef: string;
  issueTitle: string;
  kind: ImprovementTaskKind;
  state: ImprovementTaskState;
  agent: string;
  attempt: number;
  runnerId: string | null;
  budgetMicrousd: number;
  spentMicrousd: number;
  failureReason: string | null;
  cancelRequested: boolean;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
  steps: ImprovementStepView[];
}

export interface ImprovementReleaseView {
  surface: ImprovementSurface;
  state: ImprovementReleaseState;
  version: string | null;
  commitSha: string | null;
  evidence: string | null;
  observedAt: string;
}

export interface ImprovementFixView {
  id: string;
  issueId: string;
  issueRef: string;
  taskId: string | null;
  branch: string;
  pullRequestNumber: number;
  pullRequestUrl: string;
  state: ImprovementFixState;
  headSha: string;
  mergeSha: string | null;
  mergedAt: string | null;
  checks: ImprovementCheckState;
  riskClass: ImprovementRiskClassName;
  riskReasons: string[];
  changedFiles: string[];
  regressionTests: string[];
  testsFailWithoutFix: boolean;
  /** Why the engine will not merge this pull request: it is not what its task handed in. */
  notAsRecorded: string | null;
  /** Merged with no approval the engine knows of, so it counts as high risk from there on. */
  mergedOutside: boolean;
  releases: ImprovementReleaseView[];
}

export interface ImprovementApprovalView {
  id: string;
  issueId: string;
  issueRef: string;
  issueTitle: string;
  action: ImprovementApprovalAction;
  state: ImprovementApprovalState;
  riskClass: ImprovementRiskClassName;
  reasons: string[];
  headSha: string | null;
  fix: ImprovementFixView | null;
  requestedAt: string;
  decidedBy: string | null;
  decidedAt: string | null;
  note: string | null;
}

export interface ImprovementIssueDetail extends ImprovementIssueRow {
  problem: string;
  expected: string | null;
  reproduction: string | null;
  rootCause: string | null;
  resolution: string | null;
  duplicateOf: { id: string; ref: string; title: string } | null;
  duplicates: { id: string; ref: string; title: string }[];
  relatedRecords: { kind: ImprovementHistoryKind; ref: string; title: string; state: string }[];
  reports: ImprovementReportView[];
  events: ImprovementIssueEventView[];
  tasks: ImprovementTaskView[];
  fixes: ImprovementFixView[];
  approvals: ImprovementApprovalView[];
  allowedStatuses: ImprovementIssueStatus[];
  /** Its components where agents are stopped now. */
  pausedComponents: string[];
  notifiedReports: number;
}

export interface ImprovementDeploymentView {
  id: string;
  commitSha: string;
  previousSha: string | null;
  state: ImprovementDeploymentState;
  issueRefs: string[];
  evidence: string | null;
  createdAt: string;
  finishedAt: string | null;
}

export interface ImprovementAgentView {
  key: string;
  name: string;
  role: string;
  /** What it may do, in the words of the console. */
  tools: string[];
  /** What it can never do, whatever its instructions say. */
  limits: string[];
  enabled: boolean;
  modelTier: string;
  modelTiers: string[];
  instructions: string;
  instructionsEditable: boolean;
  dailyBudgetMicrousd: number;
  spentTodayMicrousd: number;
  running: number;
  completed30d: number;
  failed30d: number;
  costPerTaskMicrousd: number | null;
  version: number;
  updatedAt: string | null;
}

export const IMPROVEMENT_ATTENTION_KINDS = [
  'production',
  'approval',
  'support',
  'issue',
  'task',
  'report',
  'paused',
  'runner',
] as const;
export type ImprovementAttentionKind = (typeof IMPROVEMENT_ATTENTION_KINDS)[number];

export interface ImprovementAttentionItem {
  kind: ImprovementAttentionKind;
  level: 'critical' | 'warning' | 'normal';
  title: string;
  detail: string;
  count: number;
  href: string;
}

export interface ImprovementOverview {
  engine: {
    enabled: boolean;
    engineering: string;
    autoMerge: string;
    /** When a runner last asked for work; null when none ever has. */
    runnerSeenAt: string | null;
    pausedAreas: { area: string; reason: string; openedAt: string }[];
  };
  attention: ImprovementAttentionItem[];
  day: {
    reports: number;
    analyzed: number;
    newIssues: number;
    duplicates: number;
    regressions: number;
    tasksSucceeded: number;
    tasksFailed: number;
    fixesMerged: number;
    issuesResolved: number;
    spentMicrousd: number;
  };
  economics: {
    windowDays: number;
    costPerReportMicrousd: number | null;
    costPerInvestigationMicrousd: number | null;
    costPerResolvedIssueMicrousd: number | null;
    triageMicrousd: number;
    engineeringMicrousd: number;
  };
  trends: {
    surfaces: { surface: ImprovementSurface; reports: number; open: number }[];
    kinds: { kind: ImprovementIssueKind; reports: number }[];
  };
}
