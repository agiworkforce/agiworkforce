import { describe, expect, it } from 'vitest';

import { feedbackReportBody, FeedbackReportIdSchema } from '../feedback-report';
import {
  IMPROVEMENT_CLOSED_STATUSES,
  IMPROVEMENT_CUSTOMER_STATUS,
  IMPROVEMENT_ISSUE_STATUSES,
  IMPROVEMENT_ISSUE_TRANSITIONS,
  mayTransitionIssue,
  FixResultSchema,
  RunnerFinishRequestSchema,
  RunnerFixObservationSchema,
  type ImprovementIssueStatus,
} from '../improvement';

function reachable(from: ImprovementIssueStatus): Set<ImprovementIssueStatus> {
  const seen = new Set<ImprovementIssueStatus>([from]);
  const queue = [from];
  while (queue.length > 0) {
    for (const next of IMPROVEMENT_ISSUE_TRANSITIONS[queue.pop()!]) {
      if (!seen.has(next)) {
        seen.add(next);
        queue.push(next);
      }
    }
  }
  return seen;
}

describe('issue transitions', () => {
  it('can reach every status from new', () => {
    expect([...reachable('new')].sort()).toEqual([...IMPROVEMENT_ISSUE_STATUSES].sort());
  });

  it('leaves a finished issue only by reopening it', () => {
    for (const status of IMPROVEMENT_CLOSED_STATUSES) {
      expect(IMPROVEMENT_ISSUE_TRANSITIONS[status]).toEqual(['reopened']);
    }
  });

  it('never skips the release or the watch on the way to resolved', () => {
    const into = IMPROVEMENT_ISSUE_STATUSES.filter((from) => mayTransitionIssue(from, 'resolved'));
    expect(into).toEqual(['monitoring']);
    expect(
      IMPROVEMENT_ISSUE_STATUSES.filter((from) => mayTransitionIssue(from, 'monitoring')),
    ).toEqual(['deployed']);
  });

  it('tells a customer a fix is out only after a release', () => {
    const released = IMPROVEMENT_ISSUE_STATUSES.filter((status) =>
      ['fix_released', 'fixed'].includes(IMPROVEMENT_CUSTOMER_STATUS[status]),
    );
    expect(released.sort()).toEqual(['deployed', 'monitoring', 'resolved']);
  });
});

const FIX = {
  summary: 'Keep the chosen model',
  rootCause: 'The route was read before the choice was stored.',
  changedFiles: ['apps/web/a.ts'],
  regressionTests: ['apps/web/a.test.ts'],
  testsFailWithoutFix: true,
  linesChanged: 4,
  baseSha: 'a'.repeat(40),
  headSha: 'b'.repeat(40),
  branch: 'improve/agi-1',
  pullRequest: { number: 7, url: 'https://github.com/o/r/pull/7' },
};

describe('runner bodies', () => {
  it('refuses a changed file outside the repository and a short commit', () => {
    expect(FixResultSchema.safeParse(FIX).success).toBe(true);
    expect(FixResultSchema.safeParse({ ...FIX, changedFiles: ['../x'] }).success).toBe(false);
    expect(FixResultSchema.safeParse({ ...FIX, changedFiles: ['/etc/passwd'] }).success).toBe(
      false,
    );
    expect(FixResultSchema.safeParse({ ...FIX, headSha: 'abc1234' }).success).toBe(false);
  });

  it('takes an engineering problem back to its open pull request, and no finished one', () => {
    const into = IMPROVEMENT_ISSUE_STATUSES.filter((from) =>
      mayTransitionIssue(from, 'pull_request_open'),
    );
    expect(into).toEqual([
      'ready_for_engineering',
      'in_progress',
      'awaiting_verification',
      'awaiting_approval',
    ]);
  });

  it('takes no words for the version of a release, because customers are shown it', () => {
    const observation = (version: string | null) => ({
      fixId: '0f9a4c1e-2d3b-4a5c-8e7f-001122334455',
      readAt: '2026-12-26T10:00:00.000Z',
      state: 'merged',
      headSha: 'b'.repeat(40),
      headBranch: 'improvement/agi-1-fix-1',
      headRepository: 'o/r',
      files: ['apps/web/a.ts'],
      checks: 'passing',
      mergeSha: 'c'.repeat(40),
      mergedAt: '2026-12-26T09:00:00Z',
      releases: [
        { surface: 'cli', state: 'released', version, commitSha: null, evidence: 'The tag.' },
      ],
    });
    const taken = (version: string | null) =>
      RunnerFixObservationSchema.safeParse(observation(version)).success;
    for (const version of [null, '2', '1.10.0', '1.2.3-beta.4', '2026.12.26']) {
      expect(taken(version), String(version)).toBe(true);
    }
    for (const version of ['call us', '1.0.0-call-us', '1.0.0-evil.example.test', 'v1.0.0', '1.']) {
      expect(taken(version), version).toBe(false);
    }
  });

  it('refuses a finish with no lease', () => {
    const body = { outcome: 'fixed', spentMicrousd: 1, result: FIX };
    expect(RunnerFinishRequestSchema.safeParse(body).success).toBe(false);
  });
});

describe('feedbackReportBody', () => {
  it('cuts what the server refuses by length and keeps the message whole', () => {
    const body = feedbackReportBody({
      reportId: '0f9a4c1e-2d3b-4a5c-8e7f-001122334455',
      source: 'cli',
      type: 'bug',
      subject: 's'.repeat(400),
      message: 'm'.repeat(9_000),
      occurredAt: '2026-12-26T00:00:00.000Z',
      platform: 'p'.repeat(300),
      version: '1.2.3',
      userAgent: 'u'.repeat(900),
    });
    expect(body.subject).toHaveLength(200);
    expect(body.message).toHaveLength(9_000);
    expect(body.metadata.platform).toHaveLength(100);
    expect(body.metadata.user_agent).toHaveLength(500);
    expect(FeedbackReportIdSchema.safeParse(body.report_id).success).toBe(true);
    expect('diagnostics' in body).toBe(false);
  });
});
