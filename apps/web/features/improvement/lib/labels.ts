import type {
  ImprovementApprovalAction,
  ImprovementCheckState,
  ImprovementDeploymentState,
  ImprovementFixState,
  ImprovementHistoryKind,
  ImprovementIssueKind,
  ImprovementIssueStatus,
  ImprovementReleaseState,
  ImprovementReportQuestion,
  ImprovementReportState,
  ImprovementRiskClassName,
  ImprovementSeverity,
  ImprovementStep,
  ImprovementStepState,
  ImprovementSurface,
  ImprovementTaskKind,
  ImprovementTaskState,
  ImprovementVerdict,
} from '@agiworkforce/cloud-contracts/improvement';

import { IMPROVEMENT_AGENTS, isImprovementAgentKey } from '@/lib/improvement/agents/catalog';
import type { IssueGroup, ReportGroup, TaskGroup } from '@/lib/improvement/console/contract';
import type { ConsoleSection } from '@/lib/improvement/console/paths';

/** Every stored value the console shows, in the words a person reads. One map per value. */

export const SECTION_LABEL: Readonly<Record<ConsoleSection, string>> = {
  'needs-you': 'Needs you',
  problems: 'Problems',
  reports: 'Reports',
  engineering: 'Engineering',
  approvals: 'Approvals',
  agents: 'AI employees',
};

export const ISSUE_STATUS_LABEL: Readonly<Record<ImprovementIssueStatus, string>> = {
  new: 'New',
  awaiting_investigation: 'Waiting to be looked into',
  investigating: 'Being looked into',
  confirmed: 'Confirmed',
  duplicate: 'Same as another problem',
  already_resolved: 'Already fixed',
  awaiting_reproduction: 'Needs someone to reproduce it',
  ready_for_engineering: 'Ready to be fixed',
  in_progress: 'Fix being written',
  awaiting_verification: 'Fix being checked',
  pull_request_open: 'Fix in review',
  awaiting_approval: 'Waiting for approval',
  merged: 'Fix merged',
  awaiting_deployment: 'Merged, not live yet',
  deployed: 'Live',
  monitoring: 'Live, being watched',
  resolved: 'Fixed',
  reopened: 'Came back',
  not_planned: 'Not planned',
};

export const ISSUE_GROUP_LABEL: Readonly<Record<IssueGroup, string>> = {
  open: 'Open',
  looking: 'Looking into',
  fixing: 'Being fixed',
  releasing: 'Merged or live',
  finished: 'Finished',
  all: 'All',
};

export const ISSUE_KIND_LABEL: Readonly<Record<ImprovementIssueKind, string>> = {
  bug: 'Bug',
  regression: 'Came back',
  feature_request: 'Feature request',
  user_experience: 'Hard to use',
  performance: 'Slow',
  reliability: 'Unreliable',
  integration: 'Integration',
  documentation: 'Help text',
  account_billing: 'Account or billing',
  security: 'Security',
  unclear: 'Unclear',
};

export const SEVERITY_LABEL: Readonly<Record<ImprovementSeverity, string>> = {
  critical: 'Critical',
  high: 'High',
  medium: 'Medium',
  low: 'Low',
};

export const SURFACE_LABEL: Readonly<Record<ImprovementSurface, string>> = {
  desktop: 'Desktop',
  web: 'Web',
  vscode: 'VS Code',
  cli: 'CLI',
  chrome: 'Chrome',
  mobile: 'Mobile',
  other: 'App not named',
};

export const RISK_LABEL: Readonly<Record<ImprovementRiskClassName, string>> = {
  low: 'Low risk',
  medium: 'Medium risk',
  high: 'High risk',
};

export const REPORT_GROUP_LABEL: Readonly<Record<ReportGroup, string>> = {
  all: 'All',
  needs_person: 'Needs a person',
  waiting: 'Not read yet',
  sorted: 'Sorted',
  skipped: 'Set aside',
};

export const REPORT_STATE_LABEL: Readonly<Record<ImprovementReportState, string>> = {
  pending: 'Not read yet',
  analyzed: 'Read',
  needs_information: 'Too little to go on',
  failed: 'Could not be read',
  skipped: 'Set aside',
};

export const VERDICT_LABEL: Readonly<Record<ImprovementVerdict, string>> = {
  new_problem: 'New problem',
  duplicate_open: 'Known, still open',
  fixed_and_deployed: 'Already fixed, an update helps',
  fix_not_deployed: 'Fixed, not live yet',
  regression: 'Came back after a fix',
  other_surface: 'Same symptom, another app',
  feature_request: 'Request',
  unclassified: 'Could not tell',
};

export const TASK_GROUP_LABEL: Readonly<Record<TaskGroup, string>> = {
  all: 'All',
  active: 'Working',
  stopped: 'Stopped',
  finished: 'Finished',
};

export const TASK_KIND_LABEL: Readonly<Record<ImprovementTaskKind, string>> = {
  investigate: 'Find the cause',
  fix: 'Write the fix',
};

export const TASK_STATE_LABEL: Readonly<Record<ImprovementTaskState, string>> = {
  queued: 'Waiting for a runner',
  running: 'Running',
  succeeded: 'Done',
  failed: 'Failed',
  blocked: 'Stopped by a rule',
  cancelled: 'Cancelled',
};

export const STEP_LABEL: Readonly<Record<ImprovementStep, string>> = {
  workspace: 'Prepare a copy of the code',
  investigate: 'Look for the cause',
  implement: 'Write the change',
  change_policy: 'Check which files may change',
  test_fails_without_fix: 'See the new test fail without the change',
  tests: 'Run the tests',
  lint: 'Run the code checks',
  review: 'Review the change',
  commit: 'Commit',
  push: 'Push the branch',
  pull_request: 'Open the pull request',
};

