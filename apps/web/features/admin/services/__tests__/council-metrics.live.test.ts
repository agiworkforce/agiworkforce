// @vitest-environment node
import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  AdminCouncilReplySchema,
  type AdminCouncilReport,
} from '@agiworkforce/cloud-contracts/staff-console';
import { createDatabaseClient, type DatabaseAdapter } from '@agiworkforce/data-layer';
import { getProviderDisplayLabel } from '@agiworkforce/types';

vi.mock('server-only', () => ({}));

import { readCouncilReport } from '../council-metrics';

/**
 * The council statistics against PostgreSQL, with every figure worked out by hand from the
 * rows seeded here. The window lies in a year no council ran in, and every case rolls back.
 */
const connectionString =
  process.env['AGI_LEDGER_CONCURRENCY_TEST_DATABASE_URL'] ?? process.env['AGI_LIVE_DATABASE_URL'];
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
const isLocalTest = (value: string) => {
  const address = new URL(value);
  return LOCAL_HOSTS.has(address.hostname) && /^\/[a-z0-9_]+_test$/.test(address.pathname);
};
if (connectionString && !isLocalTest(connectionString)) {
  throw new Error('The council fixture runs only against a local database named *_test.');
}

const WINDOW = {
  from: new Date('2001-03-01T00:00:00.000Z'),
  to: new Date('2001-04-01T00:00:00.000Z'),
};
const STARTED = new Date('2001-03-10T12:00:00.000Z');
const NOW = new Date('2001-03-10T13:00:00.000Z');
const minutesAgo = (minutes: number) => new Date(NOW.getTime() - minutes * 60_000);

const SECRET = 'private words of a person';
const ADMIN = 'council_stats_admin';

class RolledBack extends Error {}

let db: DatabaseAdapter;

beforeAll(() => {
  if (connectionString) {
    db = createDatabaseClient({ provider: 'postgres', connectionString, poolSize: 1 });
  }
  vi.stubEnv('AGI_PLATFORM_ADMIN_USER_IDS', ADMIN);
});
afterAll(async () => {
  vi.unstubAllEnvs();
  await db?.dispose();
});

async function rolledBack(check: (tx: DatabaseAdapter) => Promise<void>): Promise<void> {
  let failure: unknown = null;
  await expect(
    db.transaction(async (tx) => {
      try {
        await check(tx);
      } catch (error) {
        failure = error;
      }
      throw new RolledBack();
    }),
  ).rejects.toBeInstanceOf(RolledBack);
  if (failure) throw failure;
}

interface Task {
  fn?: string;
  provider?: string | null;
  status?: string;
  billing?: string;
  attempt?: number;
  note?: string;
  reused?: boolean;
  input?: number;
  output?: number;
  cached?: number;
  charge?: number;
  updatedAt?: Date;
}

interface Council {
  user?: string;
  startedAt?: Date;
  updatedAt?: Date;
  state?: string;
  outcome?: string | null;
  hold?: string | null;
  wrapUp?: string | null;
  activeMs?: number;
  limit?: number;
  estimate?: number | null;
  tasks?: Task[];
}

