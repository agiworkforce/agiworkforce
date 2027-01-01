// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import {
  INTERACTIVE_CARD_REQUEST_KEY,
  KNOWN_INTERACTIVE_CARD_KINDS,
  canAccessModelForSubscriptionTier,
  listCanonicalModels,
} from '@agiworkforce/types';

type RlsDbModule = typeof import('@/lib/server/rls-db');
type ReuseModule = typeof import('@/lib/services/prompt-cache-reuse');
type SafetyModule = typeof import('@/lib/services/managed-content-safety-service');
type HydrationModule = typeof import('./chat-attachment-hydration');
type MemoryModule = typeof import('@/lib/services/managed-memory-context-service');
type IdentityModule = typeof import('@/lib/server/user-identity');
type UsageModule = typeof import('@/lib/services/managed-usage-request-service');
type ToolAccessModule = typeof import('@/lib/server/tool-access-policy');
type AuditModule = typeof import('@/lib/security-audit');
type E2BModule = typeof import('@/lib/e2b/runtime');
type LoggerModule = typeof import('@/lib/logger');

const reuse = vi.hoisted(() => ({ sessions: { personal: 1, shared: 1 } }));

vi.mock('@/lib/server/rls-db', async (importOriginal) => ({
  ...(await importOriginal<RlsDbModule>()),
  getUserScopedDb: vi.fn(async () => ({
    db: { query: async () => [] },
    userId: 'user-cache',
    organizationId: null,
  })),
}));
vi.mock('@/lib/services/prompt-cache-reuse', async (importOriginal) => ({
  ...(await importOriginal<ReuseModule>()),
  readPromptCacheReuse: async () => reuse.sessions,
}));
vi.mock('@/lib/services/managed-content-safety-service', async (importOriginal) => ({
  ...(await importOriginal<SafetyModule>()),
  enforceManagedContentSafetyPreference: async () => ({ enabled: false, allowed: true }),
}));
vi.mock('./chat-attachment-hydration', async (importOriginal) => ({
  ...(await importOriginal<HydrationModule>()),
  hydrateChatAttachments: async () => undefined,
}));
vi.mock('@/lib/services/managed-memory-context-service', async (importOriginal) => ({
  ...(await importOriginal<MemoryModule>()),
  loadManagedMemoryPolicy: async () => ({
    enabled: true,
    generateFromHistory: false,
    allowToolAssistedGeneration: false,
  }),
}));
vi.mock('@/lib/server/user-identity', async (importOriginal) => ({
  ...(await importOriginal<IdentityModule>()),
  buildCustomInstructionsPreamble: async () => 'The person likes short answers.',
}));
vi.mock('@/lib/services/managed-usage-request-service', async (importOriginal) => ({
  ...(await importOriginal<UsageModule>()),
  reserveManagedUsageRequest: async (input: { estimatedCostCents: number }) => ({
    db: {},
    userId: 'user-cache',
    idempotencyKey: 'connector-cache',
    requestHash: 'hash',
    leaseToken: 'lease',
    estimatedCostCents: input.estimatedCostCents,
  }),
}));
vi.mock('@/lib/server/tool-access-policy', async (importOriginal) => ({
  ...(await importOriginal<ToolAccessModule>()),
  resolveToolAccessMode: async () => 'auto',
}));
vi.mock('@/lib/security-audit', async (importOriginal) => ({
  ...(await importOriginal<AuditModule>()),
  recordAuditEvent: async () => undefined,
}));
vi.mock('@/lib/e2b/runtime', async (importOriginal) => ({
  ...(await importOriginal<E2BModule>()),
  getE2BExecutor: async () => null,
}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));

