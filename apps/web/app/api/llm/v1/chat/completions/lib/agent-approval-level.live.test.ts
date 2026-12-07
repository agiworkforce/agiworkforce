// @vitest-environment node
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDatabaseClient, type DatabaseAdapter } from '@agiworkforce/data-layer';

import { webSearchToolDef } from '@/lib/web-search/web-search-tool';
import { createMapSearchToolDefinition } from '@/lib/services/map-search-tool-service';
import { loadAgentTurnConfig } from '@/lib/agents/agent-turn-config';
import { agentConfigOf, readAgentRow } from '@/lib/services/custom-agent-service';

const provider = vi.hoisted(() => ({ stream: vi.fn() }));
vi.mock('./tool-loop-anthropic', () => ({
  buildToolLoopStream: provider.stream,
  buildServingRouteId: (...args: unknown[]) => args.join(':'),
}));
vi.mock('@/lib/e2b/runtime', () => ({
  getE2BExecutor: vi.fn().mockResolvedValue(null),
  pauseE2BSession: vi.fn().mockResolvedValue(undefined),
}));

import { runToolLoop, type ToolLoopApprovalCheckpoint } from './tool-loop';
import { resolveToolCallGate } from './tool-call-gate';
import { loadToolApprovalPolicy, turnToolApprovalPolicy } from './tool-approval-policy';
import type { ProcessedRequest } from './request-processor';
import type { ToolApprovalPolicy } from '@shared/types/toolApprovalPolicy';
import { TEST_KILL_SWITCH_SUBJECT } from './__fixtures__/kill-switch-subject';

/**
 * An agent's approval level through the real path a chat turn takes: the
 * conversation's agent, `loadAgentTurnConfig` over the stored row, the account
 * level from `user_settings`, and the tool loop. The fixture database holds the
 * full chain and every case rolls back.
 */
const connectionString = process.env['AGI_LEDGER_CONCURRENCY_TEST_DATABASE_URL'];
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
if (connectionString) {
  const address = new URL(connectionString);
  if (!LOCAL_HOSTS.has(address.hostname) || !/^\/[a-z0-9_]+_test$/.test(address.pathname)) {
    throw new Error(
      'The ledger fixture runs only against a local database whose name ends in _test.',
    );
  }
}

const OWNER = 'agent_level_owner';
const MEMBER = 'agent_level_member';

class RolledBack extends Error {}

let db: DatabaseAdapter;

beforeAll(() => {
  if (connectionString) {
    db = createDatabaseClient({ provider: 'postgres', connectionString, poolSize: 1 });
  }
});
afterAll(async () => {
  await db?.dispose();
});

async function rolledBack(check: (tx: DatabaseAdapter) => Promise<void>): Promise<void> {
  await expect(
    db.transaction(async (tx) => {
      await tx.execute(
        `insert into public.profiles (id) values ($1), ($2) on conflict do nothing`,
        [OWNER, MEMBER],
      );
      await check(tx);
      throw new RolledBack();
    }),
  ).rejects.toBeInstanceOf(RolledBack);
}

async function setAccountLevel(
  tx: DatabaseAdapter,
  userId: string,
  defaultPolicy: ToolApprovalPolicy,
): Promise<void> {
  await tx.execute(
    `insert into public.user_settings (user_id, settings) values ($1, $2::jsonb)
     on conflict (user_id) do update set settings = excluded.settings`,
    [userId, JSON.stringify({ 'tool-approvals': { defaultPolicy } })],
  );
}

async function agentThread(tx: DatabaseAdapter, userId: string, agentId: string): Promise<string> {
  const [conversation] = await tx.query<{ id: string }>(
    `insert into public.web_conversations (user_id, title, agent_id) values ($1, 'Thread', $2)
     returning id`,
    [userId, agentId],
  );
  await tx.execute(
    `insert into public.user_agent_threads (agent_id, user_id, conversation_id) values ($1, $2, $3)`,
    [agentId, userId, conversation!.id],
  );
  return conversation!.id;
}

// The turn's agent, read the way request processing reads it: from the conversation.
async function turnFor(tx: DatabaseAdapter, userId: string, conversationId: string) {
  const [owned] = await tx.query<{ agent_id: string | null }>(
    `select agent_id from public.web_conversations where id = $1 and user_id = $2`,
    [conversationId, userId],
  );
  const load = await loadAgentTurnConfig(tx, userId, owned!.agent_id!, { countTurns: false });
  if (!load.ok) throw new Error(load.message);
  return load.turn;
}

function asksFor(qualifiedName: string, toolApprovalPolicy: ToolApprovalPolicy): boolean {
  return (
    resolveToolCallGate(
      { qualifiedName, savedLevel: undefined, batchIntroducesUntrustedContent: false },
      {
        approvalMode: 'manual',
        toolApprovalPolicy,
        unattended: false,
        deviceHostPresent: false,
        cloudHostPresent: false,
        untrustedContentInContext: false,
        sensitiveSourceAvailable: false,
      },
    ).verdict !== 'allow'
  );
}

function stream(events: unknown[]): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  return new ReadableStream({
    start(controller) {
      controller.enqueue(
        encoder.encode(events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join('')),
      );
      controller.close();
    },
  });
}

