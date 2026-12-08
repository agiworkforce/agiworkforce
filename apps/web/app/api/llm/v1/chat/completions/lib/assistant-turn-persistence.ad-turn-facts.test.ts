import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { FlagSubject } from '@/lib/feature-flags/evaluate-flags';
import type { FlagDefinition } from '@/lib/feature-flags/flag-definition';

type NextServerModule = typeof import('next/server');

const mocks = vi.hoisted(() => ({
  calls: [] as Array<{ sql: string; params: unknown[] }>,
  messageInsertRows: 1,
  failFactsInsert: false,
  definitions: vi.fn(async (): Promise<unknown[]> => []),
  afterTasks: [] as Array<() => unknown>,
  afterThrows: false,
  logError: vi.fn(),
  /** When set, the facts table as plain storage keyed by message id; the recorder's SQL drives it. */
  factsTable: null as Map<string, Record<string, unknown>> | null,
}));

vi.mock('@/lib/server/neon-db', () => {
  const pool = {
    query: vi.fn(async (sql: string, params: unknown[] = []) => {
      mocks.calls.push({ sql, params });
      if (/ad_turn_facts/.test(sql) && mocks.failFactsInsert) throw new Error('insert refused');
      if (/select active_leaf_message_id/.test(sql)) return [{ active_leaf_message_id: null }];
      const table = mocks.factsTable;
      if (table && /^delete from public\.ad_turn_facts/.test(sql)) {
        const prior = table.get(params[0] as string);
        table.delete(params[0] as string);
        return prior && /returning/.test(sql) ? [prior] : [];
      }
      if (/insert into public\.ad_turn_facts/.test(sql)) {
        if (table) {
          if (table.has(params[0] as string)) return [];
          const columns =
            /\(([^)]+)\)\s+values/
              .exec(sql)?.[1]
              ?.split(',')
              .map((name) => name.trim()) ?? [];
          table.set(
            params[0] as string,
            Object.fromEntries(columns.map((name, index) => [name, params[index]])),
          );
        }
        return [{ message_id: params[0] }];
      }
      return [];
    }),
    execute: vi.fn(async (sql: string, params: unknown[] = []) => {
      mocks.calls.push({ sql, params });
      return /insert into web_messages/.test(sql) ? mocks.messageInsertRows : 0;
    }),
    transaction: (run: (tx: unknown) => Promise<unknown>) => run(pool),
  };
  return { getNeonDb: () => pool };
});
type FlagStoreModule = typeof import('@/lib/feature-flags/flag-store');
vi.mock('@/lib/feature-flags/flag-store', async (importOriginal) => ({
  ...(await importOriginal<FlagStoreModule>()),
  getActiveFlagDefinitions: mocks.definitions,
  getSubjectOverrides: vi.fn(async () => []),
}));
type ServerModule = typeof import('next/server');
vi.mock('next/server', async (importOriginal) => ({
  ...(await importOriginal<NextServerModule>()),
  after: vi.fn((task: () => unknown) => {
    if (mocks.afterThrows) throw new Error('`after` was called outside a request scope');
    mocks.afterTasks.push(task);
  }),
}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<ServerModule>()),
  logger: { info: vi.fn(), warn: vi.fn(), error: mocks.logError, debug: vi.fn() },
}));

import { CONTINUE_GENERATION_INSTRUCTION } from '@agiworkforce/unified-chat/continue-generation';

import { adTurnFactsEligible, type AdTurnFactsRow } from '@/lib/ads/eligibility';
import { ADS_FLAG_KEYS, adsFlagDefinition } from '@/lib/ads/flags';

import { listCanonicalModels } from '@agiworkforce/types';

import {
  persistAssistantTurn,
  type AdTurnFactsPath,
  type StreamAdTurnFacts,
} from './assistant-turn-persistence';
import type { AssistantTurnSnapshot } from './assistant-turn-persistence';
import { recordFailedTurn } from './failed-turn-record';
import {
  appendWebSearchTool,
  applyClarifyCardCapability,
  resolveWebFetchTools,
} from './request-processor';
import type { ProcessedRequest } from './request-processor';