import type { WebMcpToolDef } from '@/lib/mcp-tool-executor';
import { CreditService } from '@/lib/services/credit-service';
import {
  buildApprovalCheckpointRequest,
  checkpointRequestForResume,
  restoreCheckpointedTurn,
} from './approval-checkpoint-request';
import type { AuthGateSuccess } from './auth-gate';
import { toCanonicalChatRequest } from './canonical-request';
import { processRequest, type ProcessedRequest } from './request-processor';
import {
  runToolLoop,
  type ResumeApproval,
  type ToolLoopApprovalCheckpoint,
  type ToolLoopOptions,
} from './tool-loop';
import { TOOL_DIRECTORY_TOOL_NAME } from './tool-schema-state';

const PLAN_TIER = 'max';
const MODEL = listCanonicalModels().find(
  (model) =>
    model.provider === 'anthropic' &&
    model.cachePolicy?.deferredTools === true &&
    canAccessModelForSubscriptionTier(model.id, PLAN_TIER),
)!.id;

interface WireBlock {
  type: string;
  text?: string;
  name?: string;
  content?: unknown;
  cache_control?: { ttl?: string };
}
interface WireTool {
  name: string;
  description?: string;
  defer_loading?: boolean;
  cache_control?: { ttl?: string };
}
interface WireBody {
  tools: WireTool[];
  system: WireBlock[];
  messages: Array<{ role: string; content: string | WireBlock[] }>;
}
type Reply = { text: string } | { id: string; name: string; input: object };

const sent: WireBody[] = [];
let replies: Reply[] = [];

function sse(reply: Reply): string {
  const isText = 'text' in reply;
  const events = [
    {
      type: 'message_start',
      message: {
        id: 'msg',
        type: 'message',
        role: 'assistant',
        model: MODEL,
        content: [],
        stop_reason: null,
        usage: { input_tokens: 1, output_tokens: 1 },
      },
    },
    {
      type: 'content_block_start',
      index: 0,
      content_block: isText
        ? { type: 'text', text: '' }
        : { type: 'tool_use', id: reply.id, name: reply.name, input: {} },
    },
    {
      type: 'content_block_delta',
      index: 0,
      delta: isText
        ? { type: 'text_delta', text: reply.text }
        : { type: 'input_json_delta', partial_json: JSON.stringify(reply.input) },
    },
    { type: 'content_block_stop', index: 0 },
    {
      type: 'message_delta',
      delta: { stop_reason: isText ? 'end_turn' : 'tool_use', stop_sequence: null },
      usage: { output_tokens: 5 },
    },
    { type: 'message_stop' },
  ];
  return events.map((event) => `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`).join('');
}

function connectorTool(serverId: string, toolName: string, description: string): WebMcpToolDef {
  return {
    qualifiedName: `mcp__${serverId}__${toolName}`,
    serverId,
    toolName,
    description,
    origin: 'connector',
    inputSchema: { type: 'object', properties: { query: { type: 'string' } } },
    annotations: { readOnlyHint: toolName !== 'create_file' },
  };
}

const LIST_EVENTS = 'mcp__google-calendar__list_events';
const LIST_CALENDARS = 'mcp__google-calendar__list_calendars';
const SEARCH_FILES = 'mcp__google-drive__search_files';
const CREATE_FILE = 'mcp__google-drive__create_file';
const SEARCH_MAIL = 'mcp__gmail__search_threads';
const CONNECTED = [
  connectorTool('gmail', 'search_threads', 'Search mail threads.'),
  connectorTool('google-calendar', 'list_events', 'List events on a calendar.'),
  connectorTool('google-calendar', 'list_calendars', 'List the calendars of the person.'),
  connectorTool('google-drive', 'search_files', 'Search the drive for papers.'),
  connectorTool('google-drive', 'create_file', 'Create a document in the drive.'),
];

const auth: AuthGateSuccess = {
  ok: true,
  userId: 'user-cache',
  token: 'session-token',
  boundSurface: 'web',
  subscription: {
    id: 'sub-max',
    user_id: 'user-cache',
    plan_tier: PLAN_TIER,
    status: 'active',
    current_period_start: new Date('2026-12-01T00:00:00Z'),
    current_period_end: new Date('2027-02-01T00:00:00Z'),
    stripe_subscription_id: 'stripe-sub',
    stripe_price_id: 'stripe-price',
  },
};

