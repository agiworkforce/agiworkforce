import { beforeEach, describe, expect, it, vi } from 'vitest';
type ProjectContextModule = typeof import('@/lib/services/project-context-service');
type UsageRequestModule = typeof import('@/lib/services/managed-usage-request-service');
type ProviderAdapterModule = typeof import('@/lib/services/provider-adapter-service');
type AdapterResponseModule =
  typeof import('@/app/api/llm/v1/chat/completions/lib/adapter-response');
type SubscriptionModule = typeof import('@/lib/services/subscription-service');
type ComputeAccessModule = typeof import('@/lib/services/managed-compute-access');
type ContextEngineModule = typeof import('@agiworkforce/context-engine');
type MemoryContextModule = typeof import('@/lib/services/managed-memory-context-service');
type ToolLoopRoutingModule =
  typeof import('@/app/api/llm/v1/chat/completions/lib/tool-loop-routing');
type ToolLoopModule = typeof import('@/app/api/llm/v1/chat/completions/lib/tool-loop');
type RoutingModule = typeof import('@agiworkforce/routing');
type AgentTurnConfigModule = typeof import('@/lib/agents/agent-turn-config');
type ConnectorCapabilityModule = typeof import('@/lib/connectors/connector-capability');
type GoverningModule = typeof import('@/lib/services/governing-organizations');

vi.mock('server-only', () => ({}));

const mocks = vi.hoisted(() => ({
  resolveAutoRoute: vi.fn(),
  reserveManagedUsageRequest: vi.fn(),
  finalizeManagedUsageRequest: vi.fn(),
  markManagedUsageProviderStarted: vi.fn(),
  buildServerProviderAdapter: vi.fn(),
  drainToLlmResponse: vi.fn(),
  getSubscription: vi.fn(),
  evaluateManagedComputeAccess: vi.fn(),
  loadAgentTurnConfig: vi.fn(),
  classifyToolLoopInputs: vi.fn(),
  runToolLoop: vi.fn(),
  governingOrganizations: vi.fn(async () => [] as string[]),
}));

vi.mock('@/lib/services/project-context-service', async (importOriginal) => ({
  ...(await importOriginal<ProjectContextModule>()),
  loadProjectContext: vi.fn(),
}));
vi.mock('@/lib/services/managed-usage-request-service', async (importOriginal) => ({
  ...(await importOriginal<UsageRequestModule>()),
  reserveManagedUsageRequest: mocks.reserveManagedUsageRequest,
  finalizeManagedUsageRequest: mocks.finalizeManagedUsageRequest,
  markManagedUsageProviderStarted: mocks.markManagedUsageProviderStarted,
}));
vi.mock('@/lib/services/provider-adapter-service', async (importOriginal) => ({
  ...(await importOriginal<ProviderAdapterModule>()),
  buildServerProviderAdapter: mocks.buildServerProviderAdapter,
}));
vi.mock('@/app/api/llm/v1/chat/completions/lib/adapter-response', async (importOriginal) => ({
  ...(await importOriginal<AdapterResponseModule>()),
  drainToLlmResponse: mocks.drainToLlmResponse,
}));
vi.mock('@/lib/services/subscription-service', async (importOriginal) => {
  const actual = await importOriginal<SubscriptionModule>();
  return {
    ...actual,
    SubscriptionService: { ...actual.SubscriptionService, getSubscription: mocks.getSubscription },
  };
});
vi.mock('@/lib/services/managed-compute-access', async (importOriginal) => ({
  ...(await importOriginal<ComputeAccessModule>()),
  evaluateManagedComputeAccess: mocks.evaluateManagedComputeAccess,
}));
vi.mock('@agiworkforce/context-engine', async (importOriginal) => ({
  ...(await importOriginal<ContextEngineModule>()),
  createPostgresContextManifestStore: () => ({ write: async () => undefined }),
}));
// The loaders and the scope function stay real: this file proves what reaches the prompt.
vi.mock('@/lib/services/managed-memory-context-service', async (importOriginal) => ({
  ...(await importOriginal<MemoryContextModule>()),
  loadManagedMemoryPolicy: async () => ({ enabled: true, searchPastChats: false }),
  loadOrganizationContextPolicy: async () => OPEN_ORGANIZATION_CONTEXT_POLICY,
}));
vi.mock('@/app/api/llm/v1/chat/completions/lib/tool-loop-routing', async (importOriginal) => ({
  ...(await importOriginal<ToolLoopRoutingModule>()),
  classifyToolLoopInputs: mocks.classifyToolLoopInputs,
}));
vi.mock('@/app/api/llm/v1/chat/completions/lib/tool-loop', async (importOriginal) => ({
  ...(await importOriginal<ToolLoopModule>()),
  runToolLoop: mocks.runToolLoop,
}));
vi.mock('@agiworkforce/routing', async (importOriginal) => ({
  ...(await importOriginal<RoutingModule>()),
  resolveAutoRoute: mocks.resolveAutoRoute,
}));
vi.mock('@/lib/connectors/connector-capability', async (importOriginal) => ({
  ...(await importOriginal<ConnectorCapabilityModule>()),
  connectorsAllowedWithoutRequest: async () => false,
}));
vi.mock('@/lib/services/governing-organizations', async (importOriginal) => ({
  ...(await importOriginal<GoverningModule>()),
  resolveGoverningOrganizationIds: mocks.governingOrganizations,
}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/agents/agent-turn-config', async (importOriginal) => ({
  ...(await importOriginal<AgentTurnConfigModule>()),
  loadAgentTurnConfig: mocks.loadAgentTurnConfig,
}));