function toolCallStream(name: string, args: Record<string, unknown>) {
  return stream([
    {
      choices: [
        {
          delta: {
            tool_calls: [
              {
                index: 0,
                id: 'fixture-policy-call',
                type: 'function',
                function: { name, arguments: JSON.stringify(args) },
              },
            ],
          },
          index: 0,
        },
      ],
      model: 'fixture-model',
    },
    { choices: [{ delta: {}, finish_reason: 'tool_calls', index: 0 }], model: 'fixture-model' },
  ]);
}

function makeProcessed(): ProcessedRequest {
  return {
    killSwitchSubject: TEST_KILL_SWITCH_SUBJECT,
    chatSurface: 'web' as const,
    requestId: 'fixture-policy-request',
    chatRequest: {
      model: 'fixture-model',
      messages: [{ role: 'user', content: 'Show coffee shops on a map.' }],
      stream: true,
    },
    conversationId: undefined,
    requestedModel: 'fixture-model',
    provider: 'openai',
    estimatedCostCents: 0,
    estimatedPromptTokens: 0,
    maxTokens: 512,
    usedFallback: false,
    fallbackReason: undefined,
    originalModel: 'fixture-model',
    resolvedTaskType: 'general',
    classifierConfidence: 1,
    resolvedSlot: null,
    quotaFeature: 'chat',
    quotaWarningHeader: null,
    isFlagshipRequest: false,
    indicResult: undefined as never,
    llmRequest: {
      model: 'fixture-model',
      messages: [{ role: 'user', content: 'Show coffee shops on a map.' }],
      max_tokens: 512,
      stream: true,
      tools: [createMapSearchToolDefinition(), webSearchToolDef()],
    },
  } as ProcessedRequest;
}

async function collect(generator: AsyncGenerator<Uint8Array>): Promise<string> {
  const decoder = new TextDecoder();
  let output = '';
  for await (const chunk of generator) output += decoder.decode(chunk);
  return output;
}

// llm-guardrail-allow: requires a local disposable _test database holding the full chain; every case rolls back.
describe.skipIf(!connectionString)('an agent thread runs at the agent-capped level', () => {
  beforeEach(() => provider.stream.mockReset());

  it('asks at Ask every time for a tool the account would run, in an attended turn', async () => {
    await rolledBack(async (tx) => {
      await setAccountLevel(tx, OWNER, 'autonomous');
      const [agent] = await tx.query<{ id: string }>(
        `insert into public.user_agents (user_id, name, approval_policy)
         values ($1, 'Inbox helper', 'ask_every_time') returning id`,
        [OWNER],
      );
      const conversationId = await agentThread(tx, OWNER, agent!.id);

      const turn = await turnFor(tx, OWNER, conversationId);
      const account = await loadToolApprovalPolicy(tx, OWNER);
      const effective = turnToolApprovalPolicy(account, turn, 'attended');

      expect(turn.approvalPolicy).toBe('ask_every_time');
      expect(account).toBe('autonomous');
      expect(asksFor('search_maps', account)).toBe(false);
      expect(effective).toBe('ask_every_time');

      const processed = makeProcessed();
      processed.agentTurn = turn;
      const checkpoint = vi
        .fn<(value: ToolLoopApprovalCheckpoint) => Promise<void>>()
        .mockResolvedValue(undefined);
      provider.stream.mockResolvedValueOnce(
        toolCallStream('search_maps', { query: 'coffee near Austin', title: 'Coffee' }),
      );
      const output = await collect(
        runToolLoop(processed, {
          approvalMode: 'manual',
          mcpTools: [],
          toolApprovalPolicy: effective,
          onApprovalCheckpoint: checkpoint,
        }),
      );

      expect(output).toContain('x_tool_approval_request');
      expect(output).toContain('"name":"Inbox helper"');
      expect(checkpoint).toHaveBeenCalledOnce();
      expect(checkpoint.mock.calls[0]![0].pendingToolCalls[0]?.qualifiedName).toBe('search_maps');
    });
  });

  it('asks a member at Ask every time before every tool of a shared agent at Act within limits', async () => {
    await rolledBack(async (tx) => {
      await setAccountLevel(tx, MEMBER, 'ask_every_time');
      const [agent] = await tx.query<{ id: string }>(
        `insert into public.user_agents (user_id, name, approval_policy)
         values ($1, 'Shared helper', 'autonomous') returning id`,
        [OWNER],
      );
      const row = await readAgentRow(tx, agent!.id);
      await tx.execute(
        `insert into public.user_agent_versions (agent_id, version, config, published_by)
         values ($1, 1, $2::jsonb, $3)`,
        [agent!.id, JSON.stringify(agentConfigOf(row!)), OWNER],
      );
      await tx.execute(`update public.user_agents set published_version = 1 where id = $1`, [
        agent!.id,
      ]);
      const conversationId = await agentThread(tx, MEMBER, agent!.id);

      const turn = await turnFor(tx, MEMBER, conversationId);
      const effective = turnToolApprovalPolicy(
        await loadToolApprovalPolicy(tx, MEMBER),
        turn,
        'attended',
      );

      expect(turn.approvalPolicy).toBe('autonomous');
      expect(effective).toBe('ask_every_time');
      for (const tool of ['web_search', 'search_maps', 'write_file']) {
        expect(asksFor(tool, effective)).toBe(true);
      }
    });
  });
});