function request(messages: unknown[], saved: Record<string, unknown> = {}): NextRequest {
  return new NextRequest('https://agiworkforce.com/api/llm/v1/chat/completions', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'idempotency-key': crypto.randomUUID(),
      'x-agi-surface': 'web',
    },
    body: JSON.stringify({
      model: MODEL,
      messages,
      stream: true,
      web_search: true,
      web_fetch: true,
      effort: 'medium',
      use_prompt_cache: true,
      replays_reply_effort: true,
      client_timezone: 'Europe/Berlin',
      [INTERACTIVE_CARD_REQUEST_KEY]: {
        supported: [...KNOWN_INTERACTIVE_CARD_KINDS],
        canRespond: true,
      },
      ...saved,
    }),
  });
}

type ProcessOptions = Parameters<typeof processRequest>[2];

async function processTurn(req: NextRequest, options?: ProcessOptions): Promise<ProcessedRequest> {
  const result = await processRequest(req, auth, options);
  if (!result.ok) throw new Error(`turn refused: ${await result.response.text()}`);
  // The reservation is settled by the route, which these turns do not go through.
  delete result.managedUsage;
  return result;
}

async function run(
  processed: ProcessedRequest,
  answers: Reply[],
  options: Partial<ToolLoopOptions> = {},
): Promise<WireBody[]> {
  replies = [...answers];
  sent.length = 0;
  for await (const _chunk of runToolLoop(processed, {
    approvalMode: 'manual',
    toolApprovalPolicy: 'auto_approve_read_only',
    mcpTools: CONNECTED,
    userId: 'user-cache',
    connectorExecutor: async () => ({
      handled: true,
      content: '{"items":["New Year"]}',
      isError: false,
    }),
    ...options,
  }));
  return sent.splice(0);
}

const ask = (question: string) => request([{ role: 'user', content: question }]);
const HOLIDAYS = 'Which holidays are in my calendar this month?';
const PAPERS = 'Find papers about caching in my drive.';

function withoutMarkers<T>(value: T): T {
  return JSON.parse(
    JSON.stringify(value, (key, field: unknown) => (key === 'cache_control' ? undefined : field)),
  ) as T;
}

/** What renders ahead of the conversation: the loaded tools and the system text. */
function head(body: WireBody): string {
  const { tools, system } = withoutMarkers(body);
  return JSON.stringify({ tools: tools.filter((tool) => !tool.defer_loading), system });
}

function messagesRepeat(earlier: WireBody, later: WireBody): void {
  const before = withoutMarkers(earlier.messages);
  expect(withoutMarkers(later.messages).slice(0, before.length)).toEqual(before);
}

function blocks(body: WireBody): WireBlock[] {
  return body.messages.flatMap((message) =>
    typeof message.content === 'string' ? [] : message.content,
  );
}

function referencedTools(body: WireBody): string[] {
  return blocks(body).flatMap((block) =>
    Array.isArray(block.content)
      ? (block.content as Array<{ tool_name?: string }>).flatMap((part) => part.tool_name ?? [])
      : [],
  );
}

beforeEach(() => {
  vi.restoreAllMocks();
  reuse.sessions = { personal: 1, shared: 1 };
  vi.stubEnv('ANTHROPIC_API_KEY', 'test-key');
  vi.spyOn(CreditService, 'getBalance').mockResolvedValue({
    account_id: 'acct',
    credits_allocated_cents: 100_000,
    credits_remaining_cents: 90_000,
    credits_used_cents: 10_000,
  } as Awaited<ReturnType<typeof CreditService.getBalance>>);
  vi.spyOn(CreditService, 'checkAvailableMicrousd').mockResolvedValue(true);
  vi.stubGlobal('fetch', async (url: unknown, init: { body: string }) => {
    if (!String(url).includes('/v1/messages')) throw new Error(`unexpected call to ${String(url)}`);
    sent.push(JSON.parse(init.body) as WireBody);
    return new Response(sse(replies.shift() ?? { text: 'Done.' }), {
      headers: { 'content-type': 'text/event-stream' },
    });
  });
});

