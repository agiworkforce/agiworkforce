// @vitest-environment node
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import {
  ImprovementIssueNotFoundError,
  lockIssue,
  mergeIssueInto,
  type IssueActor,
} from '../../issue-service';
import {
  moveReport,
  ReportChangedError,
  ReportNotPossibleError,
  retryReport,
  skipReport,
  splitReport,
} from '../corrections';
import { IntakeFixture, LIVE_DATABASE_URL } from './live-intake';

vi.mock('server-only', () => ({}));

/** What a person changes about how a report was sorted, on PostgreSQL. */

const STAFF: IssueActor = { kind: 'staff', id: 'user_corrects' };

let fixture: IntakeFixture;
let db: DatabaseAdapter;

beforeAll(async () => {
  if (!LIVE_DATABASE_URL) return;
  fixture = await IntakeFixture.create(LIVE_DATABASE_URL);
  db = fixture.db;
}, 60_000);
afterAll(async () => fixture?.close());

/** A report the analyst put on an issue. */
async function sortedReport(issueId: string | null, over: Record<string, unknown> = {}) {
  const reportId = await fixture.addReport({ message: 'It fails.' });
  const values = {
    state: 'analyzed',
    kind: 'bug',
    severity: 'medium',
    observed: `The ${fixture.tag} list is empty after a reload. It fills again later.`,
    verdict: 'duplicate_open',
    suspicious: false,
    ...over,
  };
  await db.execute(
    `update public.improvement_reports
        set state = $2, kind = $3, severity = $4, observed = $5, verdict = $6, suspicious = $7,
            issue_id = $8::uuid, analyzed_at = now(), attempts = 1
      where id = $1::uuid`,
    [
      reportId,
      values.state,
      values.kind,
      values.severity,
      values.observed,
      values.verdict,
      values.suspicious,
      issueId,
    ],
  );
  return reportId;
}

const kindsOf = async (issueId: string) =>
  (await fixture.events(issueId)).map((event) => event.kind);