const USER_ID = 'user_ads_turn';
/** A catalog model that calls tools and does not search unasked, as the chat route serves. */
const TOOL_MODEL = listCanonicalModels().find(
  (model) => model.capabilities?.tools === true && model.capabilities.search !== true,
)!.id;
/** A provider stream read to its normal stop that showed no tool. */
const READ_STREAM: StreamAdTurnFacts = {
  path: 'stream',
  toolActivity: false,
  closedNormally: true,
};
/** A search-augmented model: it searches on every answer and takes no tools. */
const SEARCHING_MODEL = listCanonicalModels().find(
  (model) => model.capabilities?.search === true && model.capabilities.tools !== true,
)!.id;
const FUNCTION_TOOL = { type: 'function', function: { name: 'get_weather', parameters: {} } };
// The provider-run shapes the request processor attaches; each run of the first
// three arrives as a server-tool-use chunk, Google's search as results only.
const ANTHROPIC_SEARCH = { type: 'web_search_20260209', name: 'web_search' };
const ANTHROPIC_FETCH = { type: 'web_fetch_20260209', name: 'web_fetch' };
const OPENAI_SEARCH = { type: 'web_search' };
const GOOGLE_SEARCH = { google_search: {} };
const CONVERSATION_ID = '22222222-2222-4222-8222-222222222222';
const MESSAGE_ID = '33333333-3333-4333-8333-333333333333';
const WORKSPACE_ID = '44444444-4444-4444-8444-444444444444';

const SUBJECT: FlagSubject = {
  userId: USER_ID,
  workspaceId: null,
  role: null,
  plan: 'free',
  region: null,
  country: null,
  surface: 'web',
  clientVersion: null,
};

const SERVING_ON: FlagDefinition = {
  ...adsFlagDefinition(ADS_FLAG_KEYS.serving),
  defaultVariant: 'on',
  version: 1,
  archivedAt: null,
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
};
/** The house provider's own switch, which the recorder also requires before it writes. */
const PROVIDER_HOUSE_ON: FlagDefinition = {
  ...SERVING_ON,
  ...adsFlagDefinition(ADS_FLAG_KEYS.providerHouse),
  defaultVariant: 'on',
};

/** A plain web turn as the processor's return literal shapes it. */
function processed(overrides: Partial<ProcessedRequest> = {}): ProcessedRequest {
  return {
    requestId: 'request-ads-1',
    chatSurface: 'web',
    killSwitchSubject: SUBJECT,
    organizationId: null,
    conversationId: CONVERSATION_ID,
    conversationIsTemporary: false,
    assistantMessageId: MESSAGE_ID,
    subscriptionTier: 'free',
    resolvedTaskType: 'general',
    workModeResolution: {
      requested: undefined,
      resolved: undefined,
      autoPromoted: false,
      withheld: null,
    },
    researchMode: false,
    googleUserData: false,
    healthSpaceProjectId: null,
    turnAttachments: [],
    memoryInContext: false,
    zeroDataRetentionOnly: false,
    requestedModel: TOOL_MODEL,
    usedFallback: false,
    fallbackReason: undefined,
    chatRequest: { model: TOOL_MODEL, messages: [{ role: 'user', content: 'Hi' }] },
    llmRequest: { model: TOOL_MODEL, messages: [], max_tokens: 256 },
    ...overrides,
  } as ProcessedRequest;
}

function offering(...tools: unknown[]): ProcessedRequest {
  return processed({ llmRequest: { ...processed().llmRequest, tools } as never });
}

const SNAPSHOT: AssistantTurnSnapshot = {
  content: 'Hello.',
  model: TOOL_MODEL,
  provider: 'fixture-provider',
  inputTokens: 5,
  outputTokens: 2,
  truncated: false,
  finishReason: 'stop',
};