describe('the cached prefix of a Claude chat with connected tools', () => {
  it('is the same bytes for two new chats that need different tools', async () => {
    const [calendar] = await run(await processTurn(ask(HOLIDAYS)), []);
    const [drive] = await run(await processTurn(ask(PAPERS)), []);

    expect(head(drive!)).toBe(head(calendar!));
    expect(referencedTools(calendar!)).toEqual([LIST_CALENDARS, LIST_EVENTS]);
    expect(referencedTools(drive!)).toContain(SEARCH_FILES);
    expect(referencedTools(drive!)).not.toContain(LIST_EVENTS);
  });

  it('does not change when a tool is loaded or the first outside result arrives', async () => {
    const steps = await run(await processTurn(ask(HOLIDAYS)), [
      { id: 'call-load', name: TOOL_DIRECTORY_TOOL_NAME, input: { names: [SEARCH_MAIL] } },
      { id: 'call-mail', name: SEARCH_MAIL, input: { query: 'holiday' } },
      { text: 'New Year.' },
    ]);

    expect(steps).toHaveLength(3);
    expect(head(steps[1]!)).toBe(head(steps[0]!));
    expect(head(steps[2]!)).toBe(head(steps[0]!));
    messagesRepeat(steps[0]!, steps[1]!);
    messagesRepeat(steps[1]!, steps[2]!);
    expect(referencedTools(steps[1]!)).toContain(SEARCH_MAIL);
  });

  it('is repeated by the next turn and by the call after an approval', async () => {
    const [first] = await run(await processTurn(ask(HOLIDAYS)), []);
    const second = await processTurn(
      request([
        { role: 'user', content: HOLIDAYS },
        { role: 'assistant', content: 'New Year.', effort: 'medium' },
        { role: 'user', content: 'Create a document in my drive with this list.' },
      ]),
    );
    let checkpoint: ToolLoopApprovalCheckpoint | undefined;
    const [asked] = await run(
      second,
      [{ id: 'call-create', name: CREATE_FILE, input: { query: 'New Year' } }],
      {
        onApprovalCheckpoint: async (saved) => {
          checkpoint = saved;
        },
      },
    );
    expect(head(asked!)).toBe(head(first!));

    const saved = JSON.parse(
      JSON.stringify({
        request: buildApprovalCheckpointRequest(
          second.chatRequest,
          second.callerToolFields,
          second.turnAttachments,
          second.modelSelection,
          second.turnToolProhibition,
          checkpoint!.toolSchemaState,
          second.contextPolicySnapshot,
          second.largeFileTurn,
          checkpoint!.turnTrust,
          second.llmRequest.turnContext,
          second.assistantContinuationSeed,
        ),
        messages: checkpoint!.messages,
      }),
    ) as Parameters<typeof restoreCheckpointedTurn>[1];
    const resumed = await processTurn(
      request(saved.messages, checkpointRequestForResume(saved.request, false)),
      { resumedCheckpoint: {} },
    );
    restoreCheckpointedTurn(resumed, saved);
    const resume: ResumeApproval = {
      approvals: checkpoint!.pendingToolCalls.map((call) => ({
        toolCallId: call.id,
        decision: 'approved',
      })),
    };
    const [continued] = await run(resumed, [{ text: 'Made.' }], {
      resume,
      eventSessionId: checkpoint!.sessionId,
      eventTurnId: checkpoint!.turnId,
      initialEventSequence: checkpoint!.nextEventSequence,
      initialCompletedSteps: checkpoint!.completedSteps,
    });

    expect(head(continued!)).toBe(head(asked!));
    messagesRepeat(asked!, continued!);
  });

  it('puts the shared marker on tools that say nothing about the account', async () => {
    const [body] = await run(await processTurn(ask(HOLIDAYS)), []);
    const marked = body!.tools.findIndex((tool) => tool.cache_control !== undefined);

    expect(marked).toBeGreaterThan(0);
    const shared = JSON.stringify(body!.tools.slice(0, marked + 1));
    for (const { qualifiedName } of CONNECTED) expect(shared).not.toContain(qualifiedName);
    expect(body!.tools[marked + 1]!.name).toBe(TOOL_DIRECTORY_TOOL_NAME);
    expect(body!.tools.filter((tool) => tool.defer_loading && tool.cache_control)).toEqual([]);
    const markers = [...body!.tools, ...body!.system, ...blocks(body!)].filter(
      (block) => block.cache_control !== undefined,
    );
    expect(markers.length).toBeLessThanOrEqual(4);
  });

  it("writes the account's part for an hour only when the account itself came back", async () => {
    reuse.sessions = { personal: 1, shared: 4 };
    const [busy] = await run(await processTurn(ask(HOLIDAYS)), []);
    expect(busy!.tools.find((tool) => tool.cache_control)?.cache_control?.ttl).toBe('1h');
    const personal = busy!.system.filter((block) => block.cache_control !== undefined);
    expect(personal.map((block) => block.cache_control?.ttl)).toEqual([undefined]);

    reuse.sessions = { personal: 3, shared: 1 };
    const [returning] = await run(await processTurn(ask(HOLIDAYS)), []);
    expect(
      returning!.system.find((block) => block.cache_control !== undefined)?.cache_control?.ttl,
    ).toBe('1h');
  });

  it('keeps connector schemas out of a question that needs none', async () => {
    const [body] = await run(await processTurn(ask('Why do cats purr?')), []);

    expect(referencedTools(body!)).toEqual([]);
    expect(blocks(body!).some((block) => block.type === 'tool_use')).toBe(false);
    expect(body!.tools.filter((tool) => tool.defer_loading)).toHaveLength(CONNECTED.length);
  });

  it('never names a tool the request no longer declares', async () => {
    const processed = await processTurn(ask(HOLIDAYS));
    const question = processed.llmRequest.messages.findLast((message) => message.role === 'user')!;
    question.__preloadedTools = [LIST_EVENTS, 'mcp__google-calendar__gone'];
    const [body] = await run(processed, []);

    const declared = new Set(body!.tools.map((tool) => tool.name));
    expect(referencedTools(body!)).toEqual([LIST_EVENTS]);
    for (const name of referencedTools(body!)) expect(declared.has(name)).toBe(true);
  });
});

describe('a provider that does not load tools on demand', () => {
  it('is sent the loaded schemas as ordinary tools and no references', async () => {
    const processed = await processTurn(ask(HOLIDAYS));
    const definition = (name: string) => ({
      type: 'function',
      function: { name, description: name, parameters: {} },
    });
    const question = processed.llmRequest.messages.findLast((message) => message.role === 'user')!;
    question.__preloadedTools = [LIST_EVENTS];
    const other = toCanonicalChatRequest({
      ...processed,
      provider: 'openrouter',
      llmRequest: {
        ...processed.llmRequest,
        deferredTools: [
          { definition: definition(LIST_EVENTS), loaded: true },
          { definition: definition(SEARCH_MAIL), loaded: false },
        ],
      },
    });

    const names = other.tools!.map((tool) => tool.name);
    expect(names).toContain(LIST_EVENTS);
    expect(names).not.toContain(SEARCH_MAIL);
    expect(other.tools!.some((tool) => tool.deferLoading)).toBe(false);
    expect(JSON.stringify(other.messages)).not.toContain('tool_use');
    expect(JSON.stringify(other.messages)).not.toContain('toolReferences');
  });
});
