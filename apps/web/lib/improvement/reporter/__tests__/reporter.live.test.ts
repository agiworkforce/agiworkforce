// @vitest-environment node
import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDatabaseClient, type DatabaseAdapter } from '@agiworkforce/data-layer';
import type {
  ImprovementIssueStatus,
  ImprovementReleaseState,
  ImprovementSurface,
} from '@agiworkforce/cloud-contracts/improvement';

type NeonDbModule = typeof import('@/lib/server/neon-db');
type SettingsModule = typeof import('../../settings');
type PushModule = typeof import('@/lib/services/push-notification-service');

/**
 * What a reporter sees, says and is told, against PostgreSQL: only their own reports, a public
 * status that never runs ahead of the release on their app, a problem that comes back pausing
 * its area, and one notice that is not sent when the release was taken back.
 */
const connectionString = process.env['AGI_LIVE_DATABASE_URL'];

let db: DatabaseAdapter;
const mocks = vi.hoisted(() => ({
  engineOn: vi.fn(async () => true),
  settings: vi.fn(async () => ({ notifyReporters: true })),
  push: vi.fn(async (..._args: unknown[]) => ({ sent: 0, invalidated: 0 })),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<NeonDbModule>()),
  getNeonDb: () => db,
}));
vi.mock('../../settings', async (importOriginal) => ({
  ...(await importOriginal<SettingsModule>()),
  improvementEngineOn: mocks.engineOn,
  readImprovementSettings: mocks.settings,
}));
vi.mock('@/lib/services/push-notification-service', async (importOriginal) => ({
  ...(await importOriginal<PushModule>()),
  sendPushToUser: mocks.push,
}));

import { notifyReporterJob } from '../../notices/notify-reporter-job';
import {
  FixNotReleasedError,
  listReportedProblems,
  ReportedProblemMovedError,
  reportStillHappens,
  ReportedProblemNotFoundError,
} from '..';

const RUN = randomUUID().slice(0, 8);
const ANA = `reporter_ana_${RUN}`;
const BEN = `reporter_ben_${RUN}`;
const AREA = `area-${RUN}`;
const issues: string[] = [];
let pullRequest = Math.floor(Math.random() * 1_000_000_000) + 1_000_000;

async function problem(status: ImprovementIssueStatus, kind = 'bug'): Promise<string> {
  const [row] = await db.query<{ id: string }>(
    `insert into public.improvement_issues
       (title, kind, severity, status, problem, surfaces, components, resolved_at)
     values ('Internal title nobody outside sees', $3, 'medium', $1::text, 'Internal description',
             array['desktop'], array[$2], case when $1::text = 'resolved' then now() end)
     returning id`,
    [status, AREA, kind],
  );
  issues.push(row!.id);
  return row!.id;
}

async function report(
  userId: string,
  issueId: string | null,
  options: { surface?: ImprovementSurface; suspicious?: boolean; message?: string } = {},
): Promise<string> {
  const surface = options.surface ?? 'desktop';
  const [feedback] = await db.query<{ id: string }>(
    `insert into public.feedback (user_id, subject, message, metadata)
     values ($1, 'Something is broken · Desktop app', $2, $3::jsonb) returning id`,
    [
      userId,
      options.message ?? 'Export is empty\nThe file has no chats in it.',
      JSON.stringify({ type: 'bug', source: surface }),
    ],
  );
  if (issueId === null) return feedback!.id;
  const [row] = await db.query<{ id: string }>(
    `insert into public.improvement_reports
       (origin, feedback_id, state, surface, issue_id, suspicious, analyzed_at)
     values ('feedback', $1::uuid, 'analyzed', $2, $3::uuid, $4, now()) returning id`,
    [feedback!.id, surface, issueId, options.suspicious ?? false],
  );
  return row!.id;
}