function factsCalls() {
  return mocks.calls.filter((call) => /insert into public\.ad_turn_facts/.test(call.sql));
}

function factsRows(): Array<Record<string, unknown>> {
  return factsCalls().map((call) => {
    const columns =
      /\(([^)]+)\)\s+values/
        .exec(call.sql)?.[1]
        ?.split(',')
        .map((name) => name.trim()) ?? [];
    expect(columns).toHaveLength(call.params.length);
    return Object.fromEntries(columns.map((name, index) => [name, call.params[index]]));
  });
}

async function flushAfter(): Promise<void> {
  const tasks = mocks.afterTasks.splice(0);
  await Promise.all(tasks.map((task) => task()));
}

async function save(
  origin: ProcessedRequest,
  path: AdTurnFactsPath | 'none' = READ_STREAM,
  snapshot: AssistantTurnSnapshot = SNAPSHOT,
): Promise<void> {
  await persistAssistantTurn({
    processed: origin,
    userId: USER_ID,
    snapshot,
    ...(path === 'none' ? {} : { recordAdTurnFacts: path }),
  });
  await flushAfter();
}

const PLAIN_FACTS = {
  message_id: MESSAGE_ID,
  user_id: USER_ID,
  conversation_id: CONVERSATION_ID,
  surface: 'web',
  plan_tier: 'free',
  task_type: 'general',
  // The fixture names no provider on the request; the signals test holds the served provider.
  served_provider: null,
  workspace_turn: false,
  temporary_chat: false,
  work_mode: false,
  agent_turn: false,
  cloud_host: false,
  research_mode: false,
  cloud_run: false,
  tool_used: false,
  sources_cited: false,
  google_user_data: false,
  untrusted_context: false,
  attachments_present: false,
  large_file_turn: false,
  project_sources_present: false,
  health_space: false,
  memory_in_context: false,
  memory_cited: false,
  past_chats_cited: false,
  // Set only by Slack and scheduled runs, never on the chat route: unestablished.
  sensitive_context: null,
  zero_data_retention_only: false,
  no_training_only: false,
  created_at: null,
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.calls.length = 0;
  mocks.afterTasks.length = 0;
  mocks.afterThrows = false;
  mocks.failFactsInsert = false;
  mocks.messageInsertRows = 1;
  mocks.factsTable = null;
  mocks.definitions.mockImplementation(async () => []);
});

describe('ads turn facts with the switch absent', () => {
  it.each([
    { name: 'stream', path: READ_STREAM },
    { name: 'json', path: 'json' as const },
  ])('the $name path saves the answer and writes no facts row', async ({ path }) => {
    await save(processed(), path);

    expect(mocks.calls.some((call) => /insert into web_messages/.test(call.sql))).toBe(true);
    expect(factsCalls()).toHaveLength(0);
  });
});

