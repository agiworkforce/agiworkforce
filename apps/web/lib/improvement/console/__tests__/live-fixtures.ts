import { randomInt, randomUUID } from 'node:crypto';

import { createDatabaseClient, type DatabaseAdapter } from '@agiworkforce/data-layer';

import type { Capability } from '@/features/admin/lib/staff-capabilities';

import type { ConsoleViewer } from '../shared';

/**
 * Rows for the console's live tests. Everything runs in one transaction that is rolled back,
 * so nothing outlives a case. Other tests commit to the same database meanwhile, so a case
 * reads one snapshot, marks its rows with a word of its own, and compares counts with what
 * they were before.
 */

class RollBack extends Error {}

export function openLiveDatabase(): DatabaseAdapter | null {
  const connectionString = process.env['AGI_LIVE_DATABASE_URL'];
  return connectionString
    ? createDatabaseClient({ provider: 'postgres', connectionString, poolSize: 2 })
    : null;
}

export async function inRolledBackTransaction(
  db: DatabaseAdapter,
  run: (tx: DatabaseAdapter) => Promise<void>,
): Promise<void> {
  try {
    await db.transaction(async (tx) => {
      await tx.execute('set transaction isolation level repeatable read');
      await run(tx);
      throw new RollBack();
    });
  } catch (error) {
    if (!(error instanceof RollBack)) throw error;
  }
}

export function viewerWith(capabilities: readonly Capability[] | 'all'): ConsoleViewer {
  return {
    ceo: capabilities === 'all',
    holds: (capability) => capabilities === 'all' || capabilities.includes(capability),
  };
}

export const CEO = viewerWith('all');

export const sha = (character: string) => character.repeat(40);

/** A word no other row holds, for a search that finds only this case's rows. */
export const uniqueWord = () => `zq${randomUUID().replace(/-/g, '').replace(/\d/g, 'x')}`;

export async function addIssue(
  tx: DatabaseAdapter,
  values: Partial<{
    title: string;
    problem: string;
    kind: string;
    severity: string;
    status: string;
    surfaces: string[];
    components: string[];
    updatedAt: string;
    resolvedAt: string;
  }> = {},
): Promise<{ id: string; number: number }> {
  const [row] = await tx.query<{ id: string; number: string | number }>(
    `insert into public.improvement_issues
       (title, problem, kind, severity, status, surfaces, components, updated_at, resolved_at)
     values ($1, $2, $3, $4, $5, $6::text[], $7::text[], coalesce($8::timestamptz, now()), $9::timestamptz)
     returning id, number`,
    [
      values.title ?? 'Choosing a model does not change the route',
      values.problem ?? 'The composer shows the new model and the reply comes from the old one.',
      values.kind ?? 'bug',
      values.severity ?? 'medium',
      values.status ?? 'new',
      values.surfaces ?? ['web'],
      values.components ?? ['composer'],
      values.updatedAt ?? null,
      values.resolvedAt ?? null,
    ],
  );
  return { id: row!.id, number: Number(row!.number) };
}

export async function addProfile(tx: DatabaseAdapter, email?: string): Promise<string> {
  const id = `user_console_${randomUUID().replace(/-/g, '')}`;
  await tx.execute('insert into public.profiles (id, email) values ($1, $2)', [
    id,
    email ?? `${id}@example.test`,
  ]);
  return id;
}

export async function addFeedback(
  tx: DatabaseAdapter,
  values: Partial<{ userId: string; subject: string; message: string; metadata: object }> = {},
): Promise<string> {
  const [row] = await tx.query<{ id: string }>(
    `insert into public.feedback (user_id, subject, message, metadata)
     values ($1, $2, $3, $4::jsonb) returning id`,
    [
      values.userId ?? null,
      values.subject ?? 'The model does not change',
      values.message ?? 'I picked another model and it still answers as the old one.',
      JSON.stringify(values.metadata ?? { source: 'web', type: 'bug' }),
    ],
  );
  return row!.id;
}