async function mergedFix(
  issueId: string,
  releases: Partial<Record<ImprovementSurface, [ImprovementReleaseState, string | null]>>,
): Promise<void> {
  pullRequest += 1;
  const sha = 'a'.repeat(40);
  const [fix] = await db.query<{ id: string }>(
    `insert into public.improvement_fixes
       (issue_id, branch, pull_request_number, pull_request_url, state, base_sha, head_sha,
        merge_sha, merged_at, risk_class, changed_files, summary)
     values ($1::uuid, 'improvement/x', $2, 'https://example.test/1', 'merged', $3, $3, $3, now(),
             'low', array['a.ts'], 'x') returning id`,
    [issueId, pullRequest, sha],
  );
  for (const [surface, [state, version]] of Object.entries(releases)) {
    await db.execute(
      `insert into public.improvement_fix_releases (fix_id, surface, state, version, evidence, released_at)
       values ($1::uuid, $2, $3::text, $4, 'seen', case when $3::text = 'released' then now() end)`,
      [fix!.id, surface, state, version],
    );
  }
}

async function statusOf(issueId: string): Promise<string> {
  const [row] = await db.query<{ status: string }>(
    'select status from public.improvement_issues where id = $1::uuid',
    [issueId],
  );
  return row!.status;
}

const say = (reportId: string, userId: string) =>
  db.transaction((tx) => reportStillHappens(tx, { reportId, userId }));

const tell = (reportId: unknown) =>
  notifyReporterJob({ db, job: { payload: { reportId } } } as never);

async function notices(userId: string) {
  return db.query<{ title: string; message: string; target_kind: string; target_id: string }>(
    `select title, message, target_kind, target_id from public.notifications where user_id = $1`,
    [userId],
  );
}

