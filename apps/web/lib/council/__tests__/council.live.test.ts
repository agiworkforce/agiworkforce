// @vitest-environment node
import { randomUUID } from 'node:crypto';

import { createDatabaseClient, type DatabaseAdapter } from '@agiworkforce/data-layer';
import {
  BILLING_PLAN_CATALOG_VERSION,
  type ChatRequest,
  type StreamChunk,
} from '@agiworkforce/types';
import { COUNCIL_LIMITS, type CouncilConfig } from '@agiworkforce/cloud-contracts';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { allowOnlyTestDatabase } from '@/lib/services/__tests__/fixtures/local-only-network';

type NeonDbModule = typeof import('@/lib/server/neon-db');
type AdapterProvidersModule =
  typeof import('@/app/api/llm/v1/chat/completions/lib/adapter-providers');
type WorkflowInput = import('@/lib/workflows/council-workflow-input').CouncilWorkflowInput;

/**
 * Whole councils against real PostgreSQL: the real start, workflow function,
 * steps, planner, prompts, admission, holds and settlement, all as the person’s
 * own database role. Only the model providers and the workflow engine around the
 * function are stand-ins.
 */
const connectionString = allowOnlyTestDatabase(
  process.env['AGI_LEDGER_CONCURRENCY_TEST_DATABASE_URL'],
);

interface ProviderCall {
  provider: string;
  request: ChatRequest;
  text: string;
  signal: AbortSignal;
}

type Answer =
  | { text: string; delayMs?: number; after?: Promise<void> }
  | { error: { message: string; code: string; retryable: boolean } }
  | { hang: true };

const world = vi.hoisted(() => ({
  db: null as unknown,
  calls: [] as unknown[],
  answer: null as unknown,
  started: [] as unknown[],
}));

vi.mock('server-only', () => ({}));
vi.mock('workflow', () => ({ sleep: async () => undefined }));
vi.mock('workflow/api', () => ({
  start: async (_workflow: unknown, [input]: [unknown]) => {
    world.started.push(input);
    return { runId: `wrun_${world.started.length}_${Math.random().toString(36).slice(2)}` };
  },
}));
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<NeonDbModule>()),
  getNeonDb: () => world.db,
}));
vi.mock('@/app/api/llm/v1/chat/completions/lib/adapter-providers', async (importOriginal) => {
  const actual = await importOriginal<AdapterProvidersModule>();
  return {
    ...actual,
    ADAPTER_PROVIDERS: Object.fromEntries(
      Object.entries(actual.ADAPTER_PROVIDERS).map(([provider, entry]) => [
        provider,
        {
          ...entry,
          buildAdapter: () => ({
            id: provider,
            stream: (request: ChatRequest, signal: AbortSignal) =>
              scriptedStream(provider, request, signal),
          }),
        },
      ]),
    ),
  };
});
vi.mock('@/app/api/chat/conversations/[id]/messages/lib/index-artifacts', () => ({
  scheduleArtifactIndexing: vi.fn(),
}));
vi.mock('@/app/api/chat/conversations/[id]/messages/lib/generate-title', () => ({
  scheduleConversationTitleGeneration: vi.fn(),
  generateTitle: vi.fn(async () => null),
}));

function requestText(request: ChatRequest): string {
  const parts = request.messages.map((message) =>
    typeof message.content === 'string' ? message.content : JSON.stringify(message.content),
  );
  return [JSON.stringify(request.system ?? ''), ...parts].join('\n').replace(/\\n/gu, '\n');
}

async function* scriptedStream(
  provider: string,
  request: ChatRequest,
  signal: AbortSignal,
): AsyncIterable<StreamChunk> {
  const call: ProviderCall = {
    provider,
    request,
    text: requestText(request),
    signal,
  };
  world.calls.push(call);
  const answer = (world.answer as (call: ProviderCall) => Answer)(call);
  if ('hang' in answer) {
    await new Promise((_, reject) => {
      const stop = () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' }));
      if (signal.aborted) stop();
      signal.addEventListener('abort', stop, { once: true });
    });
    return;
  }
  if ('error' in answer) {
    yield { type: 'error', ...answer.error } as StreamChunk;
    return;
  }
  await answer.after;
  if (answer.delayMs) await new Promise((resolve) => setTimeout(resolve, answer.delayMs));
  for (const piece of answer.text.match(/[\s\S]{1,40}/gu) ?? []) {
    yield { type: 'text-delta', delta: piece } as StreamChunk;
  }
  yield { type: 'usage', inputTokens: 2_000, outputTokens: 1_000 } as StreamChunk;
  yield { type: 'stop', reason: 'end_turn' } as StreamChunk;
}

