import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

import { expect, test, type Page } from '@playwright/test';

import { revokeHarnessSessions } from './qa-capability-harness';
import { openPersonaContext } from './support-harness';

/**
 * The product improvement console. A signed-out visitor is sent to sign in and every route
 * under it refuses them; signed in as the CEO, every part renders without moving sideways on
 * a narrow phone in both themes, and the parts change with the arrow keys. The answers of the
 * console's routes are given here, so each part shows long names, long paths and every
 * control whatever the database holds. It writes nothing.
 */

const PAGE = '/admin/improvement';
const API = '/api/admin/improvement';
const BASE_URL = process.env['PLAYWRIGHT_BASE_URL'] ?? 'http://localhost:3200';
const SHOTS = process.env['IMPROVEMENT_EVIDENCE_DIR'] ?? 'test-results/improvement-console';
const SCHEMES = ['light', 'dark'] as const;
const WIDTHS = [1440, 1024, 390, 320] as const;

const ISSUE_ID = '7c4a4c1e-6f3b-4c0a-9f36-6b3e1f2a7c57';
const COMMIT = 'abcdef1234567890abcdef1234567890abcdef12';
const LONG_PATH =
  'packages/ui/unified-chat/src/components/composer/a-very-long-folder-name/ModelPickerButton.tsx';
const TITLE = 'Choosing a model in the composer does not change the model that answers';
const AT = '2026-12-26T10:00:00.000Z';

const FIX = {
  id: 'fix-1',
  issueId: ISSUE_ID,
  issueRef: 'AGI-42',
  taskId: 'task-1',
  branch: 'improvement/agi-42-fix-1',
  pullRequestNumber: 812,
  pullRequestUrl: 'https://github.com/example/example/pull/812',
  state: 'open',
  headSha: COMMIT,
  mergeSha: null,
  mergedAt: null,
  checks: 'passing',
  riskClass: 'high',
  riskReasons: ['accounts, money, security or personal data'],
  changedFiles: Array.from({ length: 10 }, (_, index) => `${index}/${LONG_PATH}`),
  regressionTests: [LONG_PATH.replace('.tsx', '.test.tsx')],
  testsFailWithoutFix: true,
  releases: [
    {
      surface: 'web',
      state: 'waiting',
      version: null,
      commitSha: null,
      evidence: null,
      observedAt: AT,
    },
  ],
};

const APPROVAL = {
  id: '11111111-6f3b-4c0a-9f36-6b3e1f2a7c57',
  issueId: ISSUE_ID,
  issueRef: 'AGI-42',
  issueTitle: TITLE,
  action: 'merge',
  state: 'pending',
  riskClass: 'high',
  reasons: ['a high-risk change always needs the CEO', `shared or unlisted code (${LONG_PATH})`],
  headSha: COMMIT,
  fix: FIX,
  requestedAt: AT,
  decidedBy: null,
  decidedAt: null,
  note: null,
};

const TASK = {
  id: '22222222-6f3b-4c0a-9f36-6b3e1f2a7c57',
  issueId: ISSUE_ID,
  issueRef: 'AGI-42',
  issueTitle: TITLE,
  kind: 'fix',
  state: 'running',
  agent: 'software_engineer',
  attempt: 2,
  runnerId: 'runner',
  budgetMicrousd: 5_000_000,
  spentMicrousd: 1_250_000,
  failureReason: null,
  cancelRequested: false,
  createdAt: AT,
  startedAt: AT,
  finishedAt: null,
  steps: [
    {
      step: 'tests',
      state: 'failed',
      summary: 'One test failed.',
      command: `pnpm test ${LONG_PATH}`,
      exitCode: 1,
      durationMs: 65_000,
      costMicrousd: 0,
      outputTail: `expected 2, got 3 at ${LONG_PATH}:12:3`,
      createdAt: AT,
    },
  ],
};

const REPORT = {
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
  issueTitle: TITLE,
  suspicious: false,
  failureReason: null,
  costMicrousd: 900,
  customerNotifiedAt: null,
  createdAt: AT,
  analyzedAt: AT,
  source: { subject: 'Wrong model', message: 'w'.repeat(300), writtenAt: AT },
};

const ISSUE = {
  id: ISSUE_ID,
  ref: 'AGI-42',
  title: TITLE,
  kind: 'bug',
  severity: 'critical',
  status: 'awaiting_reproduction',
  surfaces: ['web', 'desktop', 'mobile'],
  components: ['composer', 'model-picker'],
  riskClass: 'high',
  reportCount: 7,
  accountCount: 5,
  assigneeUserId: null,
  assigneeName: null,
  assignedAgent: null,
  reopenedCount: 1,
  lastReportedAt: AT,
  updatedAt: AT,
  version: 4,
};

