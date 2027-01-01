import { randomUUID } from 'node:crypto';

import { createDatabaseClient, type DatabaseAdapter } from '@agiworkforce/data-layer';
import {
  BILLING_PLAN_CATALOG_VERSION,
  type ChatRequest,
  type StreamChunk,
} from '@agiworkforce/types';
import type { CouncilConfig } from '@agiworkforce/cloud-contracts';
import { afterAll, beforeAll, beforeEach, vi } from 'vitest';

import { allowOnlyTestDatabase } from '@/lib/services/__tests__/fixtures/local-only-network';

type KeyValueModule = typeof import('@/lib/server/key-value');
type NeonDbModule = typeof import('@/lib/server/neon-db');
type UrlFetchModule = typeof import('@/lib/url-fetch/url-fetch-tool');
type AdapterProvidersModule =
  typeof import('@/app/api/llm/v1/chat/completions/lib/adapter-providers');
export type WorkflowInput = import('@/lib/workflows/council-workflow-input').CouncilWorkflowInput;

/**
 * Whole councils against real PostgreSQL: the real start, workflow function,
 * steps, planner, prompts, admission, holds and settlement, all as the person’s
 * own database role. Only the model providers, the web and the workflow engine
 * around the function are stand-ins, and each of them can be made to fail.
 */
export const connectionString = allowOnlyTestDatabase(
  process.env['AGI_LEDGER_CONCURRENCY_TEST_DATABASE_URL'],
);

export interface ProviderCall {
  provider: string;
  request: ChatRequest;
  text: string;
  signal: AbortSignal;
}

export type Answer =
  | {
      text: string;
      delayMs?: number;
      after?: Promise<void>;
      /** What the model read, and what of it the provider wrote to its cache. */
      input?: number;
      written?: number;
    }
  /** The model asks for a tool. The real tool loop answers it and asks the model again. */
  | {
      tool: string;
      args: ReadonlyArray<Record<string, unknown>>;
      after?: Promise<void>;
      /** What the model read in this step. */
      input?: number;
    }
  | { error: { message: string; code: string; retryable: boolean } }
  | { hang: true }
  /** The model writes this much, and then falls silent or fails. */
  | { begins: string; error?: { message: string; code: string; retryable: boolean } };

export type Start = 'refused' | 'unheard';