describe('ads turn facts with the switch on', () => {
  beforeEach(() => {
    mocks.definitions.mockImplementation(async () => [SERVING_ON, PROVIDER_HOUSE_ON]);
  });

  it('records one row for a plain web turn, every fact established', async () => {
    await save(processed());

    expect(factsRows()).toEqual([PLAIN_FACTS]);
    expect(factsCalls()[0]?.sql).toContain('on conflict (message_id) do nothing');
  });

  it('records a settled tool-loop turn: no tool marked means none ran, a marked one means one did', async () => {
    const offered = { llmRequest: { ...processed().llmRequest, tools: [FUNCTION_TOOL] } };
    await save(processed(offered), 'managed');
    expect(factsRows()).toEqual([PLAIN_FACTS]);

    mocks.calls.length = 0;
    await save(processed({ ...offered, toolExecutionObserved: true }), 'managed');
    expect(factsRows()).toEqual([{ ...PLAIN_FACTS, tool_used: true }]);
  });

  it('records a turn whose wire carried a search as having used a tool and cited sources', async () => {
    await save(processed(), READ_STREAM, {
      ...SNAPSHOT,
      sources: [{ url: 'https://example.com/a', title: 'A' } as never],
      citations: [{ url: 'https://example.com/a', title: 'A' } as never],
    });

    expect(factsRows()).toEqual([{ ...PLAIN_FACTS, tool_used: true, sources_cited: true }]);
  });

  it('records a turn that ended on a tool call as having used a tool', async () => {
    await save(offering(FUNCTION_TOOL), READ_STREAM, { ...SNAPSHOT, finishReason: 'tool_calls' });

    expect(factsRows()).toEqual([{ ...PLAIN_FACTS, tool_used: true }]);
  });

  it('records a single request offered tools whose stream was read to its stop with none run as using none', async () => {
    await save(offering(FUNCTION_TOOL, ANTHROPIC_SEARCH, ANTHROPIC_FETCH, OPENAI_SEARCH));

    expect(factsRows()).toEqual([PLAIN_FACTS]);
  });

  it('records a provider-run tool the stream showed, with nothing of it in the snapshot, as a tool used', async () => {
    await save(offering(ANTHROPIC_FETCH), { ...READ_STREAM, toolActivity: true });

    expect(factsRows()).toEqual([{ ...PLAIN_FACTS, tool_used: true }]);
  });

  it.each([
    {
      stream: 'was cut short',
      path: { ...READ_STREAM, closedNormally: false },
      sourcesCited: null,
    },
    {
      stream: 'carried a block it could not read',
      path: { ...READ_STREAM, toolActivity: undefined },
      sourcesCited: false,
    },
  ])('leaves tool use unestablished when the stream $stream', async ({ path, sourcesCited }) => {
    await save(offering(FUNCTION_TOOL), path);

    expect(factsRows()).toEqual([{ ...PLAIN_FACTS, tool_used: null, sources_cited: sourcesCited }]);
  });

  it('leaves tool use unestablished on every path when a tool that can run unannounced was offered', async () => {
    const paths: AdTurnFactsPath[] = [
      READ_STREAM,
      'managed',
      'json',
      { path: 'durable', toolUsed: false, sourcesCited: false },
    ];
    for (const path of paths) {
      mocks.calls.length = 0;
      await save(offering(FUNCTION_TOOL, GOOGLE_SEARCH), path);
      expect(factsRows()[0]).toMatchObject({ tool_used: null });
    }
  });

  it.each([
    { provider: 'anthropic', toolUsed: false },
    { provider: 'openai', toolUsed: false },
    { provider: 'google', toolUsed: null },
  ])(
    'reads the $provider search and fetch tools the processor attaches as announced or not',
    async ({ provider, toolUsed }) => {
      const model = listCanonicalModels().find(
        (entry) => entry.provider === provider && entry.capabilities?.tools === true,
      )!.id;
      const tools = resolveWebFetchTools({
        providerLower: provider,
        model,
        tools: appendWebSearchTool(provider, [FUNCTION_TOOL], { search: true }),
        toolsCapable: true,
        stream: true,
      });
      const clarify = {
        tools: [],
        stream: true,
        x_interactive_cards: { supported: ['clarify.v1'] },
      } as unknown as Parameters<typeof applyClarifyCardCapability>[0];
      applyClarifyCardCapability(clarify, {
        surface: 'web',
        toolsCapable: true,
        userMessage: 'Which editor should I pick?',
        hasAttachment: false,
        stableTools: true,
      });
      expect(tools!.length).toBeGreaterThan(1);
      expect(clarify.tools).toHaveLength(1);

      await save(offering(...tools!, ...(clarify.tools ?? [])));

      expect(factsRows()[0]).toMatchObject({ tool_used: toolUsed });
    },
  );

  it('leaves tool use unestablished on the JSON path when a tool was offered', async () => {
    await save(offering(FUNCTION_TOOL), 'json');

    expect(factsRows()).toEqual([{ ...PLAIN_FACTS, tool_used: null, sources_cited: null }]);
  });

  it.each([
    { model: 'a search-augmented model', id: SEARCHING_MODEL },
    { model: 'a model the catalog does not know', id: 'uncatalogued-model' },
  ])('leaves tool use and sources unestablished for $model offered no tool', async ({ id }) => {
    await save(
      processed({
        chatRequest: { model: id, messages: [{ role: 'user', content: 'Hi' }] },
        llmRequest: { model: id, messages: [], max_tokens: 256 },
      }),
      READ_STREAM,
      { ...SNAPSHOT, model: id },
    );

    expect(factsRows()).toEqual([{ ...PLAIN_FACTS, tool_used: null, sources_cited: null }]);
  });

  it('leaves cited sources unestablished on the JSON path, whose snapshot carries none', async () => {
    await save(processed(), 'json');

    expect(factsRows()).toEqual([{ ...PLAIN_FACTS, sources_cited: null }]);
  });

  it('records a turn with an uploaded file, or a pasted image, as carrying an attachment', async () => {
    await save(processed({ turnAttachments: [{} as never] }));
    expect(factsRows()).toEqual([{ ...PLAIN_FACTS, attachments_present: true }]);
    mocks.calls.length = 0;
    await save(
      processed({
        chatRequest: {
          model: TOOL_MODEL,
          messages: [
            {
              role: 'user',
              content: [
                { type: 'text', text: 'What is this?' },
                { type: 'image_url', image_url: { url: 'data:image/png;base64,AAAA' } },
              ],
            },
          ],
        } as never,
      }),
    );

    expect(factsRows()).toEqual([{ ...PLAIN_FACTS, attachments_present: true }]);
  });

  it('records a turn with memory in its prompt, cited or not', async () => {
    await save(
      processed({
        memoryInContext: true,
        memoryCitations: [{} as never],
        pastChatSources: [{} as never],
      }),
    );

    expect(factsRows()).toEqual([
      { ...PLAIN_FACTS, memory_in_context: true, memory_cited: true, past_chats_cited: true },
    ]);
  });

  it('leaves memory unestablished for a turn the processor did not mark', async () => {
    await save(processed({ memoryInContext: undefined }));

    expect(factsRows()).toEqual([{ ...PLAIN_FACTS, memory_in_context: null }]);
  });

  it('records a workspace turn as a flag only, under the workspace scope', async () => {
    await save(processed({ organizationId: WORKSPACE_ID }));

    const rows = factsRows();
    expect(rows).toEqual([{ ...PLAIN_FACTS, workspace_turn: true }]);
    expect(factsCalls()[0]?.params).not.toContain(WORKSPACE_ID);
    const factsIndex = mocks.calls.findIndex((call) =>
      /insert into public\.ad_turn_facts/.test(call.sql),
    );
    expect(mocks.calls[factsIndex - 1]?.sql).toMatch(/request\.jwt\.claim\.sub/);
    expect(mocks.calls[factsIndex - 1]?.params).toEqual([USER_ID, WORKSPACE_ID]);
  });

  it('records the turn kinds the pilot excludes as true, never as false', async () => {
    await save(
      processed({
        workModeResolution: {
          requested: 'auto',
          resolved: 'agiwork',
          autoPromoted: true,
          withheld: null,
        } as never,
        agentTurn: {} as never,
        cloudHost: {} as never,
        researchMode: true,
        googleUserData: true,
        untrustedContextPresent: true,
        largeFileTurn: {} as never,
        projectSources: [{} as never],
        healthSpaceProjectId: '55555555-5555-4555-8555-555555555555',
        zeroDataRetentionOnly: true,
        noTrainingOnly: true,
      }),
    );

    expect(factsRows()).toEqual([
      {
        ...PLAIN_FACTS,
        work_mode: true,
        agent_turn: true,
        cloud_host: true,
        research_mode: true,
        google_user_data: true,
        untrusted_context: true,
        large_file_turn: true,
        project_sources_present: true,
        health_space: true,
        zero_data_retention_only: true,
        no_training_only: true,
      },
    ]);
  });

  it('writes nothing for a Chrome-surface turn, not even a switch read', async () => {
    await save(
      processed({ chatSurface: 'chrome', killSwitchSubject: { ...SUBJECT, surface: 'chrome' } }),
    );

    expect(factsCalls()).toHaveLength(0);
    expect(mocks.definitions).not.toHaveBeenCalled();
  });

  it('writes nothing for a temporary chat, a turn with no message id, or a save that wrote no row', async () => {
    await save(processed({ conversationIsTemporary: true }));
    await save(processed({ assistantMessageId: undefined }));
    mocks.messageInsertRows = 0;
    await save(processed());

    expect(factsCalls()).toHaveLength(0);
  });

  it('writes nothing for a turn whose workspace or switch subject was never resolved', async () => {
    await save(processed({ organizationId: undefined }));
    await save(processed({ killSwitchSubject: undefined as never }));

    expect(factsCalls()).toHaveLength(0);
  });

  it('writes nothing when a caller other than the two answer paths saves the turn', async () => {
    await save(processed(), 'none');
    await recordFailedTurn(processed(), USER_ID, new AbortController().signal);
    await flushAfter();

    expect(mocks.calls.filter((call) => /insert into web_messages/.test(call.sql))).toHaveLength(2);
    expect(factsCalls()).toHaveLength(0);
  });
});