type Role = 'plan' | 'respond' | 'revise' | 'review' | 'decide' | 'verify' | 'work' | 'correct';

function roleOf(call: ProviderCall): Role {
  const last = call.text;
  if (last.includes('Someone examined your answer')) return 'revise';
  if (last.includes('these points did not hold')) return 'correct';
  if (last.includes('Your role: Independent responder')) return 'respond';
  if (last.includes('Your role: Critic')) return 'review';
  if (last.includes('Your role: Adjudicator')) return 'decide';
  if (last.includes('Your role: Fact checker')) return 'verify';
  if (last.includes('Plan how the council answers')) return 'plan';
  return 'work';
}

const PLAN = JSON.stringify({
  objective: 'Choose',
  approach: 'Compare the two.',
  workstreams: [],
  completion_criteria: ['Names one'],
});
const REVIEW = JSON.stringify({
  answers: [
    { label: 'A', score: 8, objections: [] },
    { label: 'B', score: 7, objections: [] },
    { label: 'C', score: 6, objections: [] },
  ],
  verdict: 'Close.',
});

const quiet = (call: ProviderCall): Answer => {
  switch (roleOf(call)) {
    case 'plan':
      return { text: PLAN };
    case 'review':
      return { text: REVIEW };
    case 'decide':
    case 'correct':
      return { text: 'Take option one.\n\n```council\n{"strongest": "A"}\n```' };
    default:
      return { text: `My own answer, number ${world.calls.length}.` };
  }
};