const ANSWERS: Readonly<Record<string, unknown>> = {
  '': {
    engine: {
      enabled: true,
      engineering: 'fix',
      autoMerge: 'low',
      runnerSeenAt: AT,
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
      kinds: [{ kind: 'account_billing', reports: 9 }],
    },
    answers: { helpful: 40, unhelpful: 6 },
  },
  '/approvals': {
    pending: [APPROVAL],
    decided: [{ ...APPROVAL, id: 'x', state: 'approved', decidedBy: 'CEO', decidedAt: AT }],
    deployments: [
      {
        id: 'd',
        commitSha: COMMIT,
        previousSha: null,
        state: 'rollback_failed',
        issueRefs: ['AGI-42', 'AGI-7'],
        evidence: 'Production still answers with the new commit.',
        createdAt: AT,
        finishedAt: AT,
      },
    ],
  },
  '/issues': {
    issues: [ISSUE],
    nextCursor: null,
    counts: { open: 1, looking: 1, fixing: 0, releasing: 0, finished: 0, all: 1 },
  },
  [`/issues/${ISSUE_ID}`]: {
    ...ISSUE,
    problem: 'The composer shows the new model and the reply comes from the old one.',
    expected: 'The next message goes to the model that was chosen.',
    reproduction: null,
    rootCause: `The route is read once in ${LONG_PATH}.`,
    resolution: null,
    duplicateOf: null,
    duplicates: [],
    relatedRecords: [],
    reports: [{ ...REPORT, source: null }],
    events: [],
    tasks: [TASK],
    fixes: [FIX],
    approvals: [APPROVAL],
    allowedStatuses: ['confirmed', 'not_planned'],
    notifiedReports: 0,
  },
  '/reports': {
    reports: [REPORT],
    nextCursor: null,
    counts: { all: 1, needs_person: 0, waiting: 0, sorted: 1, skipped: 0 },
    notTaken: 3,
  },
  '/tasks': {
    tasks: [TASK],
    nextCursor: null,
    counts: { active: 1, stopped: 0, finished: 0, all: 1 },
  },
  '/areas': {
    paused: [
      {
        area: 'model-picker',
        reason: 'A fix there came back after its release.',
        openedAt: AT,
        issueId: ISSUE_ID,
        issueRef: 'AGI-42',
        issueTitle: TITLE,
      },
    ],
  },
};

const PARTS: ReadonlyArray<{ name: string; search: string; shows: string }> = [
  { name: 'needs-you', search: '', shows: 'Last 24 hours' },
  { name: 'problems', search: '?section=problems', shows: TITLE },
  {
    name: 'problem',
    search: `?section=problems&issue=${ISSUE_ID}`,
    shows: 'The next message goes to the model that was chosen.',
  },
  { name: 'reports', search: '?section=reports', shows: 'What the analyst understood' },
  { name: 'engineering', search: '?section=engineering', shows: 'One test failed.' },
  { name: 'approvals', search: '?section=approvals', shows: 'Releases to the web' },
  // The AI employees come from the server: they are defined in code and need no row.
  { name: 'agents', search: '?section=agents', shows: 'What it can never do' },
];

async function answerFromHere(page: Page): Promise<void> {
  await page.route(`**${API}**`, async (route) => {
    const path = new URL(route.request().url()).pathname.replace(API, '');
    const answer = ANSWERS[path];
    if (route.request().method() !== 'GET') {
      await route.abort();
      return;
    }
    if (answer === undefined) await route.continue();
    else await route.fulfill({ json: answer });
  });
}

test.describe('the improvement console asks for an account first', () => {
  test('a signed-out visitor is sent to sign in, and nothing of the console renders', async ({
    page,
  }) => {
    await page.goto(PAGE, { waitUntil: 'domcontentloaded' });
    await expect(page).toHaveURL(/\/login\?/);
    await expect(page.getByRole('heading', { name: 'Product improvement' })).toHaveCount(0);
  });

  for (const path of ['', '/issues', '/reports', '/tasks', '/approvals', '/agents', '/areas']) {
    test(`GET ${API}${path} refuses a signed-out caller`, async ({ request }) => {
      const response = await request.fetch(`${BASE_URL}${API}${path}`);
      expect([401, 403, 404]).toContain(response.status());
    });
  }
});

test.describe('signed in as the CEO', () => {
  // llm-guardrail-allow: an opt-in run; the persona and its private state exist only on a machine set up for it.
  test.skip(
    !process.env['CLERK_SECRET_KEY'] || !process.env['AGI_QA_PRIVATE_DIR'],
    'needs the Clerk development secret and a private directory for persona state',
  );
  test.describe.configure({ mode: 'serial' });
  test.setTimeout(600_000);

  test.afterAll(async () => {
    await revokeHarnessSessions();
  });

  for (const scheme of SCHEMES) {
    test(`every part fits every width in ${scheme}`, async ({ browser }) => {
      mkdirSync(SHOTS, { recursive: true });
      const staff = await openPersonaContext(browser, 'ceo', BASE_URL);
      try {
        await staff.page.emulateMedia({ colorScheme: scheme });
        await answerFromHere(staff.page);
        for (const width of WIDTHS) {
          await staff.page.setViewportSize({ width, height: 900 });
          for (const part of PARTS) {
            await staff.page.goto(`${PAGE}${part.search}`, { waitUntil: 'domcontentloaded' });
            await expect(staff.page.getByText(part.shows).first()).toBeVisible({ timeout: 60_000 });
            const overflow = await staff.page.evaluate(
              () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
            );
            expect(overflow, `${part.name} at ${width}`).toBeLessThanOrEqual(0);
            await staff.page.screenshot({
              path: join(SHOTS, `${part.name}-${width}-${scheme}.png`),
              fullPage: true,
            });
          }
        }
      } finally {
        await staff.context.close();
      }
    });
  }

  test('the arrow keys move between the parts and keep the focus on the tab', async ({
    browser,
  }) => {
    const staff = await openPersonaContext(browser, 'ceo', BASE_URL);
    try {
      await answerFromHere(staff.page);
      await staff.page.goto(PAGE, { waitUntil: 'domcontentloaded' });
      await staff.page.getByRole('tab', { name: /Needs you/ }).focus();
      await staff.page.keyboard.press('ArrowRight');
      const problems = staff.page.getByRole('tab', { name: 'Problems' });
      await expect(problems).toHaveAttribute('aria-selected', 'true');
      await expect(problems).toBeFocused();
      await expect(staff.page).toHaveURL(/section=problems/);
    } finally {
      await staff.context.close();
    }
  });
});