export const STEP_STATE_LABEL: Readonly<Record<ImprovementStepState, string>> = {
  passed: 'Passed',
  failed: 'Failed',
  skipped: 'Skipped',
};

export const FIX_STATE_LABEL: Readonly<Record<ImprovementFixState, string>> = {
  open: 'Open',
  merged: 'Merged',
  closed: 'Closed without merging',
};

export const CHECK_LABEL: Readonly<Record<ImprovementCheckState, string>> = {
  none: 'No check has reported',
  pending: 'Checks are running',
  passing: 'Every required check passed',
  failing: 'A required check failed',
};

export const RELEASE_LABEL: Readonly<Record<ImprovementReleaseState, string>> = {
  waiting: 'Not live yet',
  released: 'Live',
  rolled_back: 'Taken back',
};

export const APPROVAL_QUESTION: Readonly<Record<ImprovementApprovalAction, string>> = {
  start_fix: 'Start this fix?',
  merge: 'Merge this change?',
  deploy: 'Put this live?',
};

export const APPROVAL_ACTION_LABEL: Readonly<Record<ImprovementApprovalAction, string>> = {
  start_fix: 'Start a fix',
  merge: 'Merge a change',
  deploy: 'Put a change live',
};

export const DEPLOYMENT_LABEL: Readonly<Record<ImprovementDeploymentState, string>> = {
  awaiting_approval: 'Waiting for approval',
  approved: 'Approved, waiting for a runner',
  running: 'Going live',
  verified: 'Live',
  failed: 'Failed',
  rolled_back: 'Undone',
  rollback_failed: 'Failed and could not be undone',
  cancelled: 'Cancelled',
};

export const HISTORY_KIND_LABEL: Readonly<Record<ImprovementHistoryKind, string>> = {
  known_flaw: 'Known flaw',
  github_issue: 'GitHub issue',
  pull_request: 'Pull request',
  commit: 'Commit',
  release_note: 'Release note',
};

export const TIER_LABEL: Readonly<Record<string, string>> = {
  fast: 'Fast and cheap',
  balanced: 'Balanced',
  frontier: 'Strongest',
  none: 'Uses no model',
};

export const AUTONOMY_LABEL: Readonly<Record<string, string>> = {
  triage: 'Agents sort reports and do nothing else on their own.',
  investigate: 'Agents sort reports and look for the cause on their own.',
  fix: 'Agents sort reports, look for the cause and write fixes on their own.',
};

export const AUTO_MERGE_LABEL: Readonly<Record<string, string>> = {
  none: 'Every merge waits for a person.',
  low: 'Low-risk changes merge once every check has passed.',
  medium: 'Low and medium-risk changes merge once every check has passed.',
};

/** What a report asks a person, with what to do when the answer is yes. */
export const REPORT_QUESTION: Readonly<Record<ImprovementReportQuestion, string>> = {
  reopen: 'It may have come back. If it has, change its status to “Came back”.',
  raise_kind:
    'It may be about security, accounts or money. If it is, change its kind in “Edit details”.',
};

const EVENT_LABEL: Readonly<Record<string, string>> = {
  created: 'Problem recorded',
  status_changed: 'Status changed',
  edited: 'Details changed',
  assigned: 'Given to a person',
  unassigned: 'Taken off a person',
  kind_raised: 'Made a security or billing problem',
  agents_allowed: 'Read by a person, so agents may work on it',
  note: 'Note',
  duplicate_added: 'Another problem joined this one',
  approval_requested: 'Approval asked for',
  approval_given: 'Approved',
  approval_refused: 'Turned down',
  approval_superseded: 'Approval no longer applies',
  area_paused: 'Agents stopped in this area',
  area_resumed: 'Agents let back into this area',
  deployment_allowed: 'Release allowed by the standing setting',
  report_joined: 'Another report joined',
  report_changed_nothing: 'A report was left as it is',
  report_moved_in: 'A report was moved here',
  report_moved_out: 'A report was moved away',
  related: 'Reads like another problem',
  history_matched: 'Reads like earlier work',
  task_queued: 'Work queued',
  task_started: 'A runner started work',
  task_ended: 'Work ended',
  task_cancelled: 'Work cancelled',
  fix_recorded: 'Pull request opened',
  fix_commit_changed: 'New commits on the pull request',
  fix_merged: 'Fix merged',
  fix_closed: 'Pull request closed without merging',
  fix_reopened: 'Pull request opened again',
  fix_not_as_recorded: 'The pull request is not what the agent handed in',
  merge_requested: 'Merge asked for',
  merge_stuck: 'The allowed merge did not happen',
  release_seen: 'Seen live',
  release_taken_back: 'Taken back from an app',
  watch_restarted: 'The watch started again',
  deployment_cancelled: 'Release not needed, already live',
};

/** A kind the map does not hold yet is shown as its own words. */
export function eventLabel(kind: string): string {
  const known = EVENT_LABEL[kind];
  if (known) return known;
  const words = kind.replace(/_/g, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export function agentName(key: string | null): string {
  return key && isImprovementAgentKey(key) ? IMPROVEMENT_AGENTS[key].name : 'An AI employee';
}

export function actorName(event: {
  actorKind: 'engine' | 'agent' | 'runner' | 'staff';
  actorId: string | null;
  actorName: string | null;
}): string {
  switch (event.actorKind) {
    case 'engine':
      return 'The engine';
    case 'agent':
      return agentName(event.actorId);
    case 'runner':
      return 'A runner';
    case 'staff':
      return event.actorName ?? 'Staff';
  }
}

export function surfaceList(surfaces: readonly ImprovementSurface[]): string {
  return surfaces.length > 0
    ? surfaces.map((surface) => SURFACE_LABEL[surface]).join(', ')
    : 'No app named';
}