// llm-guardrail-allow: needs a loopback AGI_LIVE_DATABASE_URL with the migrated schema, which ci.yml js-verify sets; whose reports are read and what a release proves is decided in SQL a fake adapter never runs.
describe.skipIf(!connectionString)('what a reporter sees and is told', { timeout: 60_000 }, () => {
  beforeAll(async () => {
    db = createDatabaseClient({ provider: 'postgres', connectionString: connectionString! });
    await db.execute(`insert into public.profiles (id) select unnest($1::text[])`, [[ANA, BEN]]);
  });

  beforeEach(async () => {
    vi.clearAllMocks();
    mocks.engineOn.mockResolvedValue(true);
    mocks.settings.mockResolvedValue({ notifyReporters: true });
    mocks.push.mockResolvedValue({ sent: 0, invalidated: 0 });
    await db.execute('delete from public.feedback where user_id = any($1::text[])', [[ANA, BEN]]);
    await db.execute('delete from public.notifications where user_id = any($1::text[])', [
      [ANA, BEN],
    ]);
    await db.execute('delete from public.improvement_area_pauses where area = $1', [AREA]);
  });

  afterAll(async () => {
    if (!db) return;
    await db.execute('delete from public.improvement_area_pauses where area = $1', [AREA]);
    await db.execute('delete from public.feedback where user_id = any($1::text[])', [[ANA, BEN]]);
    await db.execute('delete from public.improvement_issues where id = any($1::uuid[])', [issues]);
    await db.execute('delete from public.notifications where user_id = any($1::text[])', [
      [ANA, BEN],
    ]);
    await db.execute('delete from public.profiles where id = any($1::text[])', [[ANA, BEN]]);
    await db.dispose();
  });

  it('lists only the caller’s own reports, with nothing internal in them', async () => {
    const shared = await problem('investigating');
    await report(ANA, shared);
    await report(BEN, shared, { message: 'Ben wrote this' });
    const unread = await report(ANA, null, { message: 'Not read yet' });

    const seen = await listReportedProblems(db, ANA);
    expect(seen.map((entry) => entry.subject).sort()).toEqual(['Export is empty', 'Not read yet']);
    expect(seen.find((entry) => entry.subject === 'Not read yet')).toMatchObject({
      reportId: unread,
      status: 'received',
      mayReportStillHappening: false,
    });
    const text = JSON.stringify(seen);
    expect(text).not.toContain('Internal');
    expect(text).not.toContain('Ben');
    expect(text).not.toContain(shared);
  });

  it('never says a fix is there before their own app has it', async () => {
    // Live on the web, still waiting for the desktop app this person uses.
    const waiting = await problem('awaiting_deployment');
    await mergedFix(waiting, { web: ['released', null], desktop: ['waiting', null] });
    await report(ANA, waiting, { message: 'waiting' });
    // The other way round: theirs is out while another app still waits.
    const early = await problem('awaiting_deployment');
    await mergedFix(early, { desktop: ['released', '1.4.0'], mobile: ['waiting', null] });
    await report(ANA, early, { message: 'early' });
    // The problem says deployed, and the release for this app was taken back.
    const back = await problem('monitoring');
    await mergedFix(back, { desktop: ['rolled_back', '1.4.0'] });
    await report(ANA, back, { message: 'back' });
    // Deployed on every app it was made for, and theirs was not one of them.
    const elsewhere = await problem('resolved');
    await mergedFix(elsewhere, { mobile: ['released', '3.0.0'] });
    await report(ANA, elsewhere, { message: 'elsewhere' });

    const seen = Object.fromEntries(
      (await listReportedProblems(db, ANA)).map((entry) => [entry.subject, entry]),
    );
    expect(seen['waiting']).toMatchObject({
      status: 'fix_waiting_for_release',
      releasedVersion: null,
      mayReportStillHappening: false,
    });
    expect(seen['early']).toMatchObject({
      status: 'fix_released',
      releasedVersion: '1.4.0',
      mayReportStillHappening: true,
    });
    expect(seen['back']).toMatchObject({ status: 'fix_waiting_for_release' });
    expect(seen['elsewhere']).toMatchObject({ status: 'fix_waiting_for_release' });
  });

  it('takes a web release for the desktop app, which shows the web app', async () => {
    const issueId = await problem('monitoring');
    await mergedFix(issueId, { web: ['released', '2026.12.26'] });
    const reportId = await report(ANA, issueId);
    expect((await listReportedProblems(db, ANA))[0]).toMatchObject({
      status: 'fix_released',
      // The web's version is not one the desktop app shows anywhere.
      releasedVersion: null,
      mayReportStillHappening: true,
    });
    await expect(tell(reportId)).resolves.toMatchObject({ told: true });
    const [notice] = await notices(ANA);
    expect(notice!.message).toContain('is fixed in the desktop app now.');
    expect(notice!.message).not.toContain('2026.12.26');
    await expect(say(reportId, ANA)).resolves.toEqual({ reopened: true });
  });

  it('answers a report that names no app once every app has the fix', async () => {
    const half = await problem('awaiting_deployment');
    await mergedFix(half, { web: ['released', null], mobile: ['waiting', null] });
    await report(ANA, half, { surface: 'other', message: 'half' });
    const whole = await problem('monitoring');
    await mergedFix(whole, { web: ['released', null], mobile: ['released', '3.0.0'] });
    await report(ANA, whole, { surface: 'other', message: 'whole' });
    const seen = Object.fromEntries(
      (await listReportedProblems(db, ANA)).map((entry) => [entry.subject, entry.status]),
    );
    expect(seen).toEqual({ half: 'fix_waiting_for_release', whole: 'fix_released' });
  });

  it('tells nobody that a security problem is known before its fix has reached them', async () => {
    const steps = [
      'confirmed',
      'in_progress',
      'pull_request_open',
      'merged',
      'awaiting_deployment',
      'reopened',
      'already_resolved',
      'not_planned',
    ] as const;
    for (const status of steps) {
      const issueId = await problem(status, 'security');
      if (status === 'merged' || status === 'awaiting_deployment') {
        await mergedFix(issueId, { desktop: ['waiting', null] });
      }
      await report(ANA, issueId, { message: status });
    }
    const seen = await listReportedProblems(db, ANA);
    expect(seen).toHaveLength(steps.length);
    expect(new Set(seen.map((entry) => entry.status))).toEqual(new Set(['received']));
    expect(seen.every((entry) => !entry.mayReportStillHappening)).toBe(true);
  });

  it('says that a security fix is out in words that name no weakness', async () => {
    const issueId = await problem('monitoring', 'security');
    await mergedFix(issueId, { desktop: ['released', '1.4.0'] });
    const reportId = await report(ANA, issueId, { message: 'Anybody can read my shared chats' });
    expect((await listReportedProblems(db, ANA))[0]).toMatchObject({ status: 'fix_released' });
    await expect(tell(reportId)).resolves.toMatchObject({ told: true });
    const [notice] = await notices(ANA);
    const words = `${notice!.title} ${notice!.message}`;
    expect(words).toContain('version 1.4.0 of the desktop app');
    expect(words).not.toMatch(/fixed|problem|security|shared chats/i);
  });

  it('promises nothing about a problem closed with no fix on record', async () => {
    const issueId = await problem('already_resolved');
    await report(ANA, issueId);
    expect((await listReportedProblems(db, ANA))[0]).toMatchObject({
      status: 'closed',
      releasedVersion: null,
      mayReportStillHappening: false,
    });
  });

  it('takes the problem before the report, as a correction does, so neither waits for good', async () => {
    const issueId = await problem('monitoring');
    await mergedFix(issueId, { desktop: ['released', '1.4.0'] });
    const reportId = await report(ANA, issueId);
    let saying: Promise<{ reopened: boolean }> | undefined;
    await db.transaction(async (tx) => {
      await tx.query('select 1 from public.improvement_issues where id = $1::uuid for update', [
        issueId,
      ]);
      saying = say(reportId, ANA);
      saying.catch(() => {});
      await new Promise((resolve) => setTimeout(resolve, 200));
      // Had it taken the report first, each of the two would hold what the other needs.
      await tx.query('select 1 from public.improvement_reports where id = $1::uuid for update', [
        reportId,
      ]);
    });
    await expect(saying).resolves.toEqual({ reopened: true });
  });

  it('says so when the report was moved while its author was answering', async () => {
    const issueId = await problem('monitoring');
    await mergedFix(issueId, { desktop: ['released', '1.4.0'] });
    const other = await problem('monitoring');
    const reportId = await report(ANA, issueId);
    let saying: Promise<unknown> | undefined;
    await db.transaction(async (tx) => {
      await tx.query('select 1 from public.improvement_issues where id = $1::uuid for update', [
        issueId,
      ]);
      saying = say(reportId, ANA).catch((error: unknown) => error);
      await new Promise((resolve) => setTimeout(resolve, 200));
      await tx.execute(
        'update public.improvement_reports set issue_id = $2::uuid where id = $1::uuid',
        [reportId, other],
      );
    });
    expect(await saying).toBeInstanceOf(ReportedProblemMovedError);
    expect(await statusOf(issueId)).toBe('monitoring');
  });

  it('reads the status of the problem theirs was merged into', async () => {
    const kept = await problem('resolved');
    await mergedFix(kept, { desktop: ['released', '1.5.0'] });
    const folded = await problem('duplicate');
    await db.execute(
      'update public.improvement_issues set duplicate_of = $2::uuid where id = $1::uuid',
      [folded, kept],
    );
    await report(ANA, folded);
    expect((await listReportedProblems(db, ANA))[0]).toMatchObject({
      status: 'fixed',
      releasedVersion: '1.5.0',
    });
  });

  it('reopens once and pauses the area when the released fix did not help', async () => {
    const issueId = await problem('monitoring');
    await mergedFix(issueId, { desktop: ['released', '1.4.0'] });
    const reportId = await report(ANA, issueId);
    const second = await report(BEN, issueId);

    const answers = await Promise.all([say(reportId, ANA), say(second, BEN)]);
    expect(answers.filter((answer) => answer.reopened)).toHaveLength(1);
    expect(await statusOf(issueId)).toBe('reopened');
    const pauses = await db.query(
      'select reason from public.improvement_area_pauses where area = $1 and closed_at is null',
      [AREA],
    );
    expect(pauses).toHaveLength(1);
    expect((await listReportedProblems(db, ANA))[0]).toMatchObject({
      status: 'investigating',
      mayReportStillHappening: false,
    });
  });

  it('refuses a report that is not theirs, one with no fix out, and one that tried to steer an agent', async () => {
    const live = await problem('monitoring');
    await mergedFix(live, { desktop: ['released', '1.4.0'] });
    const bens = await report(BEN, live);
    await expect(say(bens, ANA)).rejects.toBeInstanceOf(ReportedProblemNotFoundError);
    await expect(say(randomUUID(), ANA)).rejects.toBeInstanceOf(ReportedProblemNotFoundError);
    const steered = await report(ANA, live, { suspicious: true });
    await expect(say(steered, ANA)).rejects.toBeInstanceOf(FixNotReleasedError);
    expect(await statusOf(live)).toBe('monitoring');

    const open = await problem('in_progress');
    await expect(say(await report(ANA, open), ANA)).rejects.toBeInstanceOf(FixNotReleasedError);
    expect(await statusOf(open)).toBe('in_progress');
  });

  it('tells a person once, in their own words, however often they reported it', async () => {
    const issueId = await problem('monitoring');
    await mergedFix(issueId, { desktop: ['released', '1.4.0'] });
    const first = await report(ANA, issueId);
    const again = await report(ANA, issueId, { message: 'Same thing again' });

    await expect(tell(first)).resolves.toMatchObject({ told: true });
    await expect(tell(first)).resolves.toMatchObject({ told: false, why: 'already' });
    await expect(tell(again)).resolves.toMatchObject({ told: false });
    const [notice, ...more] = await notices(ANA);
    expect(more).toEqual([]);
    expect(notice).toMatchObject({ target_kind: 'settings', target_id: 'help' });
    expect(notice!.message).toContain('Export is empty');
    expect(notice!.message).toContain('1.4.0');
    expect(notice!.message).not.toContain('Internal');
    expect(mocks.push).toHaveBeenCalledTimes(1);
    const marked = await db.query<{ told: boolean }>(
      `select customer_notified_at is not null as told from public.improvement_reports where id = any($1::uuid[])`,
      [[first, again]],
    );
    expect(marked.every((row) => row.told)).toBe(true);
  });

  it.each([
    ['the release was taken back', 'monitoring', { desktop: ['rolled_back', '1.4.0'] }],
    [
      'only another app has it',
      'awaiting_deployment',
      { web: ['released', null], desktop: ['waiting', null] },
    ],
    ['the problem came back', 'reopened', { desktop: ['released', '1.4.0'] }],
    ['no fix of ours is on record', 'already_resolved', null],
  ] as const)('tells nobody when %s', async (_case, status, releases) => {
    const issueId = await problem(status);
    if (releases) await mergedFix(issueId, releases as never);
    await expect(tell(await report(ANA, issueId))).resolves.toMatchObject({
      told: false,
      why: 'not_released',
    });
    expect(await notices(ANA)).toEqual([]);
  });

  it('tells nobody while the founder has not allowed it, or on a closed account', async () => {
    const issueId = await problem('monitoring');
    await mergedFix(issueId, { desktop: ['released', '1.4.0'] });
    const reportId = await report(ANA, issueId);
    mocks.settings.mockResolvedValueOnce({ notifyReporters: false });
    await expect(tell(reportId)).resolves.toMatchObject({ told: false, why: 'off' });
    mocks.engineOn.mockResolvedValueOnce(false);
    await expect(tell(reportId)).resolves.toMatchObject({ told: false, why: 'engine_off' });

    await db.execute(`update public.profiles set account_status = 'suspended' where id = $1`, [
      ANA,
    ]);
    await expect(tell(reportId)).resolves.toMatchObject({ told: false, why: 'withheld' });
    await db.execute(`update public.profiles set account_status = 'active' where id = $1`, [ANA]);
    expect(await notices(ANA)).toEqual([]);
    await expect(tell('not-an-id')).rejects.toThrow(/names no report/);
  });

  it('keeps the notice when the push cannot leave', async () => {
    const issueId = await problem('monitoring');
    await mergedFix(issueId, { desktop: ['released', '1.4.0'] });
    mocks.push.mockRejectedValueOnce(new Error('push provider down'));
    await expect(tell(await report(ANA, issueId))).resolves.toMatchObject({
      told: true,
      pushed: 0,
    });
    expect(await notices(ANA)).toHaveLength(1);
  });
});