export async function addReport(
  tx: DatabaseAdapter,
  values: Partial<{
    feedbackId: string;
    ticketId: string;
    issueId: string;
    state: string;
    verdict: string;
    kind: string;
    surface: string;
    waitsForPerson: boolean;
    cost: number;
    createdAt: string;
    analyzedAt: string | null;
  }> = {},
): Promise<string> {
  const feedbackId = values.ticketId ? null : (values.feedbackId ?? (await addFeedback(tx)));
  const state = values.state ?? 'analyzed';
  const [row] = await tx.query<{ id: string }>(
    `insert into public.improvement_reports
       (origin, feedback_id, ticket_id, state, surface, kind, severity, confidence, observed, verdict,
        issue_id, cost_microusd, created_at, analyzed_at, waits_for_person)
     values ($1, $2::uuid, $3::uuid, $4, $5, $6, 'medium', 0.9, 'The route stays the same.', $7,
             $8::uuid, $9, coalesce($10::timestamptz, now()), $11::timestamptz, $12)
     returning id`,
    [
      values.ticketId ? 'support_case' : 'feedback',
      feedbackId,
      values.ticketId ?? null,
      state,
      values.surface ?? 'web',
      values.kind ?? 'bug',
      values.verdict ?? (state === 'analyzed' ? 'new_problem' : null),
      values.issueId ?? null,
      values.cost ?? 0,
      values.createdAt ?? null,
      values.analyzedAt === undefined
        ? state === 'analyzed'
          ? new Date().toISOString()
          : null
        : values.analyzedAt,
      values.waitsForPerson ?? false,
    ],
  );
  if (values.cost) {
    // What the analyst's model call left in the ledger, which outlives the report.
    await tx.execute(
      `insert into public.provider_cost_events
         (occurred_at, capability, provider, unit_basis, units, provider_cost_cents,
          provider_estimated_cost_microusd, source_ref)
       select coalesce(analyzed_at, created_at), 'chat', 'test', 'token', 1, 1, $2::bigint,
              'improvement-analysis:' || id || ':1'
         from public.improvement_reports where id = $1::uuid`,
      [row!.id, values.cost],
    );
  }
  return row!.id;
}

export async function addTicket(
  tx: DatabaseAdapter,
  values: Partial<{
    userId: string;
    message: string;
    dueAt: string;
    assignee: string;
    status: string;
  }> = {},
): Promise<{ id: string; sessionId: string }> {
  const userId = values.userId ?? (await addProfile(tx));
  const [session] = await tx.query<{ id: string }>(
    `insert into public.support_handoff_sessions
       (reference_id, owner_user_id, owner_session_key, surface, status)
     values ($1, $2, $2, 'web-app', 'active') returning id`,
    [`SUP-${randomUUID().slice(0, 12)}`, userId],
  );
  const [row] = await tx.query<{ id: string }>(
    `insert into public.support_tickets
       (user_id, name, email, subject, message, status, category, handoff_session_id,
        response_due_at, assigned_to_user_id, assigned_at)
     values ($1, 'Test person', 'person@example.test', 'It stopped', $2, $3, 'technical', $4::uuid,
             $5::timestamptz, $6::text, case when $6::text is null then null else now() end)
     returning id`,
    [
      userId,
      values.message ?? 'It stopped working today.',
      values.status ?? 'open',
      session!.id,
      values.dueAt ?? null,
      values.assignee ?? null,
    ],
  );
  return { id: row!.id, sessionId: session!.id };
}

export async function addTask(
  tx: DatabaseAdapter,
  issueId: string,
  values: Partial<{
    kind: string;
    state: string;
    spent: number;
    createdAt: string;
    finishedAt: string;
  }> = {},
): Promise<string> {
  const state = values.state ?? 'succeeded';
  const finished = !['queued', 'running'].includes(state);
  const [row] = await tx.query<{ id: string }>(
    `insert into public.improvement_tasks
       (issue_id, kind, state, agent, branch, budget_microusd, spent_microusd, created_at, started_at,
        finished_at, lease_token, lease_expires_at)
     values ($1::uuid, $2, $3, 'software_engineer', 'improvement/test', 5000000, $4,
             coalesce($5::timestamptz, now()), now(), $6::timestamptz,
             case when $3 = 'running' then gen_random_uuid() end,
             case when $3 = 'running' then now() + interval '3 minutes' end)
     returning id`,
    [
      issueId,
      values.kind ?? 'investigate',
      state,
      values.spent ?? 0,
      values.createdAt ?? null,
      finished ? (values.finishedAt ?? new Date().toISOString()) : null,
    ],
  );
  return row!.id;
}

