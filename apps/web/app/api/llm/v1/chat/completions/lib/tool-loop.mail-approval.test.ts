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
import {
  contentHashes,
  shownContentHashesFor,
  toolApprovalActionHash,
} from './tool-approval-action';
import { connectorToolPermissionsFromEntries } from './connector-tool-permissions';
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

const callsSendDraft = (
  name = SEND_DRAFT.qualifiedName,
  args: Record<string, unknown> = { draft_id: 'r567' },
) =>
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

async function ask(options: Partial<Parameters<typeof runToolLoop>[1]> = {}) {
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
      ...options,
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

  it('offers a single Allow, so no later send goes out unseen', async () => {
    const { request } = await ask({
      toolApprovalPolicy: 'auto_approve_read_only',
      connectorPermissions: {
        ...connectorToolPermissionsFromEntries([]),
        sessionGrantsAvailable: true,
      },
    });
    expect(request['approval_scopes']).toEqual(['once']);
    expect(request).not.toHaveProperty('task_scope');
  });

  it.each([
    ['send_message', { draftId: 'r567', to: ['ada@example.test'], body: 'Hi' }],
    ['send_draft', { draft_id: 'r567' }],
    ['reply', { messageId: 'm1', body: 'Hi' }],
  ])('is asked for %s whatever was allowed before', async (toolName, args) => {
    const qualifiedName = `mcp__gmail__${toolName}`;
    const connectorExecutor = vi.fn();
    provider.stream.mockResolvedValueOnce(callsSendDraft(qualifiedName, args));
    const output = await collect(
      runToolLoop(makeProcessed(), {
        userId: 'user-1',
        approvalMode: 'manual',
        mcpTools: [{ ...SEND_DRAFT, qualifiedName, toolName }],
        toolApprovalPolicy: 'autonomous',
        connectorPermissions: connectorToolPermissionsFromEntries([
          { connectorId: 'gmail', toolName, level: 'allow' },
        ]),
        connectorExecutor,
        onApprovalCheckpoint: vi.fn().mockResolvedValue(undefined),
      }),
    );
    expect(connectorExecutor).not.toHaveBeenCalled();
    expect(approvalRequest(output)).toHaveProperty('mail');
  });

  async function answer(
    saved: ToolLoopApprovalCheckpoint,
    mailHash: string | undefined,
    executorResult: Record<string, unknown> = { content: '{"sent":true}', isError: false },
  ) {
    const connectorExecutor = vi.fn().mockResolvedValue({ handled: true, ...executorResult });
    const onInputCheckpoint = vi.fn(async (_saved: unknown) => undefined);
    provider.stream.mockResolvedValueOnce(answers());
    const output = await collect(
      runToolLoop(makeProcessed(saved.messages), {
        userId: 'user-1',
        approvalMode: 'manual',
        mcpTools: [SEND_DRAFT],
        toolApprovalPolicy: 'ask_every_time',
        connectorExecutor,
        onInputCheckpoint,
        eventSessionId: saved.sessionId,
        eventTurnId: saved.turnId,
        initialEventSequence: saved.nextEventSequence,
        initialCompletedSteps: saved.completedSteps,
        resume: {
          approvals: [{ toolCallId: 'call-1', decision: 'approved' }],
          ...shownContentHashesFor(saved.pendingToolCalls, [
            { tool_call_id: 'call-1', ...(mailHash ? { mail_hash: mailHash } : {}) },
          ]),
        },
      }),
    );
    return { connectorExecutor, onInputCheckpoint, output };
  }

  it('hands the executor the email that was shown and approved', async () => {
    const { request, saved } = await ask();
    const { hash } = request['mail'] as { hash: string };
    const { connectorExecutor } = await answer(saved, hash);
    expect(connectorExecutor).toHaveBeenCalledWith(
      'gmail',
      'send_draft',
      { draft_id: 'r567' },
      expect.objectContaining({ approvedContentHash: hash }),
    );
  });

  it('sends nothing when an approval comes from a surface that did not show the email', async () => {
    const { saved } = await ask();
    for (const mailHash of [undefined, 'f'.repeat(64)]) {
      const { connectorExecutor, output } = await answer(saved, mailHash);
      expect(connectorExecutor).not.toHaveBeenCalled();
      expect(output).toContain('the email was not shown first');
    }
  });

  it('sends nothing after a failed read, and sends once Gmail answers again', async () => {
    gmail.call.mockResolvedValueOnce({ kind: 'unreachable' });
    const unread = await ask();
    const refused = await answer(unread.saved, undefined);
    expect(refused.connectorExecutor).not.toHaveBeenCalled();
    expect(refused.output).toContain('Gmail could not be read. Try again.');

    const again = await ask();
    const sent = await answer(again.saved, (again.request['mail'] as { hash: string }).hash);
    expect(sent.connectorExecutor).toHaveBeenCalledOnce();
  });

  it('keeps the approved email when the connector asks a question of its own', async () => {
    const { request, saved } = await ask();
    const { hash } = request['mail'] as { hash: string };
    const { onInputCheckpoint } = await answer(saved, hash, {
      content: 'more input',
      isError: true,
      inputRequired: {
        inputRequests: {
          confirm: {
            method: 'elicitation/create',
            params: {
              mode: 'form',
              message: 'Send?',
              requestedSchema: { type: 'object', properties: { confirm: { type: 'string' } } },
            },
          },
        },
      },
    });
    const paused = onInputCheckpoint.mock.calls[0]![0] as ToolLoopApprovalCheckpoint;
    expect(paused.pendingToolCalls[0]?.shownContentHash).toBe(hash);

    const connectorExecutor = vi
      .fn()
      .mockResolvedValue({ handled: true, content: 'sent', isError: false });
    provider.stream.mockResolvedValueOnce(answers());
    await collect(
      runToolLoop(makeProcessed(saved.messages), {
        userId: 'user-1',
        approvalMode: 'manual',
        mcpTools: [SEND_DRAFT],
        connectorExecutor,
        resume: {
          inputResponses: [{ toolCallId: 'call-1', inputResponses: { confirm: 'yes' }, round: 1 }],
          ...contentHashes(paused.pendingToolCalls),
        },
      }),
    );
    expect(connectorExecutor.mock.calls[0]![3]).toMatchObject({ approvedContentHash: hash });
  });
});