describe('a Continue on the stream and JSON paths (M4)', () => {
  const CONTINUED = {
    requestId: 'agi.chat.web.continue.operation-2',
    chatRequest: {
      model: TOOL_MODEL,
      messages: [
        { role: 'user', content: 'Hi' },
        { role: 'assistant', content: 'Hello' },
        { role: 'user', content: CONTINUE_GENERATION_INSTRUCTION },
      ],
    },
  } as Partial<ProcessedRequest>;

  function storedRow(): AdTurnFactsRow {
    return mocks.factsTable!.get(MESSAGE_ID) as unknown as AdTurnFactsRow;
  }

  beforeEach(() => {
    mocks.definitions.mockImplementation(async () => [SERVING_ON, PROVIDER_HOUSE_ON]);
    mocks.factsTable = new Map();
  });

  it.each([
    { name: 'stream', path: READ_STREAM },
    { name: 'json', path: 'json' as const },
  ])(
    'a clean first leg followed by a clean Continue on the $name path is ineligible',
    async ({ path }) => {
      await save(processed(), READ_STREAM);
      expect(adTurnFactsEligible(storedRow())).toBe(true);

      await save(processed(CONTINUED), path);

      expect(adTurnFactsEligible(storedRow())).toBe(false);
    },
  );

  it.each([
    { name: 'stream', path: READ_STREAM },
    { name: 'json', path: 'json' as const },
  ])(
    'a Continue on the $name path after the ads data was deleted writes an ineligible row',
    async ({ path }) => {
      await save(processed(), READ_STREAM);
      mocks.factsTable!.clear();

      await save(processed(CONTINUED), path);

      expect(storedRow()).toMatchObject({ tool_used: null, sources_cited: null });
      expect(adTurnFactsEligible(storedRow())).toBe(false);
    },
  );

  it('writes nothing for a Continue with the switch absent', async () => {
    mocks.definitions.mockImplementation(async () => []);

    await save(processed(CONTINUED), READ_STREAM);
    await save(processed(CONTINUED), 'json');

    expect(mocks.calls.some((call) => /ad_turn_facts/.test(call.sql))).toBe(false);
  });
});

