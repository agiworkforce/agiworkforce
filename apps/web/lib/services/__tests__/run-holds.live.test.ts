// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDatabaseClient, type DatabaseAdapter } from '@agiworkforce/data-layer';
import {
  DEFAULT_RESEARCH_DELIVERABLE,
  getDefaultModelFor,
  getModelMetadataById,
} from '@agiworkforce/types';

import { getPlanWeeklyUsageCapMicrousd } from '@/lib/server/managed-usage-policy';

import { allowOnlyTestDatabase } from './fixtures/local-only-network';

type LoggerModule = typeof import('@/lib/logger');
type NeonDbModule = typeof import('@/lib/server/neon-db');
type PlatformLeversModule = typeof import('@/lib/feature-flags/platform-levers');
type UsageLimitPromotionServiceModule =
  typeof import('@/lib/services/usage-limit-promotion-service');
type ToolLoopStreamModule =
  typeof import('@/app/api/llm/v1/chat/completions/lib/tool-loop-anthropic');
type SettleModule = typeof import('@/lib/workflows/steps/settle-workflow-invocation');
type WebSearchModule = typeof import('@/lib/web-search/web-search-tool');
type AutoReloadModule = typeof import('@/lib/services/auto-reload-service');
type StepSink =
  import('@/app/api/llm/v1/chat/completions/lib/tool-loop-anthropic').ToolLoopStepSink;
type Processed = import('@/app/api/llm/v1/chat/completions/lib/request-processor').ProcessedRequest;
type WorkflowInput = import('@/lib/workflows/cloud-agent-workflow-input').CloudAgentWorkflowInput;

/**
 * What a run holds while it goes from process to process, against real
 * PostgreSQL: the real durable step, tool loop, research loop, operation ledger
 * and usage ledger. Only the provider and the tools are stand-ins.
 * `AGI_PAY_PER_USE_TEST_DATABASE_URL` holds the chain up to 0488.
 */
const connectionString = allowOnlyTestDatabase(process.env['AGI_PAY_PER_USE_TEST_DATABASE_URL']);

interface ProviderRequest {
  model: string;
  max_tokens: number;
  messages: Processed['llmRequest']['messages'];
  tools?: unknown[];
}
type Provider = (request: ProviderRequest, sink: StepSink) => ReadableStream;

const world = vi.hoisted(() => ({
  db: null as unknown,
  provider: null as unknown,
  settled: [] as string[],
  searches: 0,
  afterTool: (): void => undefined,
}));

vi.mock('server-only', () => ({}));
vi.mock('workflow', () => ({
  FatalError: class FatalError extends Error {},
  RetryableError: class RetryableError extends Error {},
  getWorkflowMetadata: () => ({ workflowRunId: 'wrun_run_holds' }),
  getWritable: () => ({
    getWriter: () => ({
      write: async () => undefined,
      close: async () => undefined,
      releaseLock: () => undefined,
    }),
  }),
}));
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<NeonDbModule>()),
  getNeonDb: () => world.db,
}));
vi.mock('@/lib/feature-flags/platform-levers', async (importOriginal) => ({
  ...(await importOriginal<PlatformLeversModule>()),
  platformLeverOn: async () => true,
}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/services/usage-limit-promotion-service', async (importOriginal) => ({
  ...(await importOriginal<UsageLimitPromotionServiceModule>()),
  resolvePromotionalCaps: async ({ caps }: { caps: unknown }) => caps,
}));
vi.mock('@/lib/services/auto-reload-service', async (importOriginal) => ({
  ...(await importOriginal<AutoReloadModule>()),
  maybeTriggerAutoReload: vi.fn(),
}));
vi.mock('@/app/api/llm/v1/chat/completions/lib/tool-loop-anthropic', async (importOriginal) => ({
  ...(await importOriginal<ToolLoopStreamModule>()),
  buildToolLoopStream: async (
    _provider: string,
    _processed: unknown,
    request: ProviderRequest,
    _model: string,
    sink: StepSink,
  ) => (world.provider as Provider)(request, sink),
}));
vi.mock('@/lib/workflows/steps/settle-workflow-invocation', async (importOriginal) => ({
  ...(await importOriginal<SettleModule>()),
  settleWorkflowInvocation: async (_input: unknown, outcome: string) => {
    world.settled.push(outcome);
  },
}));
vi.mock('@/lib/web-search/web-search-tool', async (importOriginal) => ({
  ...(await importOriginal<WebSearchModule>()),
  webSearchBackendConfigured: () => true,
  executeWebSearch: async () => {
    world.afterTool();
    world.searches += 1;
    const n = world.searches;
    return {
      ok: true,
      query: `topic ${n}`,
      billableCalls: 1,
      results: [
        {
          url: `https://example.com/${n}`,
          title: `Source ${n}`,
          snippet: 'finding '.repeat(2_000),
        },
      ],
    };
  },
}));

