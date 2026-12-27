import {
  IMPROVEMENT_ISSUE_KINDS,
  IMPROVEMENT_ISSUE_STATUSES,
  IMPROVEMENT_SURFACES,
  IMPROVEMENT_VERDICTS,
  mayTransitionIssue,
  type ImprovementIssueStatus,
  type ImprovementSurface,
} from '@agiworkforce/cloud-contracts/improvement';
import { describe, expect, it } from 'vitest';

import {
  decideVerdict,
  startsIssue,
  type VerdictHistory,
  type VerdictIssue,
  type VerdictMatch,
  type VerdictRelease,
  type VerdictReport,
} from '../verdict';

const RELEASED = new Date('2026-12-20T10:00:00Z');
const BEFORE = new Date('2026-12-19T10:00:00Z');
const AFTER = new Date('2026-12-21T10:00:00Z');
const FIX_COMMIT = 'c'.repeat(40);

const report = (over: Partial<VerdictReport> = {}): VerdictReport => ({
  kind: 'bug',
  surface: 'web',
  appVersion: null,
  releaseSha: null,
  writtenAt: AFTER,
  enoughInformation: true,
  ...over,
});

const release = (over: Partial<VerdictRelease> = {}): VerdictRelease => ({
  surface: 'web',
  state: 'released',
  version: '2.4.0',
  commitSha: FIX_COMMIT,
  releasedAt: RELEASED,
  ...over,
});

const issue = (status: ImprovementIssueStatus, over: Partial<VerdictIssue> = {}): VerdictIssue => ({
  status,
  surfaces: ['web'],
  statusChangedAt: RELEASED,
  releases: null,
  ...over,
});

const onIssue = (
  found: VerdictIssue,
  over: { confidence?: number; sameCause?: boolean } = {},
): VerdictMatch => ({ type: 'issue', issue: found, confidence: 0.95, sameCause: true, ...over });

const onRecord = (record: Partial<VerdictHistory>, sameCause = true): VerdictMatch => ({
  type: 'history',
  record: { state: 'merged', releasedOn: [], occurredAt: RELEASED, ...record },
  confidence: 0.95,
  sameCause,
});

const decide = (match: VerdictMatch | null, over: Partial<VerdictReport> = {}) =>
  decideVerdict({ report: report(over), match, threshold: 0.8 }).verdict;

const OPEN: ImprovementIssueStatus[] = [
  'new',
  'awaiting_investigation',
  'investigating',
  'confirmed',
  'awaiting_reproduction',
  'ready_for_engineering',
  'in_progress',
  'awaiting_verification',
  'pull_request_open',
  'awaiting_approval',
  'reopened',
];
const DELIVERED: ImprovementIssueStatus[] = [
  'merged',
  'awaiting_deployment',
  'deployed',
  'monitoring',
  'resolved',
  'already_resolved',
];

describe('a report that matches nothing for certain', () => {
  it.each([null, 0, 0.5, 0.79])('starts a problem of its own at certainty %s', (confidence) => {
    const match = confidence === null ? null : onIssue(issue('confirmed'), { confidence });
    expect(decide(match)).toBe('new_problem');
    expect(decide(match, { kind: 'feature_request' })).toBe('feature_request');
    expect(decide(match, { enoughInformation: false })).toBe('unclassified');
    expect(decide(match, { kind: 'unclear' })).toBe('unclassified');
  });

  it('links a likeness to a problem of another app, and none within one app', () => {
    const open = issue('confirmed');
    const unsure = { confidence: 0.6 };
    expect(decide(onIssue(open, unsure), { surface: 'cli' })).toBe('other_surface');
    expect(decide(onIssue(open, { confidence: 0.49 }), { surface: 'cli' })).toBe('new_problem');
    expect(decide(onIssue(open, unsure))).toBe('new_problem');
    expect(decide(onIssue(open, unsure), { surface: 'other' })).toBe('new_problem');
    expect(decide(onIssue(open, unsure), { surface: 'cli', kind: 'feature_request' })).toBe(
      'feature_request',
    );
  });

  it('joins at exactly the threshold', () => {
    expect(decide(onIssue(issue('confirmed'), { confidence: 0.8 }))).toBe('duplicate_open');
  });
});