// llm-guardrail-allow: needs a loopback AGI_LIVE_DATABASE_URL with the migrated schema, which ci.yml js-verify sets; row locks and check constraints are the subject.
describe.skipIf(!LIVE_DATABASE_URL)('correcting a report on PostgreSQL', () => {
  it('moves it, says who did, and tells both problems', async () => {
    const from = await fixture.addIssue({ title: `Wrong ${fixture.tag} one` });
    const to = await fixture.addIssue({
      title: `Right ${fixture.tag} one`,
      surfaces: ['cli'],
      status: 'resolved',
    });
    await fixture.addFix(to, { surface: 'web', liveMinutes: 60 });
    const reportId = await sortedReport(from);
    await db.transaction((tx) => moveReport(tx, { reportId, issueId: to, actor: STAFF }));

    expect(await fixture.report(reportId)).toMatchObject({
      issue_id: to,
      state: 'analyzed',
      verdict: 'regression',
      corrected_by: 'user_corrects',
      corrected_at: expect.any(Date),
    });
    expect(await kindsOf(from)).toEqual(['report_moved_out']);
    expect(await kindsOf(to)).toEqual(['report_moved_in']);
    // The person decides whether it reopens.
    expect(await fixture.issue(to)).toMatchObject({ status: 'resolved' });
    expect(((await fixture.issue(to))['surfaces'] as string[]).sort()).toEqual(['cli', 'web']);

    // Moved to where it is already: nothing happens, and nothing is recorded.
    await db.transaction((tx) => moveReport(tx, { reportId, issueId: to, actor: STAFF }));
    expect(await kindsOf(to)).toEqual(['report_moved_in']);
  });

  it('follows a merged problem to the one that is left', async () => {
    const kept = await fixture.addIssue({ title: `Kept ${fixture.tag}` });
    const folded = await fixture.addIssue({ title: `Folded ${fixture.tag}` });
    await db.transaction((tx) =>
      mergeIssueInto(tx, { issueId: folded, targetIssueId: kept, actor: STAFF }),
    );
    const reportId = await sortedReport(null, {
      state: 'needs_information',
      verdict: 'unclassified',
    });
    await db.transaction((tx) => moveReport(tx, { reportId, issueId: folded, actor: STAFF }));
    expect(await fixture.report(reportId)).toMatchObject({ issue_id: kept, state: 'analyzed' });
  });

  it('refuses a problem or a report that does not exist', async () => {
    const reportId = await sortedReport(null);
    const missing = '00000000-0000-4000-8000-000000000000';
    await expect(
      db.transaction((tx) => moveReport(tx, { reportId, issueId: missing, actor: STAFF })),
    ).rejects.toBeInstanceOf(ImprovementIssueNotFoundError);
    await expect(
      db.transaction((tx) => skipReport(tx, { reportId: missing, actor: STAFF })),
    ).rejects.toBeInstanceOf(ReportNotPossibleError);
  });

  it('gives a report a problem of its own', async () => {
    const from = await fixture.addIssue({ title: `Shared ${fixture.tag}` });
    const reportId = await sortedReport(from);
    await expect(
      db.transaction((tx) => splitReport(tx, { reportId, actor: STAFF })),
    ).rejects.toThrow('This is already the only report on its problem.');

    await sortedReport(from);
    const made = await db.transaction((tx) => splitReport(tx, { reportId, actor: STAFF }));
    expect(made).toMatchObject({
      title: `The ${fixture.tag} list is empty after a reload`,
      status: 'awaiting_investigation',
      surfaces: ['web'],
    });
    expect(await fixture.report(reportId)).toMatchObject({
      issue_id: made.id,
      verdict: 'new_problem',
      corrected_by: 'user_corrects',
    });
    expect(await kindsOf(from)).toEqual(['report_moved_out']);

    // One that tries to direct an agent starts no work on its own either way.
    await sortedReport(from);
    const suspicious = await sortedReport(from, { suspicious: true });
    const waiting = await db.transaction((tx) =>
      splitReport(tx, { reportId: suspicious, actor: STAFF }),
    );
    expect(waiting.status).toBe('new');

    const unread = await fixture.addReport({ message: 'Not read yet.' });
    await expect(
      db.transaction((tx) => splitReport(tx, { reportId: unread, actor: STAFF })),
    ).rejects.toBeInstanceOf(ReportNotPossibleError);
  });

  it('has a report read again from the start', async () => {
    const from = await fixture.addIssue({ title: `Misread ${fixture.tag}` });
    const reportId = await sortedReport(from);
    await db.transaction((tx) => retryReport(tx, { reportId, actor: STAFF }));
    expect(await fixture.report(reportId)).toMatchObject({
      state: 'pending',
      issue_id: null,
      observed: null,
      verdict: null,
      attempts: 0,
      analyzed_at: null,
      corrected_by: 'user_corrects',
    });
    const jobs = await fixture.jobsOf(reportId);
    expect(jobs).toHaveLength(1);
    expect(await kindsOf(from)).toEqual(['report_moved_out']);

    // Asked again after that reading failed, it gets a job of its own again.
    await db.execute(
      `update public.improvement_reports set state = 'failed', failure_reason = 'x' where id = $1::uuid`,
      [reportId],
    );
    await db.transaction((tx) => retryReport(tx, { reportId, actor: STAFF }));
    expect(await fixture.jobsOf(reportId)).toHaveLength(2);
  });

  it('sets a report aside', async () => {
    const from = await fixture.addIssue({ title: `Noise ${fixture.tag}` });
    const reportId = await sortedReport(from);
    await db.transaction((tx) => skipReport(tx, { reportId, actor: STAFF }));
    await db.transaction((tx) => skipReport(tx, { reportId, actor: STAFF }));
    expect(await fixture.report(reportId)).toMatchObject({ state: 'skipped', issue_id: null });
    expect(await kindsOf(from)).toEqual(['report_moved_out']);
  });

  it('takes the problems in the order a merge does, so neither blocks the other for good', async () => {
    const [lower, higher] = (
      await Promise.all([1, 2].map((n) => fixture.addIssue({ title: `Order ${fixture.tag} ${n}` })))
    ).sort() as [string, string];
    const reportId = await sortedReport(higher);
    let moving: Promise<void> = Promise.resolve();
    await db.transaction(async (tx) => {
      await lockIssue(tx, lower);
      moving = db.transaction((other) =>
        moveReport(other, { reportId, issueId: lower, actor: STAFF }),
      );
      await new Promise((resolve) => setTimeout(resolve, 200));
      // Had the move taken the higher one first, the two would now wait for each other.
      await lockIssue(tx, higher);
    });
    await moving;
    expect(await fixture.report(reportId)).toMatchObject({ issue_id: lower });
  });

  it('refuses a correction of a report that moved in the meantime', async () => {
    const [first, second, third] = await Promise.all(
      [1, 2, 3].map((n) => fixture.addIssue({ title: `Race ${fixture.tag} ${n}` })),
    );
    const reportId = await sortedReport(first!);
    let late: Promise<unknown> = Promise.resolve();
    await db.transaction(async (tx) => {
      await moveReport(tx, { reportId, issueId: second!, actor: STAFF });
      late = db
        .transaction((other) => moveReport(other, { reportId, issueId: third!, actor: STAFF }))
        .catch((error: unknown) => error);
      await new Promise((resolve) => setTimeout(resolve, 200));
    });
    expect(await late).toBeInstanceOf(ReportChangedError);
    expect(await fixture.report(reportId)).toMatchObject({ issue_id: second });
  });
});