async function council(tx: DatabaseAdapter, input: Council): Promise<void> {
  const run = randomUUID();
  const user = input.user ?? 'council_stats_customer';
  const at = input.startedAt ?? STARTED;
  const updated = input.updatedAt ?? NOW;
  await tx.execute(
    `insert into public.cloud_agent_runs
       (id, user_id, request_id, origin_surface, work_mode, state, provider, model, created_at, updated_at)
     values ($1, $2, $3, 'web', 'agiwork', $4, 'council', 'council', $5, $6)`,
    [run, user, `council-stats-${run}`, input.state ?? 'completed', at, updated],
  );
  await tx.execute(
    `insert into public.councils
       (run_id, user_id, launch_id, objective, config, estimate, hold_reason, wrap_up,
        spend_limit_microusd, active_ms, answer, outcome, created_at, updated_at)
     values ($1, $2, $3, $4, '{}', $5::jsonb, $6, $7, $8, $9, $4, $10, $11, $12)`,
    [
      run,
      user,
      randomUUID(),
      SECRET,
      input.estimate == null ? null : JSON.stringify({ typicalMicrousd: input.estimate }),
      input.hold ?? null,
      input.wrapUp ?? null,
      input.limit ?? 1_000,
      input.activeMs ?? 0,
      input.outcome === undefined ? 'completed' : input.outcome,
      at,
      updated,
    ],
  );
  for (const [index, task] of (input.tasks ?? []).entries()) {
    const agent = randomUUID();
    await tx.execute(
      `insert into public.council_agents
         (id, run_id, user_id, agent_key, position, function, role, name, model)
       values ($1, $2, $3, $4, $5, $6, 'analyst', 'Agent', 'a-model-the-catalog-does-not-know')`,
      [agent, run, user, `agent-${index}`, index, task.fn ?? 'responder'],
    );
    await tx.execute(
      `insert into public.council_tasks
         (run_id, user_id, agent_id, task_key, kind, stage, title, status, attempt, note, output,
          reused_from, served_provider, billing_state, input_tokens, output_tokens,
          cached_input_tokens, charge_microusd, updated_at)
       values ($1, $2, $3, $4, 'respond', 'respond', $5, $6, $7, $16, $5, $8, $9, $10, $11, $12,
               $13, $14, $15)`,
      [
        run,
        user,
        agent,
        `task-${index}`,
        SECRET,
        task.status ?? 'completed',
        task.attempt ?? 1,
        task.reused ? randomUUID() : null,
        task.provider === undefined ? 'openai' : task.provider,
        task.billing ?? 'settled',
        task.input ?? 0,
        task.output ?? 0,
        task.cached ?? 0,
        task.charge ?? 0,
        task.updatedAt ?? updated,
        task.note ?? SECRET,
      ],
    );
  }
}

async function read(tx: DatabaseAdapter): Promise<AdminCouncilReport> {
  const reply = await readCouncilReport({ ...WINDOW, now: NOW, db: tx });
  // The reply is the contract, so what the panel parses is what the statements produce.
  expect(AdminCouncilReplySchema.parse(reply)).toEqual(reply);
  if (!reply.available) throw new Error('the council tables are missing');
  expect(JSON.stringify(reply)).not.toMatch(/council_stats|private words/);
  return reply;
}

