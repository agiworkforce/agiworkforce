import type { ReactElement } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import type {
  ImprovementAgentView,
  ImprovementApprovalView,
  ImprovementFixView,
  ImprovementReportView,
  ImprovementTaskView,
} from '@agiworkforce/cloud-contracts/improvement';

import type {
  ConsoleIssueDetail,
  ConsoleIssueRow,
  ConsoleOverview,
} from '@/lib/improvement/console/contract';

import type { ImprovementViewer } from '../lib/viewer';

export const ISSUE_ID = '7c4a4c1e-6f3b-4c0a-9f36-6b3e1f2a7c57';
export const HEAD = 'abcdef1234567890abcdef1234567890abcdef12';
export const NOW = Date.parse('2026-12-26T12:00:00.000Z');

export const CEO: ImprovementViewer = {
  userId: 'user_ceo',
  mayReadReports: true,
  mayTriage: true,
  mayEngineer: true,
  mayApprove: true,
  mayApproveHigh: true,
  mayConfigure: true,
  homeHref: '/admin#improvement',
  switchHref: '/admin#features',
  settingsHref: '/admin#operations',
  feedbackHref: '/admin#feedback',
};

/** Reads problems and nothing else, as Operations does. */
export const READER: ImprovementViewer = {
  ...CEO,
  userId: 'user_operations',
  mayReadReports: false,
  mayTriage: false,
  mayEngineer: false,
  mayApprove: false,
  mayApproveHigh: false,
  mayConfigure: false,
  feedbackHref: null,
};

/** Sorts reports and problems, and decides nothing about security or money, as Support does. */
export const SUPPORT: ImprovementViewer = {
  ...READER,
  userId: 'user_support',
  mayReadReports: true,
  mayTriage: true,
};

export const FIX: ImprovementFixView = {
  id: 'fix-1',
  issueId: ISSUE_ID,
  issueRef: 'AGI-42',
  taskId: 'task-1',
  branch: 'improvement/agi-42-fix-1',
  pullRequestNumber: 812,
  pullRequestUrl: 'https://github.com/o/r/pull/812',
  state: 'open',
  headSha: HEAD,
  mergeSha: null,
  mergedAt: null,
  checks: 'passing',
  riskClass: 'high',
  riskReasons: ['model routing'],
  changedFiles: ['packages/ai/routing/src/choose.ts', 'packages/ai/routing/src/choose.test.ts'],
  regressionTests: ['packages/ai/routing/src/choose.test.ts'],
  testsFailWithoutFix: true,
  notAsRecorded: null,
  mergedOutside: false,
  releases: [],
};

export const APPROVAL: ImprovementApprovalView = {
  id: '11111111-6f3b-4c0a-9f36-6b3e1f2a7c57',
  issueId: ISSUE_ID,
  issueRef: 'AGI-42',
  issueTitle: 'Choosing a model does not change the route',
  action: 'merge',
  state: 'pending',
  riskClass: 'high',
  reasons: ['a high-risk change always needs the CEO'],
  headSha: HEAD,
  fix: FIX,
  requestedAt: '2026-12-26T11:30:00.000Z',
  decidedBy: null,
  decidedAt: null,
  note: null,
};

export const TASK: ImprovementTaskView = {
  id: '22222222-6f3b-4c0a-9f36-6b3e1f2a7c57',
  issueId: ISSUE_ID,
  issueRef: 'AGI-42',
  issueTitle: 'Choosing a model does not change the route',
  kind: 'fix',
  state: 'running',
  agent: 'software_engineer',
  attempt: 2,
  runnerId: 'mac-studio',
  budgetMicrousd: 5_000_000,
  spentMicrousd: 1_250_000,
  failureReason: null,
  cancelRequested: false,
  createdAt: '2026-12-26T11:40:00.000Z',
  startedAt: '2026-12-26T11:45:00.000Z',
  finishedAt: null,
  steps: [
    {
      step: 'tests',
      state: 'failed',
      summary: 'One test failed.',
      command: 'pnpm test packages/ai/routing',
      exitCode: 1,
      durationMs: 65_000,
      costMicrousd: 0,
      outputTail: 'expected 2, got 3',
      createdAt: '2026-12-26T11:50:00.000Z',
    },
  ],
};

export const REPORT: ImprovementReportView = {
  id: '33333333-6f3b-4c0a-9f36-6b3e1f2a7c57',
  origin: 'feedback',
  feedbackId: 'feedback-1',
  ticketId: null,
  state: 'analyzed',
  surface: 'web',
  appVersion: null,
  kind: 'bug',
  severity: 'high',
  confidence: 0.92,
  observed: 'The reply comes from the earlier model.',
  expected: null,
  proposedByCustomer: null,
  verdict: 'duplicate_open',
  verdictReason: 'The same cause as AGI-42.',
  issueId: ISSUE_ID,
  issueRef: 'AGI-42',
  issueTitle: 'Choosing a model does not change the route',
  issueKind: 'bug',
  suspicious: false,
  questions: [],
  failureReason: null,
  costMicrousd: 900,
  customerNotifiedAt: null,
  createdAt: '2026-12-26T10:00:00.000Z',
  analyzedAt: '2026-12-26T10:01:00.000Z',
};