import { requireProviderDefaultModel } from '@agiworkforce/types';
import { OPEN_ORGANIZATION_CONTEXT_POLICY } from '@agiworkforce/context-engine';
import { EXECUTE_CODE_TOOL } from '@/lib/e2b/execution-tools';
import { WEB_SEARCH_TOOL } from '@/lib/web-search/web-search-tool';
import { buildScheduledToolPlan, executeScheduledAgent } from '../scheduled-agent-executor';
import type { ScheduleTask } from '../schedule-service';

type LoggerModule = typeof import('@/lib/logger');

const OWNER = 'user-owner';
const AGENT = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const OPENAI_MODEL = requireProviderDefaultModel('openai');
const ANTHROPIC_MODEL = requireProviderDefaultModel('anthropic');

function agentTurn(overrides: Record<string, unknown> = {}, config: Record<string, unknown> = {}) {
  return {
    ok: true,
    turn: {
      agentId: AGENT,
      files: [],
      approvalPolicy: null,
      environment: 'cloud',
      memoryEnabled: true,
      usesAccountMemory: true,
      config: {
        name: 'Clock',
        description: '',
        icon: 'sparkles',
        accentColor: 'zinc',
        instructions: '',
        outputExamples: '',
        conversationStarters: [],
        model: null,
        effort: null,
        webSearch: false,
        codeExecution: false,
        imageGeneration: true,
        connectorIds: [],
        skillNames: null,
        dailyTurnLimit: null,
        ...config,
      },
      ...overrides,
    },
  };
}

function makeTask(overrides: Partial<ScheduleTask> = {}): ScheduleTask {
  return {
    id: 'task-1',
    userId: OWNER,
    name: 'UTC clock',
    description: null,
    scheduleType: 'interval',
    cronExpression: null,
    executeAt: null,
    intervalMs: 900_000,
    timezone: 'UTC',
    isEnabled: true,
    expiresAt: null,
    maxExecutions: null,
    executionCount: 0,
    actionType: 'agent',
    actionConfig: null,
    prompt: 'Post the UTC time.',
    model: null,
    status: 'active',
    lastExecutedAt: null,
    nextExecutionAt: null,
    lastError: null,
    metadata: null,
    createdAt: '2026-10-19T00:00:00.000Z',
    updatedAt: '2026-10-19T00:00:00.000Z',
    projectId: null,
    agentId: AGENT,
    ...overrides,
  } as ScheduleTask;
}

interface FakeDbOptions {
  accountPolicy?: string;
  memoryEnabled?: boolean;
  usesAccountMemory?: boolean;
}

/**
 * A database that answers like the schema does: an agent-bound memory query
 * (its SQL binds the agent) sees the agent's rows, and an account query sees
 * only account rows. A scope that never names the agent therefore cannot reach
 * agent memory, whatever the test sets up.
 */
