import { randomUUID } from 'node:crypto';

import type { ImprovementSurface } from '@agiworkforce/cloud-contracts/improvement';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';

import {
  createEngineDatabase,
  engineDatabaseUrl,
  type PrivateDatabase,
} from '../../tasks/__tests__/private-database';

/**
 * Rows for the intake tests on PostgreSQL. The jobs open their own transactions and search
 * every known problem, so each file has a database of its own: a problem another file made
 * at the same moment would be offered as a match.
 */

export const LIVE_DATABASE_URL = engineDatabaseUrl();

export interface FeedbackSeed {
  readonly message: string;
  readonly subject?: string | null;
  readonly userId?: string | null;
  readonly metadata?: Record<string, unknown>;
  readonly ageMinutes?: number;
  readonly writtenMinutesAgo?: number;
}

export class IntakeFixture {
  /** Sets this run's words apart from every other test's in the same database. */
  readonly tag = `zq${randomUUID()
    .replace(/[^a-z]/g, '')
    .slice(0, 8)}`;

  private constructor(private readonly home: PrivateDatabase) {}

  /** `alsoCopied` names what a file reads beyond the engine's own tables. */
  static async create(
    sourceUrl: string,
    alsoCopied: readonly string[] = [],
  ): Promise<IntakeFixture> {
    return IntakeFixture.over(await createEngineDatabase(sourceUrl, alsoCopied));
  }

  static over(home: PrivateDatabase): IntakeFixture {
    return new IntakeFixture(home);
  }

  get db(): DatabaseAdapter {
    return this.home.db;
  }

  async addFeedback(seed: FeedbackSeed): Promise<string> {
    const [row] = await this.db.query<{ id: string }>(
      `insert into public.feedback (user_id, subject, message, metadata, created_at, written_at)
       values ($1, $2, $3, $4::jsonb, now() - make_interval(mins => $5),
               case when $6::int is null then null else now() - make_interval(mins => $6::int) end)
       returning id`,
      [
        seed.userId ?? null,
        seed.subject ?? 'Bug · Web chat',
        seed.message,
        JSON.stringify(seed.metadata ?? { source: 'web', type: 'bug' }),
        seed.ageMinutes ?? 0,
        seed.writtenMinutesAgo ?? null,
      ],
    );
    return row!.id;
  }

  /** An account, for a report from somebody who is signed in. */
  person(): string {
    return `user_intake_${randomUUID().slice(0, 8)}`;
  }

  async addTicket(category: string, message: string, surface: string | null = null) {
    const userId = this.person();
    const [row] = await this.db.query<{ id: string }>(
      `insert into public.support_tickets (user_id, name, email, subject, message, category, product_surface)
       values ($1, 'A person', 'person@example.com', 'A case', $2, $3, $4) returning id`,
      [userId, message, category, surface],
    );
    return row!.id;
  }

  /** Support handed a case to engineering, which may have closed it since. */
  async addEscalation(
    ticketId: string,
    state: { resolved: boolean; summary?: string },
  ): Promise<void> {
    await this.db.execute(
      `insert into public.support_ticket_escalations
         (ticket_id, reference_id, severity, summary, escalated_by_user_id, tracker, resolved_at)
       values ($1::uuid, $2, 'p2', $4, 'user_staff', 'support-engineering',
               case when $3 then now() end)`,
      [
        ticketId,
        `AGI-20261226-${randomUUID()
          .replace(/[^0-9]/g, '')
          .padEnd(8, '0')
          .slice(0, 8)}`,
        state.resolved,
        state.summary ?? 'It stops.',
      ],
    );
  }

  /** A pending report on a stored feedback row, as the queue leaves it. */
  async addReport(
    seed: FeedbackSeed & {
      surface?: ImprovementSurface;
      appVersion?: string;
      releaseSha?: string;
      idleMinutes?: number;
    },
  ): Promise<string> {
    const feedbackId = await this.addFeedback(seed);
    const [row] = await this.db.query<{ id: string }>(
      `insert into public.improvement_reports
         (origin, feedback_id, surface, app_version, release_sha, updated_at)
       values ('feedback', $1::uuid, $2, $3, $4, now() - make_interval(mins => $5)) returning id`,
      [
        feedbackId,
        seed.surface ?? 'web',
        seed.appVersion ?? null,
        seed.releaseSha ?? null,
        seed.idleMinutes ?? 0,
      ],
    );
    return row!.id;
  }

