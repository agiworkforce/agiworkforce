// @vitest-environment node
import { randomUUID } from 'node:crypto';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { describe, expect, it, vi } from 'vitest';

import {
  act,
  advance,
  begin,
  calls,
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

const WRITTEN = 'The first option costs less over three years. '.repeat(40).trim();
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

/** What the person reads of the agents that did this, read from the database as after a reload. */
async function shownOf(who: Who, key: Key, kind: string) {
  const state = await read(who, key);
  const tasks = state.tasks.filter((task) => task.kind === kind);
  const turns = await Promise.all(
    tasks.map(async (task) => {
      const agent = state.agents.find((entry) => entry.id === task.agentId)!;
      const reply = await view.viewCouncilAgent(who.db, key, state, agent);
      return reply.turns.find((turn) => turn.taskId === task.id)!;
    }),
  );
  return turns.map(({ status, output, note }) => ({ status, output, note }));
}

const STOPPED = { status: 'cancelled', output: WRITTEN, note: 'This was stopped.' };

async function chatText(conversationId: string): Promise<string | undefined> {
  const [row] = await service.query<{ content: string }>(
    `select content from public.web_messages where conversation_id = $1 and role = 'assistant'`,
    [conversationId],
  );
  return row?.content;
}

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
      expect(await shownOf(who, key, 'respond')).toEqual([STOPPED, STOPPED, STOPPED]);

      // Its end is told again, as after a restart.
      const paid = total(await ledger(who.userId));
      await advance.reconcileCouncil(who.db, key);
      const { endLostCalls } = await import('../run-task');
      await endLostCalls(who.db, key);
      expect(total(await ledger(who.userId))).toBe(paid);
      expect(await unanswered(who.userId)).toEqual(rows);
      expect(await shownOf(who, key, 'respond')).toEqual([STOPPED, STOPPED, STOPPED]);
    }, 60_000);

    it('is not paid for when what they had read cannot be kept', async () => {
      const who = await person();
      const { key } = await begin(who);
      world.answer = during('respond', { begins: WRITTEN });
      world.beforeStatement = (sql) => {
        if (/set status = 'cancelled', note = \$5, output = \$6/u.test(sql)) {
          throw new Error('The database went away');
        }
      };
      await stopDuring(who, key, 'respond', 3, true);

      const rows = await unanswered(who.userId);
      expect(rows).toHaveLength(3);
      for (const row of rows) expect(row).toMatchObject({ status: 'released', charged: 0 });
      for (const turn of await shownOf(who, key, 'respond')) expect(turn.output).toBe('');
      await booksAgree(who, key);
    }, 60_000);

    it('stays with its agent, and reaches nobody who works after it', async () => {
      const who = await person();
      const { key } = await begin(who);
      let begun = false;
      world.answer = (call: ProviderCall) => {
        if (roleOf(call) !== 'respond' || begun) return quiet(call);
        begun = true;
        return { begins: WRITTEN };
      };
      const running = work();
      const writing = async () =>
        (await read(who, key)).tasks.find(
          (task) => task.kind === 'respond' && task.status === 'in_progress' && task.output !== '',
        );
      await expect
        .poll(async () => (await writing()) !== undefined, { timeout: 20_000 })
        .toBe(true);
      const agentId = (await writing())!.agentId;
      await act(who.db, key, { action: 'cancel_agent', agentId });
      await running;

      const after = await read(who, key);
      expect(after.outcome).not.toBe('cancelled');
      expect(after.answer).toContain('Take option one.');
      const shown = await shownOf(who, key, 'respond');
      expect(shown.filter((turn) => turn.status === 'completed')).toHaveLength(2);
      expect(shown.filter((turn) => turn.status === 'cancelled')).toEqual([STOPPED]);
      const later = calls().filter((call) => ['review', 'decide'].includes(roleOf(call)));
      expect(later.length).toBeGreaterThan(1);
      for (const call of later) expect(call.text).not.toContain('The first option costs less');
      expect(await unanswered(who.userId)).toMatchObject([{ status: 'completed' }]);
      await booksAgree(who, key);
    }, 60_000);

    it('stays in the chat when it was the final answer, until a second try writes one', async () => {
      const who = await person();
      const { key, conversationId } = await begin(who);
      world.answer = during('decide', { begins: WRITTEN });
      await stopDuring(who, key, 'decide', 1, true);

      const ended = await read(who, key);
      expect(ended.outcome).toBe('cancelled');
      expect(ended.limitations.map((entry) => entry.text)).toContain(
        'You stopped the council before this answer was finished.',
      );
      expect((await view.viewCouncil(who.db, key, ended)).answer).toBe(WRITTEN);
      expect(await chatText(conversationId)).toBe(WRITTEN);
      expect(await shownOf(who, key, 'decide')).toEqual([STOPPED]);
      expect(await unanswered(who.userId)).toMatchObject([{ status: 'completed' }]);
      await booksAgree(who, key);

      world.answer = quiet;
      const made = calls().length;
      const next = { ...key, runId: await act(who.db, key, { action: 'continue' }) };
      await work(1);
      expect((await read(who, next)).outcome).toBe('completed');
      expect(await chatText(conversationId)).toContain('Take option one.');
      for (const call of calls().slice(made)) {
        expect(call.text).not.toContain('The first option costs less');
      }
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
      expect(state.tasks.filter((task) => task.kind === 'plan')).toMatchObject([{ output: '' }]);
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
