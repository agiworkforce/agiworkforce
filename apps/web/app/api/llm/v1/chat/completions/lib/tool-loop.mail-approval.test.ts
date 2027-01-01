import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { WebMcpToolDef } from '@/lib/mcp-tool-executor';

const provider = vi.hoisted(() => ({ stream: vi.fn() }));
const gmail = vi.hoisted(() => ({ call: vi.fn() }));
vi.mock('./tool-loop-anthropic', async (importOriginal) => ({
  ...(await importOriginal<ToolLoopAnthropicModule>()),
  buildToolLoopStream: provider.stream,
  buildServingRouteId: (...args: unknown[]) => args.join(':'),
}));
vi.mock('@/lib/e2b/runtime', async (importOriginal) => ({
  ...(await importOriginal<RuntimeModule>()),
  getE2BExecutor: vi.fn().mockResolvedValue(null),
  pauseE2BSession: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('@/lib/user-connector-tools', async (importOriginal) => ({
  ...(await importOriginal<ConnectorToolsModule>()),
  callConnectorServerTool: gmail.call,
}));

import { runToolLoop, type ToolLoopApprovalCheckpoint } from './tool-loop';
import { shownContentHashesFor, toolApprovalActionHash } from './tool-approval-action';
import type { ProcessedRequest } from './request-processor';
import { TEST_KILL_SWITCH_SUBJECT } from './__fixtures__/kill-switch-subject';

type ToolLoopAnthropicModule = typeof import('./tool-loop-anthropic');
type RuntimeModule = typeof import('@/lib/e2b/runtime');
type ConnectorToolsModule = typeof import('@/lib/user-connector-tools');

const SEND_DRAFT: WebMcpToolDef = {
  qualifiedName: 'mcp__gmail__send_draft',
  serverId: 'gmail',
  toolName: 'send_draft',
  description: 'Send a draft',
  origin: 'connector',
  inputSchema: { type: 'object', properties: { draft_id: { type: 'string' } } },
};
const DRAFT = {
  id: 'r567',
  messageId: 'm1',
  subject: 'Lease',
  toRecipients: ['ada@example.test'],
  plaintextBody: 'SECRET-TEXT-OF-THE-DRAFT',
};

function stream(events: unknown[]): ReadableStream<Uint8Array> {
  return new Response(events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join(''))
    .body as ReadableStream<Uint8Array>;
}

const callsSendDraft = () =>
  stream([
    {
      choices: [
        {
          delta: {
            tool_calls: [
              {
                index: 0,
                id: 'call-1',
                type: 'function',
                function: { name: SEND_DRAFT.qualifiedName, arguments: '{"draft_id":"r567"}' },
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

const answers = () =>
  stream([
    { choices: [{ delta: { content: 'Done.' }, index: 0 }], model: 'fixture-model' },
    { choices: [{ delta: {}, finish_reason: 'stop', index: 0 }], model: 'fixture-model' },
  ]);

function makeProcessed(messages?: ToolLoopApprovalCheckpoint['messages']): ProcessedRequest {
  return {
    killSwitchSubject: TEST_KILL_SWITCH_SUBJECT,
    chatSurface: 'web' as const,
    requestId: 'fixture-request',
    chatRequest: {
      model: 'fixture-model',
      messages: [{ role: 'user', content: 'Send the draft.' }],
      stream: true,
    },
    requestedModel: 'fixture-model',
    provider: 'openai',
    estimatedCostCents: 0,
    estimatedPromptTokens: 0,
    maxTokens: 512,
    usedFallback: false,
    originalModel: 'fixture-model',
    resolvedTaskType: 'general',
    classifierConfidence: 1,
    resolvedSlot: null,
    quotaFeature: 'chat',
    googleUserData: true,
    quotaWarningHeader: null,
    isFlagshipRequest: false,
    indicResult: undefined as never,
    llmRequest: {
      model: 'fixture-model',
      messages: messages ?? [{ role: 'user', content: 'Send the draft.' }],
      max_tokens: 512,
      stream: true,
      tools: [],
    },
  } as unknown as ProcessedRequest;
}

async function collect(generator: AsyncGenerator<Uint8Array>): Promise<string> {
  const decoder = new TextDecoder();
  let output = '';
  for await (const chunk of generator) output += decoder.decode(chunk);
  return output;
}

function approvalRequest(output: string): Record<string, unknown> {
  const line = output.split('\n').find((entry) => entry.includes('x_tool_approval_request'));
  return (
    JSON.parse(line!.slice(6)) as {
      choices: [{ delta: { x_tool_approval_request: Record<string, unknown> } }];
    }
  ).choices[0].delta.x_tool_approval_request;
}

async function ask() {
  const checkpoint = vi
    .fn<(value: ToolLoopApprovalCheckpoint) => Promise<void>>()
    .mockResolvedValue(undefined);
  provider.stream.mockResolvedValueOnce(callsSendDraft());
  const output = await collect(
    runToolLoop(makeProcessed(), {
      userId: 'user-1',
      approvalMode: 'manual',
      mcpTools: [SEND_DRAFT],
      toolApprovalPolicy: 'ask_every_time',
      connectorExecutor: vi.fn(),
      onApprovalCheckpoint: checkpoint,
    }),
  );
  return { request: approvalRequest(output), saved: checkpoint.mock.calls[0]![0] };
}

describe('the question before a draft is sent', () => {
  beforeEach(() => {
    provider.stream.mockReset();
    gmail.call.mockReset();
    gmail.call.mockResolvedValue({
      kind: 'result',
      result: { structuredContent: DRAFT, content: [] },
    });
  });

  it('carries the email Gmail holds, and its hash covers that email', async () => {
    const { request, saved } = await ask();
    expect(request).toMatchObject({
      args: { draft_id: 'r567' },
      mail: { to: ['ada@example.test'], subject: 'Lease', text: 'SECRET-TEXT-OF-THE-DRAFT' },
    });
    const [pending] = saved.pendingToolCalls;
    expect(pending?.shownContentHash).toMatch(/^[0-9a-f]{64}$/);
    expect(request['action_hash']).toBe(toolApprovalActionHash(saved, pending!));
    expect(request['action_hash']).not.toBe(
      toolApprovalActionHash(saved, { ...pending!, shownContentHash: 'b'.repeat(64) }),
    );
  });

  it('keeps the text of the email out of the model context and the saved run', async () => {
    const { saved } = await ask();
    expect(JSON.stringify(saved)).not.toContain('SECRET-TEXT-OF-THE-DRAFT');
  });

  it('is still asked when Gmail does not answer, and says that it was not read', async () => {
    gmail.call.mockResolvedValue({ kind: 'unreachable' });
    const { request, saved } = await ask();
    expect(request['mail']).toMatchObject({ to: null, subject: null, text: null });
    expect(saved.pendingToolCalls[0]).not.toHaveProperty('shownContentHash');
  });

  it('hands the executor the email that was approved', async () => {
    const { saved } = await ask();
    const connectorExecutor = vi
      .fn()
      .mockResolvedValue({ handled: true, content: '{"sent":true}', isError: false });
    provider.stream.mockResolvedValueOnce(answers());
    const approvals = [{ toolCallId: 'call-1', decision: 'approved' as const }];
    await collect(
      runToolLoop(makeProcessed(saved.messages), {
        userId: 'user-1',
        approvalMode: 'manual',
        mcpTools: [SEND_DRAFT],
        toolApprovalPolicy: 'ask_every_time',
        connectorExecutor,
        eventSessionId: saved.sessionId,
        eventTurnId: saved.turnId,
        initialEventSequence: saved.nextEventSequence,
        initialCompletedSteps: saved.completedSteps,
        resume: { approvals, ...shownContentHashesFor(saved.pendingToolCalls, approvals) },
      }),
    );
    expect(connectorExecutor).toHaveBeenCalledWith(
      'gmail',
      'send_draft',
      { draft_id: 'r567' },
      expect.objectContaining({
        approvedContentHash: saved.pendingToolCalls[0]!.shownContentHash,
      }),
    );
  });
});