  async addIssue(seed: {
    title: string;
    problem?: string;
    status?: string;
    kind?: string;
    surfaces?: readonly ImprovementSurface[];
    components?: readonly string[];
    changedDaysAgo?: number;
  }): Promise<string> {
    const [row] = await this.db.query<{ id: string }>(
      `insert into public.improvement_issues
         (title, kind, severity, status, problem, surfaces, components, status_changed_at, resolved_at,
          created_at)
       values ($1, $2, 'medium', $3, $4, $5::text[], $6::text[], now() - make_interval(days => $7),
               case when $3 = 'resolved' then now() end, now() - interval '1 day')
       returning id`,
      [
        seed.title,
        seed.kind ?? 'bug',
        seed.status ?? 'confirmed',
        seed.problem ?? seed.title,
        [...(seed.surfaces ?? ['web'])],
        [...(seed.components ?? [])],
        seed.changedDaysAgo ?? 0,
      ],
    );
    return row!.id;
  }

  /** A merged fix for an issue, live on one app for some minutes, or not yet. */
  async addFix(
    issueId: string,
    release: { surface: ImprovementSurface; version?: string; liveMinutes: number | null },
  ): Promise<void> {
    const [fix] = await this.db.query<{ id: string }>(
      `insert into public.improvement_fixes
         (issue_id, branch, pull_request_number, pull_request_url, state, base_sha, head_sha, merge_sha,
          merged_at, risk_class, changed_files, summary)
       values ($1::uuid, 'improvement/test', $2, 'https://github.com/o/r/pull/1', 'merged',
               repeat('a', 40), repeat('b', 40), repeat('c', 40), now() - interval '1 day', 'low',
               array['a.ts'], 'x')
       returning id`,
      [issueId, Math.floor(Math.random() * 2_000_000_000) + 1],
    );
    await this.db.execute(
      `insert into public.improvement_fix_releases
         (fix_id, surface, state, version, commit_sha, evidence, released_at)
       values ($1::uuid, $2, case when $4::int is null then 'waiting' else 'released' end, $3,
               repeat('c', 40), 'seen', now() - make_interval(mins => coalesce($4::int, 0)))`,
      [fix!.id, release.surface, release.version ?? null, release.liveMinutes],
    );
  }

  /** Where the fixes of a problem are followed, by app. */
  async releasesOf(issueId: unknown): Promise<Record<string, string>> {
    const rows = await this.db.query<{ surface: string; state: string }>(
      `select r.surface, r.state from public.improvement_fix_releases r
         join public.improvement_fixes f on f.id = r.fix_id where f.issue_id = $1::uuid`,
      [issueId],
    );
    return Object.fromEntries(rows.map((row) => [row.surface, row.state]));
  }

  async addHistory(seed: {
    title: string;
    body?: string;
    state?: string;
    releasedOn?: readonly string[];
    daysAgo?: number;
  }): Promise<string> {
    const ref = `TEST-${randomUUID()}`;
    await this.db.execute(
      `insert into public.improvement_history (kind, ref, title, body, state, released_on, dated_at)
       values ('known_flaw', $1, $2, $6, $3, $4::text[], now() - make_interval(days => $5))`,
      [
        ref,
        seed.title,
        seed.state ?? 'open',
        [...(seed.releasedOn ?? [])],
        seed.daysAgo ?? 3,
        seed.body ?? '',
      ],
    );
    return ref;
  }

  async report(reportId: string): Promise<Record<string, unknown>> {
    const [row] = await this.db.query<Record<string, unknown>>(
      'select * from public.improvement_reports where id = $1::uuid',
      [reportId],
    );
    return row ?? {};
  }

  async issue(issueId: unknown): Promise<Record<string, unknown>> {
    const [row] = await this.db.query<Record<string, unknown>>(
      'select * from public.improvement_issues where id = $1::uuid',
      [issueId],
    );
    return row ?? {};
  }

  async events(issueId: unknown): Promise<{ kind: string; note: string | null }[]> {
    return this.db.query<{ kind: string; note: string | null }>(
      'select kind, note from public.improvement_issue_events where issue_id = $1::uuid order by id',
      [issueId],
    );
  }

  async jobsOf(reportId: string): Promise<Record<string, unknown>[]> {
    return this.db.query<Record<string, unknown>>(
      `select status, payload, idempotency_key from public.background_jobs
        where queue = 'improvement' and payload->>'reportId' = $1 order by created_at`,
      [reportId],
    );
  }

  /** Every issue whose title holds this run's tag, made by the test or by the code under test. */
  async taggedIssues(): Promise<string[]> {
    const rows = await this.db.query<{ id: string }>(
      `select id from public.improvement_issues where title like '%' || $1 || '%'`,
      [this.tag],
    );
    return rows.map((row) => row.id);
  }

  async close(): Promise<void> {
    await this.home.drop();
  }
}