const MODEL = getModelMetadataById(getDefaultModelFor('premium', 'chat')!)!;
const BALANCE_MICROUSD = 4_000_000;
const WEEKLY_CAP_MICROUSD = getPlanWeeklyUsageCapMicrousd('ultra')!;
const OUTPUT_TOKENS = 8_000;
const PAST_HANDOVER_MS = 300_000;
const SEARCH_TOOL = {
  type: 'function',
  function: {
    name: 'web_search',
    description: 'Search the web.',
    parameters: { type: 'object', properties: { query: { type: 'string' } } },
  },
};

let db: DatabaseAdapter;
let usage: typeof import('@/lib/services/managed-usage-request-service');
let accounting: typeof import('@/lib/services/managed-usage-accounting-service');
let operations: typeof import('@/lib/services/cloud-agent-execution-service');
let credits: typeof import('@/lib/services/prepaid-credit-service');
let scope: typeof import('@/lib/server/claimed-user-scope-db');
let invocation: typeof import('@/lib/workflows/steps/execute-cloud-agent-invocation');
let workflowInput: typeof import('@/lib/workflows/cloud-agent-workflow-input');
let processor: typeof import('@/app/api/llm/v1/chat/completions/lib/request-processor');

let clockOffset = 0;
let userId = '';

function stream(frames: unknown[]): ReadableStream {
  const encoder = new TextEncoder();
  return new ReadableStream({
    start(controller) {
      for (const frame of frames) {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(frame)}\n\n`));
      }
      controller.close();
    },
  });
}

function bill(sink: StepSink, asked: ProviderRequest): void {
  accounting.accumulateObservedProviderUsage(
    sink.usage!,
    {
      inputTokens: processor.estimateManagedPromptTokens(asked as never),
      outputTokens: Math.min(OUTPUT_TOKENS, asked.max_tokens),
    },
    { provider: MODEL.provider, model: MODEL.id },
  );
}

const frame = (delta: Record<string, unknown>, finishReason: string | null = null) => ({
  choices: [{ index: 0, delta, finish_reason: finishReason }],
  model: MODEL.id,
});
const callTool = (id: string, name: string, args: Record<string, unknown>) => [
  frame({
    tool_calls: [
      { index: 0, id, type: 'function', function: { name, arguments: JSON.stringify(args) } },
    ],
  }),
  frame({}, 'tool_calls'),
];
const say = (content: string) => [frame({ content }), frame({}, 'stop')];

/** A run that searches in every call it is allowed to, and writes when it is not. */
function endlessResearch(callsPerProcess: number): { calls: () => number; reports: () => number } {
  let calls = 0;
  let reports = 0;
  const provider: Provider = (asked, sink) => {
    calls += 1;
    bill(sink, asked);
    if (calls % callsPerProcess === 0) clockOffset += PAST_HANDOVER_MS;
    if (asked.tools?.length) {
      return stream(callTool(`call_${calls}`, 'web_search', { query: `topic ${calls}` }));
    }
    reports += 1;
    return stream(say(`# Report\n\n${'What the sources say. '.repeat(40)}`));
  };
  world.provider = provider;
  world.afterTool = () => undefined;
  return { calls: () => calls, reports: () => reports };
}

/** A task that never finishes by itself; every process lives for a few of its steps. */
function endlessTask(stepsPerProcess: number): { calls: () => number } {
  let calls = 0;
  const provider: Provider = (asked, sink) => {
    calls += 1;
    bill(sink, asked);
    return stream(callTool(`call_${calls}`, 'web_search', { query: `topic ${calls}` }));
  };
  world.provider = provider;
  world.afterTool = () => {
    if (calls % stepsPerProcess === 0) clockOffset += PAST_HANDOVER_MS;
  };
  return { calls: () => calls };
}

async function freeWithCredits(microusd = BALANCE_MICROUSD): Promise<void> {
  await db.execute('update public.profiles set usage_credits_enabled = true where id = $1', [
    userId,
  ]);
  const accountId = await credits.openPrepaidCreditPeriod(db, userId);
  await db.query(`select add_credits_microusd($1, $2, $3, $4, 'purchase', '{}'::jsonb)`, [
    userId,
    accountId,
    microusd,
    `Credit top-up purchase cs_${userId}`,
  ]);
}

async function paidPlan(microusd = BALANCE_MICROUSD): Promise<void> {
  const [subscription] = await db.query<{ id: string }>(
    `insert into public.subscriptions
       (user_id, plan_tier, status, current_period_start, current_period_end)
     values ($1, 'ultra', 'active', now() - interval '1 day', now() + interval '29 days')
     returning id`,
    [userId],
  );
  await db.execute(
    `insert into public.token_credits
       (user_id, subscription_id, period_start, period_end, credits_allocated_cents,
        credits_allocated_microusd)
     values ($1, $2, now() - interval '1 day', now() + interval '29 days', $3, $4)`,
    [userId, subscription!.id, microusd / 10_000, microusd],
  );
}

/**
 * What may be spent: a balance to the last cent, and on a plan one call more, which
 * runs while there is room for what admission estimated and is counted in full.
 */
const mostSpent = (plan: 'free' | 'ultra', microusd: number): number =>
  plan === 'free' ? microusd : microusd + 200_000;

async function left(): Promise<number> {
  const [row] = await db.query<{ remaining: string }>(
    `select sum(credits_allocated_microusd - credits_used_microusd)::text as remaining
       from public.token_credits where user_id = $1`,
    [userId],
  );
  return Number(row!.remaining);
}

async function startRun(): Promise<string> {
  const [run] = await db.query<{ id: string }>(
    `insert into public.cloud_agent_runs
       (user_id, request_id, origin_surface, work_mode, provider, model, state)
     values ($1, $2, 'web', 'agiwork', $3, $4, 'running') returning id`,
    [userId, `run-${randomUUID()}`, MODEL.provider, MODEL.id],
  );
  return run!.id;
}

interface Leg {
  key: string;
  plan: 'free' | 'ultra';
  runId: string;
  messages?: Processed['llmRequest']['messages'];
  research?: boolean;
  continuation?: WorkflowInput['continuation'];
}

async function openLeg(leg: Leg) {
  const onCredits = leg.plan === 'free';
  const planTier = onCredits ? credits.CREDIT_TURN_PLAN : leg.plan;
  const reservation = await usage.reserveManagedUsageRequest({
    db: scope.createClaimedUserScopedDb(db, { userId, organizationId: null }),
    userId,
    organizationId: null,
    idempotencyKey: leg.key,
    requestHash: 'd'.repeat(64),
    provider: MODEL.provider,
    model: MODEL.id,
    estimatedCostMicrousd: 50_000,
    planTier,
    isFlagship: false,
    leaseSeconds: 3_600,
    ...(onCredits ? { funding: 'extra_usage' as const, countsAsCreditTurn: true } : {}),
  });
  await usage.markManagedUsageProviderStarted(reservation);
  const processed = {
    killSwitchSubject: {
      userId,
      workspaceId: null,
      role: null,
      plan: leg.plan,
      region: null,
      country: null,
      surface: 'web',
      clientVersion: null,
    },
    contextPolicySnapshot: {
      version: 1,
      userId,
      organizationId: null,
      policy: {
        allowMemory: true,
        allowPastChats: true,
        allowConnectorResults: true,
        allowWebResults: true,
      },
    },
    chatSurface: 'web',
    requestId: leg.key,
    chatRequest: {
      model: MODEL.id,
      messages: [],
      stream: true,
      work_mode: 'agiwork',
      max_tokens: OUTPUT_TOKENS,
    },
    requestedModel: MODEL.id,
    provider: MODEL.provider,
    estimatedCostCents: 5,
    estimatedCostMicrousd: 50_000,
    estimatedPromptTokens: 100,
    maxTokens: OUTPUT_TOKENS,
    usedFallback: false,
    originalModel: MODEL.id,
    resolvedTaskType: 'general',
    classifierConfidence: 1,
    resolvedSlot: null,
    quotaFeature: 'chat',
    quotaWarningHeader: null,
    isFlagshipRequest: false,
    indicResult: {},
    subscriptionTier: planTier,
    creditFunded: onCredits,
    managedUsage: reservation,
    ...(leg.research
      ? {
          researchMode: true,
          researchResume: {
            sources: [],
            steps: [],
            approvedSteps: [
              { id: 'plan-1', type: 'search', description: 'topic 1', status: 'pending' },
              { id: 'plan-2', type: 'search', description: 'topic 2', status: 'pending' },
            ],
            deliverable: DEFAULT_RESEARCH_DELIVERABLE,
          },
        }
      : {}),
    llmRequest: {
      model: MODEL.id,
      messages: leg.messages ?? [
        { role: 'user', content: 'Search the web and compare the options.' },
      ],
      max_tokens: OUTPUT_TOKENS,
      stream: true,
      tools: [SEARCH_TOOL],
    },
  } as unknown as Processed;
  const input = workflowInput.buildCloudAgentWorkflowInput({
    runId: leg.runId,
    userId,
    processed,
    mcpTools: [],
    approvalMode: 'auto',
    ...(leg.research ? { research: { connectorIds: [], fileSources: [] } } : {}),
    ...(leg.continuation ? { continuation: leg.continuation } : {}),
  });
  return { reservation, input };
}

async function runToTheEnd(input: WorkflowInput): Promise<number> {
  let next = input;
  for (let processes = 1; processes <= 200; processes += 1) {
    const result = await invocation.executeCloudAgentWorkflowInvocation(
      JSON.parse(JSON.stringify(next)) as WorkflowInput,
    );
    if (result.kind !== 'continue') return processes;
    next = result.input;
  }
  throw new Error('The run never ended');
}

async function settle(leg: Awaited<ReturnType<typeof openLeg>>, runId: string) {
  const spent = await operations.getCloudAgentExecutionUsage(db, {
    userId,
    runId,
    billingIdempotencyKey: leg.reservation.idempotencyKey,
  });
  const cost = Math.ceil(
    accounting.observedManagedUsageChargeMicrousd(spent, {
      provider: MODEL.provider,
      model: MODEL.id,
    }),
  );
  const settlement = await usage.finalizeManagedUsageRequest({
    ...leg.reservation,
    outcome: 'completed',
    actualCostMicrousd: cost,
  });
  return { cost, settlement };
}

/** What the searches of the run cost, each on a hold of its own. */
async function searchCost(): Promise<number> {
  const [row] = await db.query<{ cost: string }>(
    `select coalesce(sum(actual_cost_microusd), 0)::text as cost
       from public.managed_usage_requests
      where user_id = $1 and model <> $2`,
    [userId, MODEL.id],
  );
  return Number(row!.cost);
}

// llm-guardrail-allow: requires a local disposable _test database holding the full chain.
describe.skipIf(!connectionString)(
  'a run holds what it may spend, whatever process it is in',
  () => {
    beforeAll(async () => {
      db = createDatabaseClient({
        provider: 'postgres',
        connectionString: connectionString!,
        poolSize: 6,
      });
      world.db = db;
      usage = await import('@/lib/services/managed-usage-request-service');
      accounting = await import('@/lib/services/managed-usage-accounting-service');
      operations = await import('@/lib/services/cloud-agent-execution-service');
      credits = await import('@/lib/services/prepaid-credit-service');
      scope = await import('@/lib/server/claimed-user-scope-db');
      workflowInput = await import('@/lib/workflows/cloud-agent-workflow-input');
      processor = await import('@/app/api/llm/v1/chat/completions/lib/request-processor');
      invocation = await import('@/lib/workflows/steps/execute-cloud-agent-invocation');
    }, 180_000);

    beforeEach(async () => {
      userId = `run-holds-${randomUUID()}`;
      clockOffset = 0;
      world.searches = 0;
      world.settled.length = 0;
      const realNow = Date.now.bind(Date);
      vi.spyOn(Date, 'now').mockImplementation(() => realNow() + clockOffset);
      await db.execute('insert into public.profiles (id, email) values ($1, $2)', [
        userId,
        `${userId}@example.com`,
      ]);
    });
    afterEach(async () => {
      vi.restoreAllMocks();
      for (const table of [
        'cloud_agent_execution_operations',
        'cloud_agent_events',
        'cloud_agent_runs',
        'managed_usage_requests',
        'credit_settlement_jobs',
        'credit_idempotency_keys',
        'expiring_credit_purchases',
        'credit_transactions',
        'token_credits',
        'subscriptions',
      ]) {
        await db.execute(`delete from public.${table} where user_id = $1`, [userId]);
      }
      await db.execute('delete from public.profiles where id = $1', [userId]);
    });
    afterAll(async () => {
      await db?.dispose();
    });

    it('reaches no other service, not even through a local proxy', async () => {
      await expect(fetch('https://api.stripe.com/v1/charges')).rejects.toMatchObject({
        cause: { name: 'OutsideConnectionRefusedError', target: 'api.stripe.com:443' },
      });
      await expect(fetch('https://127.0.0.1:18080/')).rejects.toMatchObject({
        cause: { name: 'OutsideConnectionRefusedError' },
      });
      expect((await db.query<{ one: number }>('select 1 as one'))[0]?.one).toBe(1);
    });

    describe.each([
      ['Free, on bought credits', 'free', freeWithCredits],
      ['a paid plan', 'ultra', paidPlan],
    ] as const)('%s', (_name, plan, open) => {
      it.each([
        ['in one process', 1_000],
        ['handed over every two steps', 2],
      ])(
        'never costs more than its balance: %s',
        async (_how, stepsPerProcess) => {
          await open();
          const task = endlessTask(stepsPerProcess);
          const runId = await startRun();
          const leg = await openLeg({ key: `task-${userId}`, plan, runId });
          const processes = await runToTheEnd(leg.input);
          if (stepsPerProcess === 2) expect(processes).toBeGreaterThan(2);

          const { cost, settlement } = await settle(leg, runId);
          expect(task.calls()).toBeGreaterThan(4);
          const total = cost + (await searchCost());
          expect(total).toBeGreaterThan(cost);
          expect(total).toBeLessThanOrEqual(mostSpent(plan, BALANCE_MICROUSD));
          expect(total).toBeGreaterThan(BALANCE_MICROUSD / 2);
          expect(settlement.settlementStatus).toBe('succeeded');
          expect(await left()).toBe(Math.max(0, BALANCE_MICROUSD - total));
        },
        180_000,
      );

      it('holds no step twice when a process dies and its work is taken up again', async () => {
        await open();
        const task = endlessTask(3);
        const runId = await startRun();
        const leg = await openLeg({ key: `died-${userId}`, plan, runId });
        const first = await invocation.executeCloudAgentWorkflowInvocation(
          JSON.parse(JSON.stringify(leg.input)) as WorkflowInput,
        );
        // Its answer was lost, so the same input is run again: the calls it made are
        // replayed from the ledger, and the run goes on after them.
        const again = await invocation.executeCloudAgentWorkflowInvocation(
          JSON.parse(JSON.stringify(leg.input)) as WorkflowInput,
        );
        const [booked] = await db.query<{ calls: number }>(
          `select count(*)::integer as calls from public.cloud_agent_execution_operations
            where run_id = $1 and operation_kind = 'provider'`,
          [runId],
        );
        expect(task.calls()).toBe(booked!.calls);
        expect([first.kind, again.kind]).toEqual(['continue', 'continue']);
        if (again.kind === 'continue') await runToTheEnd(again.input);

        const { cost } = await settle(leg, runId);
        const total = cost + (await searchCost());
        expect(total).toBeLessThanOrEqual(mostSpent(plan, BALANCE_MICROUSD));
        expect(total).toBeGreaterThan(BALANCE_MICROUSD / 2);
        expect(await left()).toBe(Math.max(0, BALANCE_MICROUSD - total));
      }, 180_000);

      it.each<[string, number, number]>([
        ['ends early with its report', 700_000, 1],
        ...(plan === 'free'
          ? ([['ends with its notes when not even a report is covered', 150_000, 0]] as [
              string,
              number,
              number,
            ][])
          : ([
              ['writes its report although the month ran out', 200_000, 1],
              ['stops when the month ran out before any search', 150_000, 0],
            ] as [string, number, number][])),
      ])(
        'research %s',
        async (_how, balanceMicrousd, reports) => {
          await open(balanceMicrousd);
          const research = endlessResearch(2);
          const runId = await startRun();
          const leg = await openLeg({ key: `research-${userId}`, plan, runId, research: true });
          await runToTheEnd(leg.input);

          const { cost, settlement } = await settle(leg, runId);
          const total = cost + (await searchCost());
          expect(research.reports()).toBe(reports);
          if (plan === 'free') expect(total).toBeLessThanOrEqual(balanceMicrousd);
          expect(settlement.settlementStatus).toBe('succeeded');
          expect(await left()).toBe(Math.max(0, balanceMicrousd - total));
        },
        180_000,
      );

      it('starts a leg after a pause on its own hold, from what the first leg left', async () => {
        await open();
        const task = endlessTask(1_000);
        const runId = await startRun();
        const provider = world.provider as Provider;
        let lastMessages: Processed['llmRequest']['messages'] = [];
        world.provider = (asked: ProviderRequest, sink: StepSink) => {
          lastMessages = asked.messages;
          return provider(asked, sink);
        };
        await db.execute(
          'update public.cloud_agent_runs set pause_requested_at = now() where id = $1',
          [runId],
        );
        const first = await openLeg({ key: `leg-1-${userId}`, plan, runId });
        await runToTheEnd(first.input);
        expect(world.settled).toEqual(['paused']);
        const one = await settle(first, runId);
        await db.execute(
          `update public.cloud_agent_runs set pause_requested_at = null, state = 'running' where id = $1`,
          [runId],
        );

        const second = await openLeg({
          key: `leg-2-${userId}`,
          plan,
          runId,
          messages: lastMessages,
          continuation: {
            eventSessionId: runId,
            eventTurnId: 'turn-1',
            initialEventSequence: 5_000,
            initialCompletedSteps: task.calls(),
            invocationContinuation: true,
          },
        });
        await runToTheEnd(second.input);
        const two = await settle(second, runId);

        const total = one.cost + two.cost + (await searchCost());
        expect(two.cost).toBeGreaterThan(0);
        expect(total).toBeLessThanOrEqual(mostSpent(plan, BALANCE_MICROUSD));
        expect(await left()).toBe(Math.max(0, BALANCE_MICROUSD - total));
      }, 180_000);
    });

    it('a task on credits signs in every process it runs in, and stops when it is over', async () => {
      await freeWithCredits();
      const task = endlessTask(2);
      const signed: boolean[] = [];
      const provider = world.provider as Provider;
      const lost = `update public.managed_usage_requests
                       set credit_call_seen_at = now() - interval '1 hour'
                     where user_id = $1 and credit_call_seen_at is not null`;
      const endsAfterSix: Provider = (asked, sink) => {
        if (task.calls() < 6) return provider(asked, sink);
        bill(sink, asked);
        return stream(say('Done.'));
      };
      world.provider = endsAfterSix;
      const runId = await startRun();
      const leg = await openLeg({ key: `signs-${userId}`, plan: 'free', runId });
      const afterTool = world.afterTool;
      world.afterTool = () => {
        void db
          .query<{ fresh: boolean }>(
            `select credit_call_seen_at > now() - interval '1 minute' as fresh
               from public.managed_usage_requests
              where user_id = $1 and credit_call_seen_at is not null`,
            [userId],
          )
          .then(([row]) => signed.push(row!.fresh));
        afterTool();
      };
      let input: WorkflowInput | null = leg.input;
      let processes = 0;
      while (input) {
        await db.execute(lost, [userId]);
        const result = await invocation.executeCloudAgentWorkflowInvocation(input);
        processes += 1;
        input = result.kind === 'continue' ? result.input : null;
      }
      expect(processes).toBeGreaterThan(1);
      expect(signed.length).toBeGreaterThan(1);
      expect(signed.every(Boolean)).toBe(true);
    }, 180_000);

    it('research on a plan goes its whole way when the weekly window fills on the way', async () => {
      await paidPlan(50_000_000);
      const run = async (key: string) => {
        const research = endlessResearch(3);
        const searchesBefore = world.searches;
        const runId = await startRun();
        const leg = await openLeg({
          key: `${key}-${userId}`,
          plan: 'ultra',
          runId,
          research: true,
        });
        await runToTheEnd(leg.input);
        const { cost } = await settle(leg, runId);
        return {
          calls: research.calls(),
          reports: research.reports(),
          searches: world.searches - searchesBefore,
          cost,
        };
      };
      const withRoom = await run('room');
      await db.execute(
        `insert into public.credit_transactions
           (user_id, credit_account_id, transaction_type, amount_microusd, metadata)
         select user_id, id, 'deduction',
                $2 - (select sum(amount_microusd) from public.credit_transactions
                       where user_id = $1 and transaction_type = 'deduction'),
                '{}'::jsonb
           from public.token_credits where user_id = $1`,
        [userId, WEEKLY_CAP_MICROUSD - 10_000],
      );
      const atTheLimit = await run('limit');
      expect(withRoom).toMatchObject({ reports: 1 });
      expect(withRoom.cost).toBeGreaterThan(10_000);
      expect(atTheLimit).toEqual(withRoom);
    }, 180_000);
  },
);