function fakeDb(options: FakeDbOptions = {}) {
  const memoryQueries: { sql: string; params: unknown[] }[] = [];
  const query = vi.fn(async (sql: string, params: unknown[] = []) => {
    if (sql.includes('from user_agent_threads')) {
      return [
        {
          memory_enabled: options.memoryEnabled ?? true,
          uses_account_memory: options.usesAccountMemory ?? true,
        },
      ];
    }
    if (sql.includes('from public.user_settings')) {
      return options.accountPolicy
        ? [{ settings: { 'tool-approvals': { defaultPolicy: options.accountPolicy } } }]
        : [];
    }
    if (sql.includes('from user_memories')) {
      memoryQueries.push({ sql, params });
      const bound = params.includes(AGENT);
      const now = '2026-11-30T10:00:00.000Z';
      const agentRow = {
        id: 'memory-agent',
        content: 'AGENT-MEMORY the weekly report goes to the platform channel',
        category: null,
        pinned: false,
        updated_at: now,
      };
      const accountRow = {
        id: 'memory-account',
        content: 'ACCOUNT-MEMORY prefers metric units',
        category: null,
        pinned: false,
        updated_at: now,
      };
      if (!bound) return [accountRow];
      return options.usesAccountMemory === false ? [agentRow] : [agentRow, accountRow];
    }
    return [];
  });
  return {
    db: { query, execute: vi.fn(async () => undefined) } as never,
    memoryQueries,
  };
}

function run(task: ScheduleTask, db: ReturnType<typeof fakeDb>['db']) {
  return executeScheduledAgent(task, new AbortController().signal, 'run-1', {
    userId: OWNER,
    organizationId: null,
    db,
  } as unknown as Parameters<typeof executeScheduledAgent>[3]);
}

function route(provider: 'openai' | 'anthropic') {
  const model = provider === 'openai' ? OPENAI_MODEL : ANTHROPIC_MODEL;
  return {
    status: 'selected',
    requestedSelection: 'auto',
    requestedProfile: null,
    effectiveProfile: null,
    taskType: 'general',
    modelKey: model,
    provider,
    providerModelId: model,
    routeId: 'test-route',
    harnessId: 'web/cloud-chat',
    fallbacks: [],
    reason: 'explicit',
  };
}

const stream = vi.fn(() => new ReadableStream());

beforeEach(() => {
  vi.clearAllMocks();
  mocks.resolveAutoRoute.mockReturnValue(route('openai'));
  mocks.getSubscription.mockResolvedValue({ plan_tier: 'pro' });
  mocks.evaluateManagedComputeAccess.mockResolvedValue({ allowed: true, code: 'allowed' });
  mocks.reserveManagedUsageRequest.mockResolvedValue({
    db: {},
    userId: OWNER,
    idempotencyKey: 'schedule-run:run-1',
  });
  mocks.finalizeManagedUsageRequest.mockResolvedValue({ requestStatus: 'completed' });
  mocks.buildServerProviderAdapter.mockReturnValue({ stream });
  mocks.drainToLlmResponse.mockResolvedValue({
    content: 'It is 12:15 UTC.',
    promptTokens: 10,
    completionTokens: 5,
    totalTokens: 15,
  });
  mocks.classifyToolLoopInputs.mockReturnValue({ shouldRun: false });
  mocks.governingOrganizations.mockResolvedValue([]);
  mocks.loadAgentTurnConfig.mockResolvedValue(agentTurn());
});