// llm-guardrail-allow: requires a local disposable _test database holding the full chain.
describe.skipIf(!connectionString)('a council on a real database', () => {
  let service: DatabaseAdapter;
  let start: typeof import('../start');
  let actions: typeof import('../actions');
  let store: typeof import('../store');
  let view: typeof import('../view');
  let settings: typeof import('../settings');
  let advance: typeof import('../advance');
  let workflow: typeof import('@/lib/workflows/council-workflow');
  let scoped: typeof import('@/lib/server/claimed-user-scope-db');
  const people: string[] = [];

  beforeAll(async () => {
    for (const name of [
      'OPENAI_API_KEY',
      'ANTHROPIC_API_KEY',
      'GOOGLE_API_KEY',
      'GEMINI_API_KEY',
      'XAI_API_KEY',
      'OPENROUTER_API_KEY',
    ]) {
      process.env[name] = 'test-key';
    }
    service = createDatabaseClient({
      provider: 'postgres',
      connectionString: connectionString ?? '',
      poolSize: 12,
    });
    world.db = service;
    [start, actions, store, view, settings, advance, workflow, scoped] = await Promise.all([
      import('../start'),
      import('../actions'),
      import('../store'),
      import('../view'),
      import('../settings'),
      import('../advance'),
      import('@/lib/workflows/council-workflow'),
      import('@/lib/server/claimed-user-scope-db'),
    ]);
  }, 60_000);

  beforeEach(() => {
    world.calls = [];
    world.started = [];
    world.answer = quiet;
  });

  afterAll(async () => {
    if (!service) return;
    for (const person of people) {
      await service.execute('delete from public.cloud_agent_runs where user_id = $1', [person]);
      await service.execute('delete from public.web_conversations where user_id = $1', [person]);
    }
    await service.dispose();
  });

  const calls = () => world.calls as ProviderCall[];
  const roles = () => calls().map(roleOf);

  async function person(plan = 'max'): Promise<{ userId: string; db: DatabaseAdapter }> {
    const userId = `council_${randomUUID()}`;
    people.push(userId);
    await service.execute('insert into public.profiles (id, email) values ($1, $2)', [
      userId,
      `${userId}@example.test`,
    ]);
    const from = new Date();
    const until = new Date(from.getTime() + 28 * 86_400_000);
    const [subscription] = await service.query<{ id: string }>(
      `insert into public.subscriptions (
         user_id, status, plan_tier, current_period_start, current_period_end,
         cancel_at_period_end, overage_enabled, plan_catalog_version
       ) values ($1, 'active', $2, $3, $4, false, false, $5) returning id`,
      [userId, plan, from.toISOString(), until.toISOString(), BILLING_PLAN_CATALOG_VERSION],
    );
    const { SubscriptionService } = await import('@/lib/services/subscription-service');
    await SubscriptionService.allocateCreditsForPeriod(
      userId,
      subscription!.id,
      plan as never,
      from,
      until,
      { db: service, catalogVersion: BILLING_PLAN_CATALOG_VERSION },
    );
    return {
      userId,
      db: scoped.createClaimedUserScopedDb(service, { userId, organizationId: null }),
    };
  }

  async function begin(
    who: { userId: string; db: DatabaseAdapter },
    config?: CouncilConfig,
    over: { requestId?: string; conversationId?: string } = {},
  ) {
    const conversationId = over.conversationId ?? randomUUID();
    if (!over.conversationId) {
      await who.db.execute(
        `insert into public.web_conversations (id, user_id, title) values ($1, $2, 'Test')`,
        [conversationId, who.userId],
      );
    }
    const state = await start.startCouncil({
      db: who.db,
      userId: who.userId,
      organizationId: null,
      planTier: 'max',
      request: {
        requestId: over.requestId ?? randomUUID(),
        conversationId,
        userMessageId: randomUUID(),
        assistantMessageId: randomUUID(),
        objective: 'Which of the two options should we take?',
        surface: 'cli',
        ...(config ? { config } : {}),
      },
    });
    const key = { runId: state.runId, userId: who.userId, organizationId: null };
    return { state, key, conversationId };
  }

  /** Runs what the engine was asked to start since the last time, as the engine would. */
  async function work(from = 0): Promise<void> {
    for (const input of world.started.slice(from) as WorkflowInput[]) {
      await workflow.councilWorkflow(structuredClone(input));
    }
  }

  async function ledger(userId: string) {
    return service.query<{
      status: string;
      actual_cost_microusd: string | null;
      model: string;
      idempotency_key: string;
    }>(
      `select status, actual_cost_microusd, model, idempotency_key
         from public.managed_usage_requests where user_id = $1 order by created_at`,
      [userId],
    );
  }

  const total = (rows: ReadonlyArray<{ actual_cost_microusd: string | null }>) =>
    rows.reduce((sum, row) => sum + Number(row.actual_cost_microusd ?? 0), 0);

  async function read(who: { db: DatabaseAdapter }, key: Parameters<typeof store.loadCouncil>[1]) {
    const state = await store.loadCouncil(who.db, key);
    if (!state) throw new Error('No council');
    return state;
  }

  it('runs the Default Council from the question to the answer in the chat', async () => {
    const who = await person();
    const { key, conversationId, state } = await begin(who);
    // No responder answers until all three have been asked, so one at a time would never end.
    let everyoneAsked: () => void = () => undefined;
    const allAsked = new Promise<void>((resolve) => (everyoneAsked = resolve));
    let asked = 0;
    world.answer = (call: ProviderCall) => {
      if (roleOf(call) !== 'respond') return quiet(call);
      asked += 1;
      if (asked === 3) everyoneAsked();
      return { ...(quiet(call) as { text: string }), after: allAsked };
    };
    await work();

    const after = await read(who, key);
    expect(after.outcome).toBe('completed');
    expect(after.runState).toBe('completed');
    expect(roles()).toEqual([
      'plan',
      'respond',
      'respond',
      'respond',
      'review',
      'review',
      'decide',
    ]);

    // Different makers, and none sees what another wrote.
    const makers = state.agents.filter((agent) => agent.function === 'responder');
    const seats = (await view.viewCouncil(who.db, key, after)).agents.filter(
      (agent) => agent.function === 'responder',
    );
    expect(new Set(makers.map((agent) => agent.model)).size).toBe(3);
    expect(new Set(seats.map((agent) => agent.makerName)).size).toBe(3);
    const answers = calls().filter((call) => roleOf(call) === 'respond');
    for (const answer of answers) expect(answer.text).not.toContain('My own answer');

    const messages = await who.db.query<{ role: string; content: string; metadata: unknown }>(
      `select message.role, message.content, message.metadata from public.web_messages message
        join public.web_conversations conversation on conversation.id = message.conversation_id
       where message.conversation_id = $1 and conversation.user_id = $2 order by message.created_at`,
      [conversationId, who.userId],
    );
    expect(messages.map((message) => message.content)).toEqual([
      'Which of the two options should we take?',
      'Take option one.',
    ]);
    expect(messages[1]?.metadata).toMatchObject({
      council: { runId: key.runId, status: 'completed', agents: state.agents.length },
    });

    // Every call is one settled row, and the council says what the ledger says.
    const rows = await ledger(who.userId);
    expect(rows).toHaveLength(7);
    expect(rows.every((row) => row.status === 'completed')).toBe(true);
    const charged = after.tasks.reduce((sum, task) => sum + task.chargeMicrousd, 0);
    expect(charged).toBe(total(rows));
    expect(charged).toBeGreaterThan(0);
    expect(charged).toBeLessThanOrEqual(after.spendLimitMicrousd);
    expect(after.tasks.every((task) => task.billingState === 'settled')).toBe(true);
    expect(after.tasks.every((task) => task.heldMicrousd === 0)).toBe(true);
    const events = await service.query<{ workload: string }>(
      `select workload from public.provider_cost_events where user_id = $1`,
      [who.userId],
    );
    expect(events.length).toBe(7);
    expect(events.every((event) => event.workload === 'council')).toBe(true);
  }, 60_000);

  it('gives the same council back for the same request', async () => {
    const who = await person();
    const requestId = randomUUID();
    const first = await begin(who, undefined, { requestId });
    const second = await begin(who, undefined, { requestId, conversationId: first.conversationId });
    expect(second.key.runId).toBe(first.key.runId);
    expect(world.started).toHaveLength(1);
  }, 60_000);

  it('pays for nothing twice when it is paused and resumed', async () => {
    const who = await person();
    const { key } = await begin(who);
    world.answer = (call: ProviderCall) => {
      if (roleOf(call) === 'respond') {
        void service.execute(
          `update public.cloud_agent_runs set pause_requested_at = now() where id = $1`,
          [key.runId],
        );
        return { ...(quiet(call) as { text: string }), delayMs: 80 };
      }
      return quiet(call);
    };
    await work();
    const paused = await read(who, key);
    expect(paused.runState).toBe('paused');
    expect(paused.holdReason).toBe('person');
    expect(paused.workingSince).toBeNull();
    const before = await ledger(who.userId);
    expect(before.every((row) => row.status === 'completed')).toBe(true);
    const made = calls().length;

    world.answer = quiet;
    await actions.applyCouncilAction(who.db, key, { action: 'resume' });
    await work(1);
    const after = await read(who, key);
    expect(after.outcome).toBe('completed');
    expect(roles().slice(made)).toEqual(['review', 'review', 'decide']);
    expect(await ledger(who.userId)).toHaveLength(7);
    // The workflow that was paused can no longer drive the council.
    const launches = world.started as WorkflowInput[];
    expect(launches[1]?.launchId).not.toBe(launches[0]?.launchId);
    const late = await advance.advanceCouncil({
      db: who.db,
      key,
      launchId: launches[0]!.launchId,
      reports: [],
    });
    expect(late).toEqual({ kind: 'stop' });
  }, 60_000);

  it('finishes from a stored answer when the process died before it settled', async () => {
    const who = await person();
    const { key } = await begin(who);
    await work();
    const done = await read(who, key);
    const [task] = done.tasks.filter((entry) => entry.kind === 'decide');
    // As the row is left by a process that stored the answer and then went away.
    await service.execute(
      `update public.council_tasks set billing_state = 'answered' where id = $1`,
      [task!.id],
    );
    await service.execute(
      `update public.councils set outcome = null, stage = 'verify' where run_id = $1`,
      [key.runId],
    );
    const made = calls().length;
    const spent = total(await ledger(who.userId));
    const launch = (world.started as WorkflowInput[])[0]!;
    await advance.advanceCouncil({ db: who.db, key, launchId: launch.launchId, reports: [] });
    const after = await read(who, key);
    expect(calls()).toHaveLength(made);
    expect(after.tasks.every((entry) => entry.billingState === 'settled')).toBe(true);
    expect(total(await ledger(who.userId))).toBe(spent);
  }, 60_000);

  it('tries a lost call again under a new key and charges only the one that answered', async () => {
    const who = await person();
    const { key } = await begin(who);
    const launch = (world.started as WorkflowInput[])[0]!;
    const step = await advance.advanceCouncil({
      db: who.db,
      key,
      launchId: launch.launchId,
      reports: [],
    });
    expect(step.kind).toBe('run');
    const taskId = step.kind === 'run' ? step.taskIds[0]! : '';
    const { runCouncilTask } = await import('../run-task');
    world.answer = () => ({ hang: true });
    const lost = runCouncilTask({ db: who.db, key, launchId: launch.launchId, taskId });
    await vi.waitFor(() => expect(calls()).toHaveLength(1));
    // Its process goes away: the lease runs out and nobody is told.
    await service.execute(
      `update public.council_tasks set lease_expires_at = now() - interval '1 second',
              lease_token = gen_random_uuid() where id = $1`,
      [taskId],
    );
    world.answer = quiet;
    await work();
    await lost;
    const after = await read(who, key);
    expect(after.outcome).toBe('completed');
    const plan = after.tasks.find((task) => task.kind === 'plan');
    expect(plan?.attempt).toBe(2);
    const rows = await ledger(who.userId);
    const planned = rows.filter((row) => row.status === 'released');
    expect(planned).toHaveLength(1);
    expect(Number(planned[0]?.actual_cost_microusd ?? 0)).toBe(0);
    expect(rows.filter((row) => row.status === 'completed')).toHaveLength(7);
  }, 60_000);

  it('stops a running call when the person stops the council, and charges nothing for it', async () => {
    const who = await person();
    const { key, conversationId } = await begin(who);
    world.answer = (call: ProviderCall) => {
      if (roleOf(call) !== 'respond') return quiet(call);
      void actions.applyCouncilAction(who.db, key, { action: 'cancel' }).catch(() => undefined);
      return { hang: true };
    };
    await work();
    const after = await read(who, key);
    expect(after.outcome).toBe('cancelled');
    expect(after.runState).toBe('cancelled');
    expect(
      calls()
        .filter((call) => roleOf(call) === 'respond')
        .every((call) => call.signal.aborted),
    ).toBe(true);
    expect(roles()).not.toContain('review');
    const rows = await ledger(who.userId);
    expect(rows.filter((row) => row.status === 'completed')).toHaveLength(1);
    expect(rows.filter((row) => ['reserved', 'provider_started'].includes(row.status))).toEqual([]);
    const [message] = await who.db.query<{ content: string }>(
      `select content from public.web_messages where conversation_id = $1 and role = 'assistant'`,
      [conversationId],
    );
    expect(message?.content).toContain('You stopped the council');
  }, 60_000);

  it('retries a busy model, goes on without one that fails, and says so', async () => {
    const who = await person();
    const { key } = await begin(who);
    const failing = new Map<string, number>();
    let broken: string | null = null;
    world.answer = (call: ProviderCall) => {
      if (roleOf(call) !== 'respond') return quiet(call);
      const model = String(call.request.model);
      broken ??= model;
      const seen = (failing.get(model) ?? 0) + 1;
      failing.set(model, seen);
      if (model === broken) {
        return { error: { message: 'bad request', code: '400', retryable: false } };
      }
      return seen === 1
        ? { error: { message: 'overloaded', code: '529', retryable: true } }
        : quiet(call);
    };
    // Retries wait on the clock of the database, so the waits are cut short here.
    const timer = setInterval(() => {
      void service.execute(
        `update public.council_tasks set not_before = now() where run_id = $1 and not_before > now()`,
        [key.runId],
      );
    }, 50);
    try {
      await work();
    } finally {
      clearInterval(timer);
    }
    const after = await read(who, key);
    expect(after.outcome).toBe('partial');
    expect(after.limitations.map((entry) => entry.text)).toContain(
      '1 of 3 responders did not answer.',
    );
    const responders = after.tasks.filter((task) => task.kind === 'respond');
    expect(
      responders.filter((task) => task.status === 'completed').every((task) => task.attempt > 1),
    ).toBe(true);
    const rows = await ledger(who.userId);
    expect(rows.filter((row) => ['reserved', 'provider_started'].includes(row.status))).toEqual([]);
    expect(after.tasks.reduce((sum, task) => sum + task.chargeMicrousd, 0)).toBe(total(rows));
  }, 60_000);

  it('waits for the person when the plan’s window is full, and goes on when it is not', async () => {
    const who = await person('premium');
    const { key } = await begin(who);
    // The week is used up by something else before the council gets to work.
    const { getPlanWeeklyUsageCapMicrousd } = await import('@/lib/server/managed-usage-policy');
    const cap = Number(getPlanWeeklyUsageCapMicrousd('premium'));
    const [credit] = await service.query<{ id: string }>(
      `select id from public.token_credits where user_id = $1 limit 1`,
      [who.userId],
    );
    await service.execute(
      `insert into public.credit_transactions
         (user_id, credit_account_id, transaction_type, amount_cents, amount_microusd, description, metadata)
       values ($1, $2, 'deduction', $3, $4, 'used elsewhere', '{"is_flagship":"true"}'::jsonb)`,
      [who.userId, credit!.id, Math.ceil(cap / 10_000), cap],
    );
    await work();
    const held = await read(who, key);
    expect(held.runState).toBe('paused');
    expect(held.holdReason).toBe('usage_limit');
    expect(held.holdMessage).toBeTruthy();
    expect(calls()).toHaveLength(0);

    await service.execute(
      `delete from public.credit_transactions where user_id = $1 and description = 'used elsewhere'`,
      [who.userId],
    );
    await actions.applyCouncilAction(who.db, key, { action: 'resume' });
    await work(1);
    expect((await read(who, key)).outcome).toBe('completed');
  }, 60_000);

  it('holds to its own limit and goes on when it is raised', async () => {
    const who = await person();
    const base = settings.defaultCouncilConfig(await settings.readCouncilSettings());
    const { key, state } = await begin(who, base);
    await service.execute(
      `update public.councils set spend_limit_microusd = 20000 where run_id = $1`,
      [key.runId],
    );
    await work();
    const held = await read(who, key);
    expect(held.holdReason).toBe('spend_limit');
    const used = held.tasks.reduce((sum, task) => sum + task.chargeMicrousd, 0);
    expect(used).toBeLessThanOrEqual(20_000);
    await actions.applyCouncilAction(who.db, key, {
      action: 'set_limit',
      spend: { unit: 'plan_percent', value: 50 },
    });
    await work(1);
    const after = await read(who, key);
    expect(after.outcome).toBe('completed');
    expect(after.spendLimitMicrousd).toBeGreaterThan(state.spendLimitMicrousd / 100);
  }, 60_000);

  it('goes on from a council that ended early and pays only for what was missing', async () => {
    const who = await person();
    const { key, conversationId } = await begin(who);
    let down = true;
    world.answer = (call: ProviderCall) =>
      down && ['decide', 'review'].includes(roleOf(call))
        ? { error: { message: 'bad request', code: '400', retryable: false } }
        : quiet(call);
    await work();
    const early = await read(who, key);
    expect(early.outcome).toBe('partial');
    expect(actions.canContinue(early)).toBe(true);
    const spent = total(await ledger(who.userId));

    down = false;
    const made = calls().length;
    const nextId = await actions.applyCouncilAction(who.db, key, { action: 'continue' });
    expect(nextId).not.toBe(key.runId);
    expect(await actions.applyCouncilAction(who.db, key, { action: 'continue' })).toBe(nextId);
    await work(1);
    const after = await read(who, { ...key, runId: nextId });
    expect(after.outcome).toBe('completed');
    expect(roles().slice(made)).toEqual(['review', 'review', 'decide']);
    const surfaces = await who.db.query<{ origin_surface: string }>(
      `select origin_surface from public.cloud_agent_runs where user_id = $1 and id = any($2::uuid[])`,
      [who.userId, [key.runId, nextId]],
    );
    expect(surfaces.map((row) => row.origin_surface)).toEqual(['cli', 'cli']);
    const added = after.tasks.reduce((sum, task) => sum + task.chargeMicrousd, 0);
    expect(total(await ledger(who.userId))).toBe(spent + added);
    const [message] = await who.db.query<{ content: string }>(
      `select content from public.web_messages where conversation_id = $1 and role = 'assistant'`,
      [conversationId],
    );
    expect(message?.content).toBe('Take option one.');
  }, 60_000);

  it('has a researcher work with tools first, and gives its result to every responder', async () => {
    const who = await person();
    const { key } = await begin(who);
    let searches = 0;
    world.answer = (call: ProviderCall) => {
      switch (roleOf(call)) {
        case 'plan':
          return {
            text: JSON.stringify({
              objective: 'Choose',
              approach: 'Find the prices, then compare.',
              workstreams: [
                {
                  id: 'w1',
                  title: 'Find the prices',
                  instructions: 'Look up both prices.',
                  role: 'researcher',
                  depends_on: [],
                  web: true,
                },
              ],
              completion_criteria: ['Names one'],
            }),
          };
        case 'work': {
          expect(call.request.tools?.length).toBeGreaterThan(0);
          searches += 1;
          return { text: 'Option one costs 10. Option two costs 20.' };
        }
        default:
          return quiet(call);
      }
    };
    await work();
    const after = await read(who, key);
    expect(after.outcome).toBe('completed');
    expect(searches).toBe(1);
    expect(after.agents.some((agent) => agent.role === 'researcher')).toBe(true);
    const answers = calls().filter((call) => roleOf(call) === 'respond');
    expect(answers).toHaveLength(3);
    for (const answer of answers) expect(answer.text).toContain('Option one costs 10.');
    const rows = await ledger(who.userId);
    expect(rows.every((row) => row.status === 'completed')).toBe(true);
    expect(after.tasks.reduce((sum, task) => sum + task.chargeMicrousd, 0)).toBe(total(rows));
  }, 60_000);

  it('uses an identical plan again for the same person and never for another', async () => {
    const who = await person();
    await begin(who);
    await work();
    const again = await begin(who);
    const made = calls().length;
    await work(1);
    expect(roles().slice(made)).not.toContain('plan');
    expect(
      roles()
        .slice(made)
        .filter((role) => role === 'respond'),
    ).toHaveLength(3);
    const reused = (await read(who, again.key)).tasks.find((task) => task.kind === 'plan');
    expect(reused?.reusedFrom).not.toBeNull();
    expect(reused?.chargeMicrousd).toBe(0);

    const other = await person();
    await begin(other);
    const before = calls().length;
    await work(2);
    expect(roles().slice(before)).toContain('plan');
  }, 60_000);

  it('keeps saved councils to the person who saved them, up to the most allowed', async () => {
    const presets = await import('../presets');
    const [who, other] = [await person(), await person()];
    const config = settings.defaultCouncilConfig(await settings.readCouncilSettings());
    const mine = { userId: who.userId, organizationId: null };
    const saved = await presets.createCouncilPreset(who.db, mine, { name: 'Mine', config });
    const theirs = { userId: other.userId, organizationId: null };
    expect(await presets.listCouncilPresets(other.db, theirs)).toEqual([]);
    for (const [db, owner] of [
      [other.db, theirs],
      [other.db, mine],
    ] as const) {
      await expect(
        presets.updateCouncilPreset(db, owner, saved.id, { name: 'Taken', config }),
      ).rejects.toThrow('not found');
      await expect(presets.deleteCouncilPreset(db, owner, saved.id)).rejects.toThrow('not found');
    }
    // Saved at the same time, so a count that is not locked would let one too many in.
    const many = await Promise.allSettled(
      Array.from({ length: COUNCIL_LIMITS.maxPresets + 2 }, (_, index) =>
        presets.createCouncilPreset(who.db, mine, { name: `Council ${index}`, config }),
      ),
    );
    expect(many.filter((entry) => entry.status === 'rejected')).toHaveLength(3);
    const listed = await presets.listCouncilPresets(who.db, mine);
    expect(listed).toHaveLength(COUNCIL_LIMITS.maxPresets);
    expect(listed.some((entry) => entry.name === 'Mine')).toBe(true);
  }, 60_000);

  it('keeps nothing of a temporary chat, and shares project chats only with permission', async () => {
    const who = await person();
    const [project] = await who.db.query<{ id: string }>(
      `insert into public.user_projects (user_id, name, instructions)
       values ($1, 'Move', 'Stay under 900 a month.') returning id`,
      [who.userId],
    );
    const chat = async (temporary: boolean, title: string) => {
      const id = randomUUID();
      await who.db.execute(
        `insert into public.web_conversations (id, user_id, title, is_temporary, project_id)
         values ($1, $2, $3, $4, $5)`,
        [id, who.userId, title, temporary, temporary ? null : project!.id],
      );
      return id;
    };
    await expect(
      begin(who, undefined, { conversationId: await chat(true, 'Secret') }),
    ).rejects.toThrow('Council needs a saved chat');
    expect(world.started).toHaveLength(0);

    const earlier = await chat(false, 'Earlier chat');
    await who.db.execute(
      `insert into public.web_messages (id, conversation_id, role, content)
       values (gen_random_uuid(), $1, 'user', 'The landlord is called Verdigris.')`,
      [earlier],
    );
    const asked = async (searchPastChats: boolean) => {
      await service.execute(
        `insert into public.user_settings (user_id, settings) values ($1, $2::jsonb)
         on conflict (user_id) do update set settings = excluded.settings`,
        [who.userId, JSON.stringify({ capabilities: { memory: true, searchPastChats } })],
      );
      const { state } = await begin(who, undefined, {
        conversationId: await chat(false, `Asked ${searchPastChats}`),
      });
      return state.contextText;
    };
    expect(await asked(false)).not.toContain('Earlier chat');
    expect(await asked(false)).toContain('Stay under 900 a month.');
    expect(await asked(true)).toContain('Earlier chat');
  }, 60_000);

  it('keeps one person’s council from another', async () => {
    const who = await person();
    const { key } = await begin(who);
    await work();
    const other = await person();
    const stolen = { ...key, userId: other.userId };
    expect(await store.loadCouncil(other.db, stolen)).toBeNull();
    expect(await store.loadCouncil(other.db, key)).toBeNull();
    await expect(
      actions.applyCouncilAction(other.db, stolen, { action: 'resume' }),
    ).rejects.toThrow('Council not found');
  }, 60_000);

  it('answers a task-list resume and a message sent from an app without a council screen', async () => {
    const who = await person();
    const base = settings.defaultCouncilConfig(await settings.readCouncilSettings());
    const { key } = await begin(who, { ...base, approvePlan: true });
    await work();
    expect((await read(who, key)).holdReason).toBe('plan_approval');
    await actions.applyCouncilAction(who.db, key, { action: 'approve_plan' });
    await service.execute(
      `update public.cloud_agent_runs set pending_steer = jsonb_build_array(jsonb_build_object(
         'id', gen_random_uuid()::text, 'text', 'Assume ten users.', 'queued_at', now()))
        where id = $1`,
      [key.runId],
    );
    await work(1);
    const after = await read(who, key);
    expect(after.outcome).toBe('completed');
    const answers = calls().filter((call) => roleOf(call) === 'respond');
    expect(answers.every((call) => call.text.includes('Assume ten users.'))).toBe(true);
    expect(await actions.resumeCouncilRun(who.db, { ...key, runId: randomUUID() })).toBeNull();
  }, 60_000);
});