describe('a report about a problem that is still open', () => {
  it.each(OPEN)('joins it while it is %s', (status) => {
    expect(decide(onIssue(issue(status)))).toBe('duplicate_open');
    // The same cause on another app joins too: the app is added to the problem.
    expect(decide(onIssue(issue(status)), { surface: 'cli' })).toBe('duplicate_open');
    // An older fix that came back does not make an open problem a fixed one.
    expect(decide(onIssue(issue(status, { releases: [release()] })))).toBe('duplicate_open');
  });

  it('joins one a person decided not to change, and never reopens it', () => {
    expect(decide(onIssue(issue('not_planned')))).toBe('duplicate_open');
  });

  it('is told apart from the same symptom with another cause', () => {
    const other = onIssue(issue('confirmed'), { sameCause: false });
    expect(decide(other, { surface: 'mobile' })).toBe('other_surface');
    expect(decide(other)).toBe('new_problem');
    expect(decide(other, { surface: 'other' })).toBe('new_problem');
    expect(decide(other, { surface: 'mobile', kind: 'feature_request' })).toBe('feature_request');
    expect(decide(other, { surface: 'mobile', enoughInformation: false })).toBe('unclassified');
  });
});

describe('a report about a problem with a merged fix', () => {
  it.each(DELIVERED)('compares the reporter with the release while it is %s', (status) => {
    const on = (over: Partial<VerdictRelease>) =>
      onIssue(issue(status, { releases: [release(over)] }));

    expect(decide(on({ state: 'waiting', releasedAt: null }))).toBe('fix_not_deployed');
    expect(decide(on({ state: 'rolled_back' }))).toBe('fix_not_deployed');
    expect(decide(on({}), { writtenAt: AFTER })).toBe('regression');
    expect(decide(on({}), { writtenAt: RELEASED })).toBe('regression');
    expect(decide(on({}), { writtenAt: BEFORE })).toBe('fixed_and_deployed');
    // The deployment that answered is the one with the fix, whatever the clocks say.
    expect(decide(on({}), { writtenAt: BEFORE, releaseSha: FIX_COMMIT.slice(0, 12) })).toBe(
      'regression',
    );
    expect(decide(on({}), { surface: 'mobile' })).toBe('other_surface');
  });

  it.each<ImprovementSurface>(['desktop', 'vscode', 'cli', 'chrome', 'mobile'])(
    'reads the version of the %s app and not the time',
    (surface) => {
      const match = onIssue(issue('resolved', { releases: [release({ surface })] }));
      const from = (appVersion: string | null, writtenAt = AFTER) =>
        decide(match, { surface, appVersion, writtenAt });
      expect(from('2.3.9')).toBe('fixed_and_deployed');
      expect(from('2.4.0')).toBe('regression');
      expect(from('2.10.0')).toBe('regression');
      expect(from('2.4.0-beta.1')).toBe('fixed_and_deployed');
      // A release is seen a little after it ships, so a version that holds it wins over the time.
      expect(from('2.4.0', BEFORE)).toBe('regression');
      // Unknown counts as holding it, unless no build could have held it yet.
      expect(from(null)).toBe('regression');
      expect(from('nightly build')).toBe('regression');
      expect(from(null, BEFORE)).toBe('fixed_and_deployed');
    },
  );

  it('does not judge a release whose own version nobody recorded by the version', () => {
    const match = onIssue(
      issue('resolved', { releases: [release({ surface: 'cli', version: null })] }),
    );
    expect(decide(match, { surface: 'cli', appVersion: '1.0.0' })).toBe('regression');
    expect(decide(match, { surface: 'cli', appVersion: '1.0.0', writtenAt: BEFORE })).toBe(
      'fixed_and_deployed',
    );
  });

  it('asks every app of the fix when the report names none', () => {
    const both = (cli: Partial<VerdictRelease>) =>
      onIssue(issue('monitoring', { releases: [release(), release({ surface: 'cli', ...cli })] }));
    expect(decide(both({}), { surface: 'other' })).toBe('regression');
    expect(decide(both({}), { surface: 'other', writtenAt: BEFORE })).toBe('fixed_and_deployed');
    expect(decide(both({ state: 'waiting' }), { surface: 'other' })).toBe('fix_not_deployed');
  });

  it('reads one app of a fix that is live on another', () => {
    const match = onIssue(
      issue('awaiting_deployment', {
        releases: [release(), release({ surface: 'cli', state: 'waiting', releasedAt: null })],
      }),
    );
    expect(decide(match, { surface: 'web' })).toBe('regression');
    expect(decide(match, { surface: 'cli', appVersion: '9.9.9' })).toBe('fix_not_deployed');
  });
});