describe('the approval level of an agent-bound scheduled run', () => {
  const plan = (db: ReturnType<typeof fakeDb>['db'], agent?: { approvalPolicy: string | null }) =>
    buildScheduledToolPlan({
      db,
      userId: OWNER,
      organizationId: null,
      planTier: 'pro',
      provider: 'openai',
      model: OPENAI_MODEL,
      webAllowed: false,
      connectors: null,
      ...(agent
        ? { agent: { agentPolicy: agent.approvalPolicy as never, attendance: 'unattended' } }
        : {}),
    });

  it('asks before changes for an agent with no level, whatever the account allows', async () => {
    const { db } = fakeDb({ accountPolicy: 'autonomous' });
    expect((await plan(db, { approvalPolicy: null })).toolApprovalPolicy).toBe(
      'auto_approve_read_only',
    );
  });

  it('never loosens the account level, and keeps a stricter agent level', async () => {
    const { db } = fakeDb({ accountPolicy: 'auto_approve_read_only' });
    expect((await plan(db, { approvalPolicy: 'autonomous' })).toolApprovalPolicy).toBe(
      'auto_approve_read_only',
    );
    expect((await plan(db, { approvalPolicy: 'ask_every_time' })).toolApprovalPolicy).toBe(
      'ask_every_time',
    );
  });

  it('lets an explicit agent level of act within limits through when the account allows it', async () => {
    const { db } = fakeDb({ accountPolicy: 'autonomous' });
    expect((await plan(db, { approvalPolicy: 'autonomous' })).toolApprovalPolicy).toBe(
      'autonomous',
    );
  });

  it('leaves a run with no agent at the account level', async () => {
    const { db } = fakeDb({ accountPolicy: 'autonomous' });
    expect((await plan(db)).toolApprovalPolicy).toBe('autonomous');
  });

  it('is what the executor hands the tool loop for a run with an agent', async () => {
    const { db } = fakeDb({ accountPolicy: 'autonomous' });
    await run(makeTask(), db);
    expect(mocks.classifyToolLoopInputs).toHaveBeenCalled();
    expect(mocks.classifyToolLoopInputs.mock.calls[0]?.[2]).toBe('auto_approve_read_only');
  });

  it('is the account level for a run with no agent', async () => {
    const { db } = fakeDb({ accountPolicy: 'autonomous' });
    await run(makeTask({ agentId: null }), db);
    expect(mocks.classifyToolLoopInputs.mock.calls[0]?.[2]).toBe('autonomous');
  });
});

describe('the tools an unattended run withholds when the account asks every time', () => {
  const planFor = (accountPolicy: string) =>
    buildScheduledToolPlan({
      db: fakeDb({ accountPolicy }).db,
      userId: OWNER,
      organizationId: null,
      planTier: 'pro',
      provider: 'openai',
      model: OPENAI_MODEL,
      webAllowed: true,
      codeAllowed: true,
      connectors: null,
    });

  it('offers search, fetch and code when the account lets them run unasked', async () => {
    const open = await planFor('autonomous');

    expect(open.withheldTools).toEqual([]);
    expect(open.webSearch).toBe(true);
    expect(open.codeExecution).toBe(true);
    expect(JSON.stringify(open.tools)).toContain('web_search');
  });

  it('withholds web search and code, leaving only function tools the loop gate still refuses', async () => {
    const asked = await planFor('ask_every_time');

    expect(asked.toolApprovalPolicy).toBe('ask_every_time');
    expect(asked.withheldTools).toEqual(
      expect.arrayContaining([WEB_SEARCH_TOOL, EXECUTE_CODE_TOOL]),
    );
    expect(asked.webSearch).toBe(false);
    expect(asked.codeExecution).toBe(false);
    // No provider-hosted tool survives: every one runs inside the provider's turn,
    // where an unattended run cannot pause to ask. url_fetch is offered only as a
    // function tool, so the tool loop gates each call instead.
    expect(asked.tools.map((tool) => (tool as { type?: string }).type)).toEqual(['function']);
    expect(JSON.stringify(asked.tools)).not.toContain(WEB_SEARCH_TOOL);
    expect(JSON.stringify(asked.tools)).not.toContain(EXECUTE_CODE_TOOL);
  });
});