export const ISSUE_ROW: ConsoleIssueRow = {
  id: ISSUE_ID,
  ref: 'AGI-42',
  title: 'Choosing a model does not change the route',
  kind: 'bug',
  severity: 'high',
  status: 'confirmed',
  surfaces: ['web', 'desktop'],
  components: ['composer'],
  riskClass: 'high',
  reportCount: 7,
  accountCount: 5,
  assigneeUserId: null,
  assigneeName: null,
  assignedAgent: null,
  agentsWaitForPerson: false,
  reopenedCount: 1,
  lastReportedAt: '2026-12-26T10:00:00.000Z',
  updatedAt: '2026-12-26T11:00:00.000Z',
  version: 4,
};

export const ISSUE: ConsoleIssueDetail = {
  ...ISSUE_ROW,
  problem: 'The composer shows the new model and the reply comes from the old one.',
  expected: 'The next message goes to the model that was chosen.',
  reproduction: null,
  rootCause: 'The route is read once when the chat opens.',
  resolution: null,
  duplicateOf: null,
  duplicates: [],
  relatedRecords: [],
  reports: [REPORT],
  events: [
    {
      id: 2,
      kind: 'status_changed',
      actorKind: 'agent',
      actorId: 'issue_investigator',
      actorName: null,
      fromStatus: 'investigating',
      toStatus: 'confirmed',
      note: 'The cause was found.',
      createdAt: '2026-12-26T11:00:00.000Z',
    },
  ],
  tasks: [],
  fixes: [],
  approvals: [],
  allowedStatuses: ['awaiting_reproduction', 'not_planned'],
  pausedComponents: [],
  notifiedReports: 0,
};

export const OVERVIEW: ConsoleOverview = {
  engine: {
    enabled: true,
    engineering: 'fix',
    autoMerge: 'none',
    runnerSeenAt: '2026-12-26T11:58:00.000Z',
    pausedAreas: [],
  },
  attention: [
    {
      kind: 'support',
      level: 'critical',
      title: '2 support cases are past the reply deadline',
      detail: 'A customer is waiting for a person.',
      count: 2,
      href: '/admin/support?view=overdue',
    },
  ],
  day: {
    reports: 12,
    analyzed: 11,
    newIssues: 2,
    duplicates: 8,
    regressions: 1,
    tasksSucceeded: 3,
    tasksFailed: 1,
    fixesMerged: 1,
    issuesResolved: 1,
    spentMicrousd: 2_300_000,
  },
  economics: {
    windowDays: 30,
    costPerReportMicrousd: 900,
    costPerInvestigationMicrousd: null,
    costPerResolvedIssueMicrousd: 2_000_000,
    triageMicrousd: 90_000,
    engineeringMicrousd: 12_000_000,
  },
  trends: {
    surfaces: [{ surface: 'web', reports: 12, open: 3 }],
    kinds: [{ kind: 'bug', reports: 9 }],
  },
  answers: { helpful: 40, unhelpful: 6 },
};

export const AGENT: ImprovementAgentView = {
  key: 'software_engineer',
  name: 'Software engineer',
  role: 'Writes the change and a test that fails without it.',
  tools: ['Read and edit files in its own copy of the repository'],
  limits: ['Never merges or deploys'],
  enabled: true,
  modelTier: 'frontier',
  modelTiers: ['balanced', 'frontier'],
  instructions: '',
  instructionsEditable: true,
  dailyBudgetMicrousd: 40_000_000,
  spentTodayMicrousd: 1_250_000,
  running: 1,
  completed30d: 9,
  failed30d: 2,
  costPerTaskMicrousd: 1_100_000,
  version: 0,
  updatedAt: null,
};

export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });

export function renderConsole(ui: ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

export interface SentRequest {
  method: string;
  path: string;
  body: unknown;
}

/**
 * Answers the console's requests from a table of `METHOD path` to an answer, and keeps what
 * was sent. A request no entry names fails the way an unknown route does.
 */
export function consoleServer(answers: Readonly<Record<string, () => Response>>) {
  const sent: SentRequest[] = [];
  const fetchMock = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input), 'https://agiworkforce.test');
    const method = init?.method ?? 'GET';
    const path = url.pathname.replace('/api/admin/improvement', '');
    sent.push({
      method,
      path: `${path}${url.search}`,
      body: init?.body ? JSON.parse(String(init.body)) : null,
    });
    const answer = answers[`${method} ${path}`];
    return answer ? answer() : json({ error: { message: 'Not found' } }, 404);
  };
  return { fetchMock, sent, writes: () => sent.filter((request) => request.method !== 'GET') };
}