// llm-guardrail-allow: needs AGI_LEDGER_CONCURRENCY_TEST_DATABASE_URL, or the loopback AGI_LIVE_DATABASE_URL that ci.yml js-verify sets, at a Postgres migrated through 0491; every case rolls back.
describe.skipIf(!connectionString)('council statistics against a database', () => {
  it('has nothing to measure in a window without councils', async () => {
    await rolledBack(async (tx) => {
      const report = await read(tx);
      expect(report.councils).toMatchObject({ started: 0, successRate: null });
      expect(report.workingTime).toEqual({ medianMs: null, p95Ms: null });
      expect(report.tokens.averageInput).toBeNull();
      expect(report.calls).toMatchObject({ finished: 0, failureRate: null, failures: [] });
      expect(report.cost).toMatchObject({ providerCostMicrousd: 0, chargedOfEstimate: null });
    });
  });

  it('counts each council under one outcome and rates the ones not stopped by the person', async () => {
    await rolledBack(async (tx) => {
      await council(tx, { outcome: 'completed', activeMs: 100, wrapUp: 'time_limit' });
      await council(tx, { outcome: 'completed', activeMs: 200 });
      await council(tx, { outcome: 'partial', activeMs: 300, wrapUp: 'spend_limit' });
      await council(tx, { outcome: 'failed', state: 'failed', activeMs: 400 });
      await council(tx, { outcome: 'cancelled', state: 'cancelled', activeMs: 500 });
      await council(tx, { outcome: null, state: 'running', activeMs: 9_999 });
      await council(tx, { outcome: null, state: 'paused', hold: 'plan_approval' });
      await council(tx, { outcome: null, state: 'awaiting_input' });
      // The stall sweep ended these runs, and the council never wrote an outcome.
      await council(tx, { outcome: null, state: 'failed', hold: 'person', activeMs: 600 });
      await council(tx, { outcome: null, state: 'cancelled', activeMs: 700 });

      const report = await read(tx);
      expect(report.councils).toEqual({
        started: 10,
        completed: 2,
        partial: 1,
        failed: 2,
        cancelled: 2,
        running: 1,
        held: 2,
        successRate: 0.4,
      });
      // 100 to 700 in steps of 100: the running and the held ones are not measured.
      expect(report.workingTime.medianMs).toBe(400);
      expect(report.workingTime.p95Ms).toBeCloseTo(670);
      const early = Object.fromEntries(report.endedEarly.map((r) => [r.reason, r]));
      expect(early['time_limit']).toMatchObject({ councils: 1, share: 0.1 });
      expect(early['spend_limit']).toMatchObject({ councils: 1, share: 0.1 });
      expect(early['token_limit']).toMatchObject({ councils: 0, share: 0 });
      const waiting = Object.fromEntries(report.waiting.map((r) => [r.reason, r.councils]));
      expect(waiting['plan_approval']).toBe(1);
      expect(waiting['person']).toBe(0);
    });
  });

  it('averages tokens and charges over the councils that ended, without reused results', async () => {
    await rolledBack(async (tx) => {
      await council(tx, {
        limit: 1_000,
        estimate: 800,
        tasks: [
          { fn: 'architect', input: 100, output: 10, cached: 40, charge: 100 },
          { fn: 'responder', input: 300, output: 30, cached: 60, charge: 300 },
          { fn: 'responder', reused: true, input: 9_000, output: 9_000, charge: 9_000 },
        ],
      });
      await council(tx, {
        limit: 3_000,
        tasks: [{ fn: 'responder', input: 200, output: 20, cached: 50, charge: 600 }],
      });
      // Still running: its calls count by function, and not in the averages.
      await council(tx, {
        outcome: null,
        state: 'running',
        tasks: [{ fn: 'architect', status: 'in_progress', input: 5, output: 5, charge: 0 }],
      });

      const report = await read(tx);
      expect(report.tokens).toEqual({
        averageInput: 300,
        averageOutput: 30,
        averageCachedInput: 75,
        cachedInputShare: 0.25,
      });
      expect(report.calls).toMatchObject({ finished: 3, failed: 0, reused: 1, reusedShare: 0.25 });
      expect(report.charges).toMatchObject({
        averageMicrousd: 500,
        medianMicrousd: 500,
        averageEstimatedMicrousd: 800,
        averageChargedWhereEstimatedMicrousd: 400,
      });
      expect(report.charges?.p95Microusd).toBeCloseTo(590);
      expect(report.charges?.byFunction).toEqual([
        { function: 'responder', chargeMicrousd: 900 },
        { function: 'architect', chargeMicrousd: 100 },
      ]);
      expect(report.charges?.byMaker).toEqual([
        { maker: getProviderDisplayLabel('openai'), chargeMicrousd: 1_000 },
      ]);
      expect(report.cost).toMatchObject({
        chargedOfEstimate: 0.5,
        estimatedCouncils: 1,
        chargedOfLimit: 0.25,
        byFunction: [
          { function: 'responder', calls: 2, share: 0.9 },
          { function: 'architect', calls: 1, share: 0.1 },
        ],
      });
    });
  });

  it('files a failed call under its provider and its reason, without the sentence', async () => {
    await rolledBack(async (tx) => {
      const failed = (provider: string | null, note: string, attempt = 1): Task => ({
        provider,
        note,
        attempt,
        status: 'failed',
        billing: 'released',
      });
      await council(tx, {
        tasks: [
          failed('openai', `${SECRET} is busy right now.`, 3),
          failed('openai', `${SECRET} is busy right now.`),
          failed('openai', `${SECRET} took too long to answer.`),
          failed('anthropic', SECRET),
          failed(null, 'There was not enough left of the limit for this.'),
          { provider: 'openai', attempt: 2, note: `${SECRET} is busy right now. Trying again.` },
          { status: 'skipped' },
        ],
      });

      const { calls } = await read(tx);
      const label = getProviderDisplayLabel;
      expect(calls).toMatchObject({ finished: 6, failed: 5, retries: 3 });
      expect(calls.failures[0]).toEqual({ provider: label('openai'), reason: 'busy', calls: 2 });
      expect(calls.failures.slice(1)).toHaveLength(3);
      expect(calls.failures.slice(1)).toEqual(
        expect.arrayContaining([
          { provider: label('openai'), reason: 'timed_out', calls: 1 },
          { provider: label('anthropic'), reason: 'other', calls: 1 },
          { provider: 'Unknown', reason: 'over_limit', calls: 1 },
        ]),
      );
    });
  });

  it('counts as stuck only what a worker holds and nothing has moved for 20 minutes', async () => {
    await rolledBack(async (tx) => {
      const before = (await read(tx)).stuck.councils;
      const running = { outcome: null, state: 'running' } as const;
      await council(tx, { ...running, updatedAt: minutesAgo(21) });
      // Outside the window: the count is the state now, not the councils of a month.
      await council(tx, {
        ...running,
        startedAt: new Date('2001-01-01T00:00:00.000Z'),
        updatedAt: minutesAgo(60),
      });
      await council(tx, { ...running, updatedAt: minutesAgo(19) });
      await council(tx, {
        ...running,
        updatedAt: minutesAgo(30),
        tasks: [{ status: 'in_progress', updatedAt: minutesAgo(1) }],
      });
      await council(tx, { outcome: null, state: 'paused', updatedAt: minutesAgo(90) });
      await council(tx, { updatedAt: minutesAgo(90) });

      expect((await read(tx)).stuck).toEqual({ councils: before + 2, afterMinutes: 20 });
    });
  });

  it('leaves out staff, test accounts, the admin list and other windows', async () => {
    await rolledBack(async (tx) => {
      for (const id of ['council_stats_staff', 'council_stats_tester']) {
        await tx.execute('insert into public.profiles (id) values ($1)', [id]);
      }
      await tx.execute(
        `insert into public.staff_roles (user_id, role, granted_by)
         values ('council_stats_staff', 'engineering', 'test')`,
      );
      await tx.execute(
        `insert into public.test_accounts (user_id, reason, created_by)
         values ('council_stats_tester', 'test', 'test')`,
      );
      const tasks: Task[] = [{ status: 'failed', charge: 50 }];
      const users = ['council_stats_staff', 'council_stats_tester', ADMIN];
      for (const user of users) await council(tx, { user, tasks });
      await council(tx, { startedAt: WINDOW.to, tasks });
      await council(tx, { tasks: [{ charge: 7 }] });
      let sequence = 0;
      const spend = (user: string | null, workload: string, at = STARTED) =>
        tx.execute(
          `insert into public.provider_cost_events
             (occurred_at, user_id, capability, provider, model, unit_basis, units,
              provider_cost_cents, provider_estimated_cost_microusd, workload, source_ref)
           values ($1, $2, 'chat', 'openai', null, 'token', 1, 1, 40, $3, $4)`,
          [at, user, workload, `council-stats-${(sequence += 1)}`],
        );
      await spend('council_stats_customer', 'council');
      await spend('council_stats_customer', 'chat');
      await spend('council_stats_customer', 'council', WINDOW.to);
      for (const user of users) await spend(user, 'council');

      const report = await read(tx);
      expect(report.councils.started).toBe(1);
      expect(report.calls).toMatchObject({ finished: 1, failed: 0 });
      expect(report.charges?.averageMicrousd).toBe(7);
      expect(report.cost).toMatchObject({
        providerCostMicrousd: 40,
        providerCostPerCouncilMicrousd: 40,
        byMaker: [{ maker: getProviderDisplayLabel('openai'), providerCostMicrousd: 40 }],
      });
    });
  });
});