describe('ads turn facts never touch the turn', () => {
  beforeEach(() => {
    mocks.definitions.mockImplementation(async () => [SERVING_ON, PROVIDER_HOUSE_ON]);
  });

  it('defers the recorder with after(): nothing is read or written before the turn returns', async () => {
    await persistAssistantTurn({
      processed: processed(),
      userId: USER_ID,
      snapshot: SNAPSHOT,
      recordAdTurnFacts: READ_STREAM,
    });

    expect(mocks.afterTasks).toHaveLength(1);
    expect(mocks.definitions).not.toHaveBeenCalled();
    expect(factsCalls()).toHaveLength(0);

    await flushAfter();
    expect(factsCalls()).toHaveLength(1);
  });

  it('a recorder whose write throws leaves no row, logs a closed code and resolves the save', async () => {
    mocks.failFactsInsert = true;

    await expect(save(processed())).resolves.toBeUndefined();

    expect(mocks.logError).toHaveBeenCalledWith(
      { event: 'ads_turn_facts_failed', errorKind: 'Error' },
      expect.any(String),
    );
    expect(mocks.logError).not.toHaveBeenCalledWith(
      expect.objectContaining({ event: 'assistant_turn_persist_failed' }),
      expect.anything(),
    );
  });

  it('outside a request scope it runs detached, and a recorder that never resolves does not hold the save', async () => {
    mocks.afterThrows = true;
    let started = false;
    mocks.definitions.mockImplementation(() => {
      started = true;
      return new Promise<never>(() => undefined);
    });

    await expect(
      persistAssistantTurn({
        processed: processed(),
        userId: USER_ID,
        snapshot: SNAPSHOT,
        recordAdTurnFacts: READ_STREAM,
      }),
    ).resolves.toBeUndefined();

    expect(started).toBe(true);
    expect(factsCalls()).toHaveLength(0);
  });

  it('a fact that throws while it is read is logged with a closed code and never reaches the save', async () => {
    const hostile = processed();
    Object.defineProperty(hostile, 'turnAttachments', {
      get() {
        throw new TypeError('unreadable');
      },
    });

    await expect(save(hostile)).resolves.toBeUndefined();

    expect(mocks.logError).toHaveBeenCalledWith(
      { event: 'ads_turn_facts_not_scheduled', errorKind: 'TypeError' },
      expect.any(String),
    );
    expect(factsCalls()).toHaveLength(0);
  });
});

