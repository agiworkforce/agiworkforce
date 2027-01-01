// @vitest-environment node
import { randomUUID } from 'node:crypto';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { describe, expect, it, vi } from 'vitest';

import {
  act,
  advance,
  begin,
  connectionString,
  councilWith,
  hurry,
  ledger,
  person,
  quiet,
  read,
  RESEARCH_PLAN,
  roleOf,
  service,
  stage as world,
  total,
  useLiveCouncil,
  view,
  work,
  type Answer,
  type ProviderCall,
} from './live-council';

/**
 * Who pays for a call of a council that gave no answer: one the person stopped, one
 * that took too long, one its provider failed, and one the platform took away.
 */

type SettingsModule = typeof import('../settings');
const limits = vi.hoisted(() => ({ callTimeoutMs: null as number | null }));
vi.mock('../settings', async (importOriginal) => {
  const actual = await importOriginal<SettingsModule>();
  return {
    ...actual,
    readCouncilSettings: async () => {
      const settings = await actual.readCouncilSettings();
      return limits.callTimeoutMs === null
        ? settings
        : { ...settings, callTimeoutMs: limits.callTimeoutMs, callAttempts: 1 };
    },
  };
});

type Who = { userId: string; db: DatabaseAdapter };
type Key = Parameters<typeof read>[1];

const WRITTEN = 'The first option costs less over three years. '.repeat(40);
const busy = { message: 'overloaded', code: '529', retryable: false };
const refused = { message: 'bad request', code: '400', retryable: false };

interface Row {
  status: string;
  charged: number;
  held: number;
  outcome: string | null;
  cost: number;
  absorbed: number;
  costRows: number;
}

/** The calls in the ledger that gave no answer, with what was recorded as their cost. */
async function unanswered(userId: string): Promise<Row[]> {
  const rows = await service.query<Record<string, string | null>>(
    `select request.status, request.actual_cost_microusd as charged,
            request.estimated_cost_microusd as held, cost.outcome, cost.cost, cost.absorbed,
            cost.rows
       from public.managed_usage_requests request
       cross join lateral (
         select max(event.task_outcome) as outcome, count(*) as rows,
                coalesce(sum(event.provider_estimated_cost_microusd), 0) as cost,
                coalesce(sum(event.provider_estimated_cost_microusd)
                           filter (where event.source_ref like 'absorbed%'), 0) as absorbed
           from public.provider_cost_events event
          where event.user_id = $1 and strpos(event.source_ref, request.idempotency_key) > 0
       ) cost
      where request.user_id = $1 and starts_with(request.idempotency_key, 'council.')
        and coalesce(cost.outcome, '') <> 'delivered'
      order by request.created_at`,
    [userId],
  );
  return rows.map((row) => ({
    status: String(row['status']),
    charged: Number(row['charged'] ?? 0),
    held: Number(row['held']),
    outcome: row['outcome'] ?? null,
    cost: Number(row['cost']),
    absorbed: Number(row['absorbed']),
    costRows: Number(row['rows']),
  }));
}

/** Leaves nothing of the day in which this account's calls without an answer are free. */
async function spendDay(userId: string): Promise<void> {
  const { staysUncharged, unchargedDayMicrousd } = await import('@/lib/services/uncharged-day');
  const allowanceMicrousd = unchargedDayMicrousd('max');
  await staysUncharged({
    userId,
    turnId: randomUUID(),
    costMicrousd: allowanceMicrousd,
    allowanceMicrousd,
  });
}

/** Presses Stop once the calls of this kind are running, and can be read where that is asked for. */
async function stopDuring(
  who: Who,
  key: Key,
  role: ReturnType<typeof roleOf>,
  count: number,
  readable: boolean,
): Promise<void> {
  const running = work();
  const kind = role === 'work' ? 'work' : role;
  await expect
    .poll(
      async () => {
        const state = await read(who, key);
        const tasks = state.tasks.filter((task) => task.kind === kind);
        const started = tasks.filter((task) => task.billingState === 'started');
        return readable ? started.filter((task) => task.output !== '').length : started.length;
      },
      { timeout: 20_000 },
    )
    .toBe(count);
  await act(who.db, key, { action: 'cancel' });
  await running;
}

const during =
  (role: ReturnType<typeof roleOf>, answer: Answer) =>
  (call: ProviderCall): Answer =>
    roleOf(call) === role ? answer : quiet(call);