describe('a report about a problem closed without a fix on record', () => {
  it('counts as coming back only when it was written after the closing', () => {
    expect(decide(onIssue(issue('already_resolved')))).toBe('regression');
    expect(decide(onIssue(issue('already_resolved')), { writtenAt: BEFORE })).toBe(
      'duplicate_open',
    );
    expect(decide(onIssue(issue('resolved')))).toBe('regression');
  });

  it('waits for the release when only the merge is known', () => {
    expect(decide(onIssue(issue('merged')))).toBe('fix_not_deployed');
    expect(decide(onIssue(issue('awaiting_deployment')))).toBe('fix_not_deployed');
  });
});

describe('a wish', () => {
  it('never reopens anything', () => {
    const wish = { kind: 'feature_request' } as const;
    for (const status of IMPROVEMENT_ISSUE_STATUSES) {
      for (const releases of [null, [release()], [release({ surface: 'cli' })]]) {
        const verdict = decide(onIssue(issue(status, { releases })), wish);
        expect(verdict).not.toBe('regression');
      }
    }
    expect(decide(onIssue(issue('resolved', { releases: [release()] })), wish)).toBe(
      'fixed_and_deployed',
    );
    expect(decide(onIssue(issue('confirmed')), wish)).toBe('duplicate_open');
  });
});

describe('a report about a repository record', () => {
  it.each([
    [{ state: 'open' }, AFTER, 'new_problem'],
    [{ state: 'closed' }, AFTER, 'new_problem'],
    [{ state: 'merged' }, AFTER, 'fix_not_deployed'],
    [{ state: 'released', releasedOn: ['cli'] }, AFTER, 'fix_not_deployed'],
    [{ state: 'merged', releasedOn: ['web'] }, AFTER, 'regression'],
    [{ state: 'released', releasedOn: ['web'] }, BEFORE, 'fixed_and_deployed'],
    [{ state: 'released', releasedOn: ['web'], occurredAt: null }, AFTER, 'regression'],
  ] as const)('reads %o as %s says', (record, writtenAt, expected) => {
    expect(decide(onRecord(record as Partial<VerdictHistory>), { writtenAt })).toBe(expected);
  });

  it('needs the same cause', () => {
    expect(decide(onRecord({ state: 'released', releasedOn: ['web'] }, false))).toBe('new_problem');
  });

  it('always starts a problem, because a record is not one', () => {
    for (const found of IMPROVEMENT_VERDICTS) {
      expect(startsIssue(found, 'history')).toBe(found !== 'unclassified');
    }
  });
});

describe('every combination', () => {
  const releaseSets: (VerdictRelease[] | null)[] = [
    null,
    [],
    [release()],
    [release({ state: 'waiting', releasedAt: null })],
    [release({ state: 'rolled_back' })],
    [release({ releasedAt: null })],
    [release({ surface: 'cli' }), release({ surface: 'mobile', state: 'waiting' })],
  ];

  it('has one answer, with a reason, that the issue can follow', () => {
    let cases = 0;
    // Asserted once at the end: an assertion for each of the cases takes longer than the rule.
    const wrong: unknown[] = [];
    for (const status of IMPROVEMENT_ISSUE_STATUSES) {
      for (const releases of releaseSets) {
        for (const surface of IMPROVEMENT_SURFACES) {
          for (const kind of IMPROVEMENT_ISSUE_KINDS) {
            for (const writtenAt of [BEFORE, AFTER]) {
              for (const appVersion of [null, '2.3.0', '2.4.0', '…']) {
                for (const sameCause of [true, false]) {
                  const { verdict, reason } = decideVerdict({
                    report: report({ surface, kind, writtenAt, appVersion }),
                    match: onIssue(issue(status, { releases }), { sameCause }),
                    threshold: 0.8,
                  });
                  cases += 1;
                  const answered = IMPROVEMENT_VERDICTS.includes(verdict) && reason.length > 10;
                  // Only something finished comes back, and it must be able to.
                  const mayComeBack =
                    mayTransitionIssue(status, 'reopened') &&
                    kind !== 'feature_request' &&
                    sameCause;
                  if (!answered || (verdict === 'regression' && !mayComeBack)) {
                    wrong.push({ status, releases, surface, kind, writtenAt, appVersion, verdict });
                  }
                }
              }
            }
          }
        }
      }
    }
    expect(cases).toBeGreaterThan(20_000);
    expect(wrong.slice(0, 5)).toEqual([]);
  });
});