export async function addFix(
  tx: DatabaseAdapter,
  issueId: string,
  values: Partial<{
    state: 'open' | 'merged' | 'closed';
    checks: string;
    head: string;
    merge: string;
    mergedAt: string;
    risk: string;
  }> = {},
): Promise<string> {
  const state = values.state ?? 'open';
  const [row] = await tx.query<{ id: string }>(
    `insert into public.improvement_fixes
       (issue_id, branch, pull_request_number, pull_request_url, state, checks, base_sha, head_sha,
        merge_sha, merged_at, risk_class, risk_reasons, changed_files, regression_tests,
        tests_fail_without_fix, summary)
     values ($1::uuid, 'improvement/test', $2, 'https://github.com/o/r/pull/1', $3, $9, $4, $5,
             $6, $7::timestamptz, $8, array['one component'],
             array['apps/web/a.tsx', 'apps/web/__tests__/a.test.tsx'],
             array['apps/web/__tests__/a.test.tsx'], true, 'Reads the chosen model.')
     returning id`,
    [
      issueId,
      randomInt(1, 2_000_000_000),
      state,
      sha('0'),
      values.head ?? sha('1'),
      state === 'merged' ? (values.merge ?? sha('2')) : null,
      state === 'merged' ? (values.mergedAt ?? new Date().toISOString()) : null,
      values.risk ?? 'low',
      values.checks ?? 'passing',
    ],
  );
  return row!.id;
}

export async function addRelease(
  tx: DatabaseAdapter,
  fixId: string,
  surface: string,
  state: 'waiting' | 'released',
  releasedAt?: string,
): Promise<void> {
  await tx.execute(
    `insert into public.improvement_fix_releases (fix_id, surface, state, evidence, released_at)
     values ($1::uuid, $2, $3, 'Production answers with this commit.', $4::timestamptz)`,
    [fixId, surface, state, state === 'released' ? (releasedAt ?? new Date().toISOString()) : null],
  );
}

export async function addApproval(
  tx: DatabaseAdapter,
  values: {
    action: 'start_fix' | 'merge' | 'deploy';
    issueId: string;
    fixId?: string;
    deploymentId?: string;
    head?: string;
    risk?: string;
  },
): Promise<string> {
  const [row] = await tx.query<{ id: string }>(
    `insert into public.improvement_approvals
       (action, issue_id, fix_id, deployment_id, risk_class, reasons, head_sha)
     values ($1, $2::uuid, $3::uuid, $4::uuid, $5, array['every merge needs approval'], $6)
     returning id`,
    [
      values.action,
      values.issueId,
      values.fixId ?? null,
      values.deploymentId ?? null,
      values.risk ?? 'low',
      values.head ?? null,
    ],
  );
  return row!.id;
}

export async function addDeployment(
  tx: DatabaseAdapter,
  values: { commit: string; state: string; createdAt?: string; evidence?: string },
): Promise<string> {
  const ended = ['verified', 'failed', 'rolled_back', 'rollback_failed', 'cancelled'].includes(
    values.state,
  );
  const [row] = await tx.query<{ id: string }>(
    `insert into public.improvement_deployments (commit_sha, state, evidence, created_at, finished_at)
     values ($1, $2, $3, coalesce($4::timestamptz, now()), case when $5 then now() + interval '1 minute' end)
     returning id`,
    [values.commit, values.state, values.evidence ?? null, values.createdAt ?? null, ended],
  );
  return row!.id;
}