const world = vi.hoisted(() => ({
  db: null as unknown,
  calls: [] as unknown[],
  answer: null as unknown,
  started: [] as unknown[],
  /** How the next starts of the workflow engine go wrong, in order. */
  startFailures: [] as string[],
  /** Runs before every statement of the council’s own connections, and may throw. */
  beforeStatement: null as ((sql: string) => Promise<void> | void) | null,
  /** Addresses the page fetch was asked to open. */
  opened: [] as string[],
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/server/key-value', async (importOriginal) => {
  const { createMemoryKeyValueStore } = await import('@agiworkforce/key-value');
  const store = createMemoryKeyValueStore();
  return { ...(await importOriginal<KeyValueModule>()), getKeyValueStore: () => store };
});
vi.mock('workflow', () => ({ sleep: async () => undefined }));
vi.mock('workflow/api', () => ({
  start: async (_workflow: unknown, [input]: [unknown]) => {
    const failure = world.startFailures.shift();
    if (failure === 'refused') throw new Error('The engine is down');
    world.started.push(input);
    if (failure === 'unheard') throw new Error('Operation timed out');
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

vi.mock('@/lib/url-fetch/url-fetch-tool', async (importOriginal) => ({
  ...(await importOriginal<UrlFetchModule>()),
  executeUrlFetch: async (args: { url: string }) => {
    world.opened.push(String(args.url));
    return {
      ok: true,
      url: args.url,
      title: 'A page',
      content: 'Prices are ten.',
      truncated: false,
    };
  },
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
  if ('begins' in answer) {
    yield { type: 'text-delta', delta: answer.begins } as StreamChunk;
  }
  if ('hang' in answer || ('begins' in answer && !answer.error)) {
    await new Promise((_, reject) => {
      const stop = () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' }));
      if (signal.aborted) stop();
      signal.addEventListener('abort', stop, { once: true });
    });
    return;
  }
  if ('error' in answer && answer.error) {
    yield { type: 'error', ...answer.error } as StreamChunk;
    return;
  }
  if (!('text' in answer || 'tool' in answer)) return;
  await answer.after;
  if ('tool' in answer) {
    yield { type: 'text-delta', delta: 'Let me look that up.' } as StreamChunk;
    for (const [vendorIndex, args] of answer.args.entries()) {
      const toolUseId = `toolu_${randomUUID().slice(0, 8)}`;
      yield { type: 'tool-use-start', toolUseId, name: answer.tool, vendorIndex } as StreamChunk;
      yield { type: 'tool-use-delta', toolUseId, deltaJson: JSON.stringify(args) } as StreamChunk;
      yield { type: 'tool-use-end', toolUseId } as StreamChunk;
    }
    yield { type: 'usage', inputTokens: answer.input ?? 2_000, outputTokens: 300 } as StreamChunk;
    yield { type: 'stop', reason: 'tool_use' } as StreamChunk;
    return;
  }
  if (answer.delayMs) await new Promise((resolve) => setTimeout(resolve, answer.delayMs));
  for (const piece of answer.text.match(/[\s\S]{1,40}/gu) ?? []) {
    yield { type: 'text-delta', delta: piece } as StreamChunk;
  }
  yield {
    type: 'usage',
    inputTokens: answer.input ?? 2_000,
    outputTokens: 1_000,
    ...(answer.written ? { cacheWriteTokens: answer.written } : {}),
  } as StreamChunk;
  yield { type: 'stop', reason: 'end_turn' } as StreamChunk;
}

type Role = 'plan' | 'respond' | 'revise' | 'review' | 'decide' | 'verify' | 'work' | 'correct';

export function roleOf(call: ProviderCall): Role {
  const last = call.text;
  if (last.includes('Someone examined your answer')) return 'revise';
  if (last.includes('these points did not hold')) return 'correct';
  if (last.includes('You answer the request yourself')) return 'respond';
  if (last.includes('Your role: Critic')) return 'review';
  if (last.includes('Your role: Adjudicator')) return 'decide';
  if (last.includes('Your role: Fact checker')) return 'verify';
  if (last.includes('Plan how the council answers')) return 'plan';
  return 'work';
}

export const PLAN = JSON.stringify({
  objective: 'Choose',
  approach: 'Compare the two.',
  workstreams: [],
  completion_criteria: ['Names one'],
});
export const REVIEW = JSON.stringify({
  answers: [
    { label: 'A', score: 8, objections: [] },
    { label: 'B', score: 7, objections: [] },
    { label: 'C', score: 6, objections: [] },
  ],
  verdict: 'Close.',
});

export const quiet = (call: ProviderCall): Answer => {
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

export let service: DatabaseAdapter;
export let start: typeof import('../start');
export let actions: typeof import('../actions');
export let store: typeof import('../store');
export let view: typeof import('../view');
export let settings: typeof import('../settings');
export let advance: typeof import('../advance');
export let workflow: typeof import('@/lib/workflows/council-workflow');
export let scoped: typeof import('@/lib/server/claimed-user-scope-db');
const people: string[] = [];

/** What a test sets and reads. A hoisted variable cannot be exported itself. */
export const stage = world;

/** The same database, with every statement told to the test first. */
function overheard(db: DatabaseAdapter): DatabaseAdapter {
  return new Proxy(db, {
    get(target, name, receiver) {
      const value: unknown = Reflect.get(target, name, receiver);
      if (typeof value !== 'function') return value;
      if (name === 'transaction') {
        return (run: (tx: DatabaseAdapter) => Promise<unknown>, ...rest: unknown[]) =>
          (value as (...args: unknown[]) => unknown).call(
            target,
            (tx: DatabaseAdapter) => run(overheard(tx)),
            ...rest,
          );
      }
      if (name !== 'query' && name !== 'execute') return value.bind(target);
      return async (sql: string, ...rest: unknown[]) => {
        await world.beforeStatement?.(sql);
        return (value as (...args: unknown[]) => unknown).call(target, sql, ...rest);
      };
    },
  });
}

/** Sets a test file up with its own people on the database, and takes them away after it. */
export function useLiveCouncil(): void {
  beforeAll(async () => {
    for (const name of [
      'OPENAI_API_KEY',
      'ANTHROPIC_API_KEY',
      'GOOGLE_API_KEY',
      'GEMINI_API_KEY',
      'XAI_API_KEY',
      'OPENROUTER_API_KEY',
      'DEEPSEEK_API_KEY',
      'PERPLEXITY_API_KEY',
    ]) {
      process.env[name] = 'test-key';
    }
    service = createDatabaseClient({
      provider: 'postgres',
      connectionString: connectionString ?? '',
      poolSize: 12,
    });
    world.db = overheard(service);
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

  const realFetch = globalThis.fetch;
  beforeAll(() => {
    // The one outside service our own search calls. Everything else goes where it went.
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const address = input instanceof Request ? input.url : String(input);
      if (!address.includes('api.perplexity.ai')) return realFetch(input, init);
      return Response.json({
        results: [
          { title: 'Price list', url: 'https://prices.site/list', snippet: 'Ten a month.' },
        ],
      });
    }) as typeof fetch;
  });
  afterAll(() => {
    globalThis.fetch = realFetch;
  });

  beforeEach(() => {
    world.calls = [];
    world.started = [];
    world.answer = quiet;
    world.startFailures = [];
    world.beforeStatement = null;
    world.opened = [];
  });

  afterAll(async () => {
    if (!service) return;
    for (const person of people) {
      await service.execute('delete from public.cloud_agent_runs where user_id = $1', [person]);
      await service.execute('delete from public.web_conversations where user_id = $1', [person]);
      // The plan breaker sizes each plan's day by its subscribers, whoever made them.
      await service.execute('delete from public.subscriptions where user_id = $1', [person]);
    }
    await service.dispose();
  });
}

export const calls = () => world.calls as ProviderCall[];
export const roles = () => calls().map(roleOf);

export async function person(plan = 'max'): Promise<{ userId: string; db: DatabaseAdapter }> {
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
    db: scoped.createClaimedUserScopedDb(world.db as DatabaseAdapter, {
      userId,
      organizationId: null,
    }),
  };
}

export async function begin(
  who: { userId: string; db: DatabaseAdapter },
  config?: CouncilConfig,
  over: {
    requestId?: string;
    conversationId?: string;
    planTier?: string;
    onlyIfStarted?: boolean;
  } = {},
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
    planTier: over.planTier ?? 'max',
    request: {
      requestId: over.requestId ?? randomUUID(),
      conversationId,
      userMessageId: randomUUID(),
      assistantMessageId: randomUUID(),
      objective: 'Which of the two options should we take?',
      surface: 'cli',
      ...(config ? { config } : {}),
      ...(over.onlyIfStarted ? { onlyIfStarted: true } : {}),
    },
  });
  const key = { runId: state.runId, userId: who.userId, organizationId: null };
  return { state, key, conversationId };
}

/** An action as its route sends it on, for a person on the plan with the most room. */
export const act = (
  db: DatabaseAdapter,
  key: Parameters<typeof store.loadCouncil>[1],
  action: Parameters<typeof actions.applyCouncilAction>[2],
  planTier = 'max',
) => actions.applyCouncilAction(db, key, action, planTier);

/** Runs what the engine was asked to start since the last time, as the engine would. */
export async function work(from = 0): Promise<void> {
  for (const input of world.started.slice(from) as WorkflowInput[]) {
    await workflow.councilWorkflow(structuredClone(input));
  }
}

export async function ledger(userId: string) {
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

export const total = (rows: ReadonlyArray<{ actual_cost_microusd: string | null }>) =>
  rows.reduce((sum, row) => sum + Number(row.actual_cost_microusd ?? 0), 0);

export async function read(
  who: { db: DatabaseAdapter },
  key: Parameters<typeof store.loadCouncil>[1],
) {
  const state = await store.loadCouncil(who.db, key);
  if (!state) throw new Error('No council');
  return state;
}

/** Uses up part of a person’s plan with something else, on a proprietary model. */
export async function spendElsewhere(
  userId: string,
  amountMicrousd: number,
  hoursAgo = 0,
): Promise<void> {
  const [credit] = await service.query<{ id: string }>(
    `select id from public.token_credits where user_id = $1 limit 1`,
    [userId],
  );
  await service.execute(
    `insert into public.credit_transactions
       (user_id, credit_account_id, transaction_type, amount_cents, amount_microusd, description,
        metadata, created_at)
     values ($1, $2, 'deduction', $3, $4, 'used elsewhere', '{"is_flagship":"true"}'::jsonb,
             now() - make_interval(hours => $5))`,
    [userId, credit!.id, Math.ceil(amountMicrousd / 10_000), amountMicrousd, hoursAgo],
  );
}

/** Spends the whole of a person’s week elsewhere. */
export async function fillWeek(userId: string, plan: string): Promise<void> {
  const { getPlanWeeklyUsageCapMicrousd } = await import('@/lib/server/managed-usage-policy');
  await spendElsewhere(userId, Number(getPlanWeeklyUsageCapMicrousd(plan as never)));
}

export async function emptyWeek(userId: string): Promise<void> {
  await service.execute(
    `delete from public.credit_transactions where user_id = $1 and description = 'used elsewhere'`,
    [userId],
  );
}

/** The default council with one more seat, on a model whose tools are ours and not its provider’s. */
export async function councilWith(
  who: { userId: string; db: DatabaseAdapter },
  seat: { id: string; function: 'specialist' | 'verifier'; role: string },
): Promise<CouncilConfig> {
  const { readCouncilModels } = await import('../resources');
  const { models } = await readCouncilModels({
    db: who.db,
    userId: who.userId,
    organizationId: null,
    conversationId: null,
    planTier: 'max',
  });
  const model = models.find((entry) => entry.maker === 'deepseek' && entry.tools)?.id ?? null;
  const config = structuredClone(
    settings.defaultCouncilConfig(await settings.readCouncilSettings()),
  );
  config.seats.push({ ...seat, model });
  config.limits.maxAgents += 1;
  return config;
}

export const RESEARCH_PLAN = JSON.stringify({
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
});

/** Lets a retry that waits on the database’s clock run at once. */
export function hurry(runId: string): () => void {
  const timer = setInterval(() => {
    void service.execute(
      `update public.council_tasks set not_before = now() where run_id = $1 and not_before > now()`,
      [runId],
    );
  }, 50);
  return () => clearInterval(timer);
}