/** What the council says it used is what the ledger took, and nothing is left open. */
async function booksAgree(who: Who, key: Key): Promise<void> {
  const rows = await ledger(who.userId);
  const state = await read(who, key);
  expect(state.tasks.reduce((sum, task) => sum + task.chargeMicrousd, 0)).toBe(total(rows));
  expect(rows.filter((row) => ['reserved', 'provider_started'].includes(row.status))).toEqual([]);
  expect(state.tasks.filter((task) => task.heldMicrousd > 0)).toEqual([]);
}

// llm-guardrail-allow: requires a local disposable _test database holding the full chain.
describe.skipIf(!connectionString)('a call of a council that gave no answer', () => {
  useLiveCouncil();

  describe('that the person stopped', () => {
    it('is paid for what it used when they could read it, once', async () => {
      const who = await person();
      const { key } = await begin(who);
      world.answer = during('respond', { begins: WRITTEN });
      await stopDuring(who, key, 'respond', 3, true);

      const rows = await unanswered(who.userId);
      expect(rows).toHaveLength(3);
      for (const row of rows) {
        expect(row).toMatchObject({ status: 'completed', outcome: 'stopped', costRows: 1 });
        expect(row.charged).toBeGreaterThan(0);
        expect(row.charged).toBeLessThan(row.held / 2);
        expect(row.absorbed).toBe(0);
      }
      await booksAgree(who, key);

      // Its end is told again, as after a restart.
      const paid = total(await ledger(who.userId));
      await advance.reconcileCouncil(who.db, key);
      const { endLostCalls } = await import('../run-task');
      await endLostCalls(who.db, key);
      expect(total(await ledger(who.userId))).toBe(paid);
      expect(await unanswered(who.userId)).toEqual(rows);
    }, 60_000);

    it('is not paid for when it had written nothing, and is recorded at an estimate', async () => {
      const who = await person();
      const { key } = await begin(who);
      world.answer = during('respond', { hang: true });
      await stopDuring(who, key, 'respond', 3, false);

      const rows = await unanswered(who.userId);
      expect(rows).toHaveLength(3);
      for (const row of rows) {
        expect(row).toMatchObject({ status: 'released', charged: 0, costRows: 1 });
        expect(row.cost).toBeGreaterThan(0);
        expect(row.cost).toBeLessThan(row.held / 2);
      }
      await booksAgree(who, key);
    }, 60_000);

    it('is paid for without text once the day for such calls is spent', async () => {
      const who = await person();
      await spendDay(who.userId);
      const { key } = await begin(who);
      world.answer = during('respond', { hang: true });
      await stopDuring(who, key, 'respond', 3, false);

      const rows = await unanswered(who.userId);
      expect(rows).toHaveLength(0);
      const state = await read(who, key);
      const stopped = state.tasks.filter((task) => task.kind === 'respond');
      expect(stopped).toHaveLength(3);
      for (const task of stopped) expect(task.chargeMicrousd).toBeGreaterThan(0);
      await booksAgree(who, key);
    }, 60_000);

    it('had nothing to read while it wrote only its own notation', async () => {
      const who = await person();
      const { key } = await begin(who);
      world.answer = during('plan', { begins: `{"objective":"${WRITTEN}` });
      await stopDuring(who, key, 'plan', 1, true);

      const state = await read(who, key);
      expect(state.tasks.filter((task) => task.kind === 'plan')).toHaveLength(1);
      expect(await unanswered(who.userId)).toMatchObject([{ status: 'released', charged: 0 }]);
      await booksAgree(who, key);
    }, 60_000);

    it('keeps the steps that were finished before the stop', async () => {
      const who = await person();
      const config = await councilWith(who, {
        id: 'researcher',
        function: 'specialist',
        role: 'researcher',
      });
      const { key } = await begin(who, config);
      const FIRST_STEP = 50_000;
      let steps = 0;
      world.answer = (call: ProviderCall) => {
        if (roleOf(call) === 'plan') return { text: RESEARCH_PLAN };
        if (roleOf(call) !== 'work') return quiet(call);
        steps += 1;
        return steps === 1
          ? { tool: 'web_search', args: [{ query: 'price' }], input: FIRST_STEP }
          : { hang: true };
      };
      await stopDuring(who, key, 'work', 1, true);

      expect(steps).toBe(2);
      const [usage] = await service.query<{ input: string; status: string }>(
        `select usage ->> 'inputTokens' as input, status from public.managed_usage_requests
          where user_id = $1 and usage ->> 'reason' = 'council_stopped'`,
        [who.userId],
      );
      expect(usage?.status).toBe('completed');
      expect(Number(usage?.input)).toBeGreaterThanOrEqual(FIRST_STEP);
      await booksAgree(who, key);
    }, 60_000);
  });

  it('falls under the day for such calls when it took too long, and is recorded at an estimate', async () => {
    limits.callTimeoutMs = 400;
    try {
      const who = await person();
      const { key } = await begin(who);
      world.answer = during('respond', { begins: WRITTEN });
      await work();
      const rows = await unanswered(who.userId);
      expect(rows).toHaveLength(3);
      for (const row of rows) {
        expect(row).toMatchObject({ status: 'released', charged: 0 });
        expect(row.cost).toBeGreaterThan(0);
        expect(row.cost).toBeLessThan(row.held / 2);
      }
      await booksAgree(who, key);

      const other = await person();
      await spendDay(other.userId);
      const late = await begin(other);
      await work(1);
      const state = await read(other, late.key);
      const slow = state.tasks.filter((task) => task.kind === 'respond');
      expect(slow.map((task) => task.status)).toEqual(['failed', 'failed', 'failed']);
      for (const task of slow) expect(task.chargeMicrousd).toBeGreaterThan(0);
      await booksAgree(other, late.key);
    } finally {
      limits.callTimeoutMs = null;
    }
  }, 60_000);

  it('is never paid for when its provider failed by itself, and is recorded at what had arrived', async () => {
    const who = await person();
    await spendDay(who.userId);
    const { key } = await begin(who);
    world.answer = during('respond', { begins: WRITTEN, error: busy });
    const rest = hurry(key.runId);
    await work().finally(rest);
    const rows = await unanswered(who.userId);
    expect(rows.length).toBeGreaterThanOrEqual(3);
    for (const row of rows) {
      expect(row).toMatchObject({ status: 'released', charged: 0 });
      expect(row.cost).toBeGreaterThan(0);
      expect(row.cost).toBeLessThan(row.held / 2);
    }
    await booksAgree(who, key);
  }, 60_000);

  it('has cost nothing when its provider refused it', async () => {
    const who = await person();
    const { key } = await begin(who);
    world.answer = during('respond', { error: refused });
    await work();
    const rows = await unanswered(who.userId);
    expect(rows).toHaveLength(3);
    for (const row of rows) expect(row).toMatchObject({ status: 'released', charged: 0, cost: 0 });
    await booksAgree(who, key);
  }, 60_000);

  it.each(['moved to another workflow', 'ended by the platform'] as const)(
    'is never paid for when its council was %s',
    async (how) => {
      const who = await person();
      await spendDay(who.userId);
      const { key } = await begin(who);
      world.answer = during('respond', { begins: WRITTEN });
      const running = work();
      await expect
        .poll(
          async () =>
            (await read(who, key)).tasks.filter(
              (task) => task.kind === 'respond' && task.output !== '',
            ).length,
          { timeout: 20_000 },
        )
        .toBe(3);
      await service.execute(
        how === 'ended by the platform'
          ? `update public.cloud_agent_runs
                set state = 'failed', completed_at = now(), cancellation_requested_at = now()
              where id = $1`
          : `update public.councils set launch_id = gen_random_uuid() where run_id = $1`,
        [key.runId],
      );
      await running;
      const rows = await unanswered(who.userId);
      expect(rows).toHaveLength(3);
      for (const row of rows) {
        expect(row).toMatchObject({ status: 'released', charged: 0 });
        expect(row.cost).toBeGreaterThan(0);
        expect(row.cost).toBeLessThan(row.held / 2);
      }
      await booksAgree(who, key);
    },
    60_000,
  );

  it('leaves a council that finished at the list price of what its providers counted', async () => {
    const who = await person();
    await spendDay(who.userId);
    const { key } = await begin(who);
    await work();
    const state = await read(who, key);
    expect(state.outcome).toBe('completed');
    const { LLMCostCalculator } = await import('@/lib/services/llm-cost-calculator');
    const rows = await ledger(who.userId);
    expect(rows).toHaveLength(state.tasks.length);
    for (const row of rows) {
      expect(row.status).toBe('completed');
      // The stand-in providers count this much for every answer.
      expect(Number(row.actual_cost_microusd)).toBe(
        LLMCostCalculator.estimateListCostMicrousd(row.model, 2_000, 1_000),
      );
    }
    expect(await unanswered(who.userId)).toEqual([]);
    const seen = await view.viewCouncil(who.db, key, state);
    expect(seen.outcome).toBe('completed');
    await booksAgree(who, key);
  }, 60_000);
});