describe('only the chat answer paths ask for a facts row', () => {
  it('no other caller of persistAssistantTurn passes recordAdTurnFacts', () => {
    const webRoot = process.cwd();
    const sources = (dir: string): string[] =>
      readdirSync(dir).flatMap((name) => {
        if (name === 'node_modules' || name.startsWith('.')) return [];
        const path = join(dir, name);
        if (statSync(path).isDirectory()) return sources(path);
        return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
      });
    const files = ['app', 'lib', 'features'].flatMap((dir) => sources(join(webRoot, dir)));
    const callers = files
      .filter((file) => /persistAssistantTurn\(/.test(readFileSync(file, 'utf8')))
      .map((file) => relative(webRoot, file))
      .sort();
    const asking = files
      .filter((file) => /recordAdTurnFacts:/.test(readFileSync(file, 'utf8')))
      .map((file) => relative(webRoot, file))
      .sort();

    // Those that must not: failed turns and free-quota offerings.
    expect(callers).toEqual(
      [
        'app/api/llm/v1/chat/completions/lib/assistant-turn-persistence.ts',
        'app/api/llm/v1/chat/completions/lib/failed-turn-record.ts',
        'app/api/llm/v1/chat/completions/lib/managed-agent-stream.ts',
        'app/api/llm/v1/chat/completions/lib/response-builder.ts',
        'app/api/llm/v1/chat/completions/lib/stream-transform.ts',
        'lib/server/free-quota-turn.ts',
        'lib/workflows/steps/settle-workflow-invocation.ts',
      ].sort(),
    );
    // The managed stream and the durable settle step ask for a settled first
    // leg and for every save of a continued one; their own tests hold that rule.
    expect(asking).toEqual([
      'app/api/llm/v1/chat/completions/lib/managed-agent-stream.ts',
      'app/api/llm/v1/chat/completions/lib/response-builder.ts',
      'app/api/llm/v1/chat/completions/lib/stream-transform.ts',
      'lib/workflows/steps/settle-workflow-invocation.ts',
    ]);
  });
});