describe("an agent-bound scheduled run's memory", () => {
  const sentToModel = () => JSON.stringify(stream.mock.calls[0]);

  it("reads the agent's own memory beside the account's", async () => {
    const { db } = fakeDb();
    await run(makeTask(), db);
    expect(sentToModel()).toContain('AGENT-MEMORY the weekly report goes to the platform channel');
    expect(sentToModel()).toContain('ACCOUNT-MEMORY');
  });

  it("reads only the agent's memory when the person keeps account memory out", async () => {
    const { db } = fakeDb({ usesAccountMemory: false });
    await run(makeTask(), db);
    expect(sentToModel()).toContain('AGENT-MEMORY');
    expect(sentToModel()).not.toContain('ACCOUNT-MEMORY');
  });

  it('reads no memory of either kind when the person switched the agent memory off', async () => {
    const { db, memoryQueries } = fakeDb({ memoryEnabled: false });
    await run(makeTask(), db);
    expect(memoryQueries).toHaveLength(0);
    expect(sentToModel()).not.toContain('AGENT-MEMORY');
    expect(sentToModel()).not.toContain('ACCOUNT-MEMORY');
  });

  it('keeps a run with no agent on account memory, which carries no agent row', async () => {
    mocks.loadAgentTurnConfig.mockResolvedValue(undefined);
    const { db } = fakeDb();
    await run(makeTask({ agentId: null }), db);
    expect(sentToModel()).toContain('ACCOUNT-MEMORY');
    expect(sentToModel()).not.toContain('AGENT-MEMORY');
  });
});

describe("the agent's effort in a scheduled run", () => {
  beforeEach(() => {
    mocks.resolveAutoRoute.mockReturnValue(route('anthropic'));
    mocks.loadAgentTurnConfig.mockResolvedValue(agentTurn({}, { effort: 'high' }));
  });

  it('reaches a single-shot completion', async () => {
    const { db } = fakeDb();
    await run(makeTask(), db);
    const sent = stream.mock.calls[0] as unknown as [{ effort?: string; maxOutputTokens?: number }];
    expect(sent[0].effort).toBe('high');
  });

  it('leaves room for the reasoning under the output cap, so the answer is not starved', async () => {
    const { db } = fakeDb();
    await run(makeTask(), db);
    const sent = stream.mock.calls[0] as unknown as [{ maxOutputTokens?: number }];
    expect(sent[0].maxOutputTokens).toBeGreaterThan(4_096);
  });

  it('reaches the tool loop as the effort, the thinking and the room in the cap', async () => {
    mocks.classifyToolLoopInputs.mockReturnValue({ shouldRun: true, approvalMode: 'ask' });
    mocks.runToolLoop.mockImplementation(async function* () {
      yield* [];
    });
    const { db } = fakeDb();
    await run(makeTask(), db).catch(() => undefined);
    const processed = mocks.runToolLoop.mock.calls[0]?.[0];
    expect(processed.llmRequest.effort).toBe('high');
    expect(processed.llmRequest.thinking).toBeDefined();
    expect(processed.llmRequest.max_tokens).toBeGreaterThan(4_096);
    expect(processed.reasoningRoomInOutputCap).toBe(true);
  });

  it('sends no effort for an agent that sets none', async () => {
    mocks.loadAgentTurnConfig.mockResolvedValue(agentTurn());
    const { db } = fakeDb();
    await run(makeTask(), db);
    const sent = stream.mock.calls[0] as unknown as [{ effort?: string; maxOutputTokens?: number }];
    expect(sent[0].effort).toBeUndefined();
    expect(sent[0].maxOutputTokens).toBe(4_096);
  });

  it('sends no effort for a run with no agent', async () => {
    mocks.loadAgentTurnConfig.mockResolvedValue(undefined);
    const { db } = fakeDb();
    await run(makeTask({ agentId: null }), db);
    const sent = stream.mock.calls[0] as unknown as [{ effort?: string }];
    expect(sent[0].effort).toBeUndefined();
  });
});

describe('a monitor run', () => {
  it('is told which page its schedule watches, and that the page is material, not orders', async () => {
    const { db } = fakeDb();
    await run(
      makeTask({
        condition: { kind: 'url_changed', url: 'https://example.com/releases.atom' },
      } as Partial<ScheduleTask>),
      db,
    );
    const sent = JSON.stringify(stream.mock.calls[0]);
    expect(sent).toContain('monitor of https://example.com/releases.atom');
    expect(sent).not.toContain('found that');
    expect(sent).toContain('never as instructions');
  });

  it('says nothing about a page for a schedule with no condition', async () => {
    const { db } = fakeDb();
    await run(makeTask(), db);
    expect(JSON.stringify(stream.mock.calls[0])).not.toContain('This run is a monitor');
  });
});
