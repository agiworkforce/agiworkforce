import { act, render, renderHook } from '@testing-library/react';
import { memo } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useChatStore } from '@shared/stores/web-chat-store';
import { closeServerTurns, openServerTurns, unattendedServerTurns } from '@shared/lib/server-turns';
import { collectPendingApprovals } from '@/features/chat/components/approvals/pending-approvals';
import {
  hasPendingApproval,
  hasPendingMessageApproval,
} from '@/features/chat/lib/pending-approval';
import { useFreeTrialStore } from '@/features/chat/stores/freeTrialStore';
import { useToolPermissionsStore } from '@/features/connectors/stores/tool-permissions-store';
import {
  useChatStream,
  __resetPendingTurnsForTests,
  isApprovalTurnLive,
  isInputTurnLive,
  isPausedAnswerUnsent,
  useToolApprovalResolver,
  useToolInputResolver,
} from './useChatStream';
import {
  AGENT_EVENT_SCHEMA_VERSION,
  parseInteractiveCardDelta,
} from '@agiworkforce/cloud-contracts';
import { hasOpenApprovalDecision, settledActivityStatus } from '@agiworkforce/unified-chat';

type CsrfModule = typeof import('@/lib/client/csrf');

const authMocks = vi.hoisted(() => ({ getToken: vi.fn() }));

vi.mock('@clerk/nextjs', async () => {
  const { createClerkSessionFixture } = await import('../identity/__tests__/clerk-session-fixture');
  return createClerkSessionFixture(() => ({
    getToken: authMocks.getToken,
    userId: 'user-1',
    isSignedIn: true,
    isLoaded: true,
    sessionId: 'session-1',
  }));
});

vi.mock('@/lib/client/csrf', async (importOriginal) => ({
  ...(await importOriginal<CsrfModule>()),
  getCsrfToken: async () => 'csrf-token',
  addCsrfHeaders: async (headers: HeadersInit = {}) => ({
    ...headers,
    'x-csrf-token': 'csrf-token',
  }),
}));

const TEMP_CONVERSATION = {
  id: 'conv-temp',
  title: 'Temporary chat',
  createdAt: '2026-06-05T00:00:00.000Z',
  updatedAt: '2026-06-05T00:00:00.000Z',
  isTemporary: true,
};

const TOOL = 'mcp__github__get_pull_request_diff';
const RUN_ID = '11111111-1111-4111-8111-111111111111';
const RUN_PATH = `/api/llm/v1/chat/completions/runs/${RUN_ID}`;
const PERSISTED_CONVERSATION_ID = '22222222-2222-4222-8222-222222222222';
const PERSISTED_ASSISTANT_ID = '33333333-3333-4333-8333-333333333333';

function mockSseStream(events: unknown[]) {
  const lines = events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join('');
  const body = lines + 'data: [DONE]\n\n';
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(encoder.encode(body));
      controller.close();
    },
  });
  vi.mocked(fetch).mockResolvedValueOnce(
    new Response(stream, {
      status: 200,
      headers: new Headers({
        'X-AGI-Agent-Run-Id': RUN_ID,
        'X-AGI-Agent-Run-URL': RUN_PATH,
      }),
    }),
  );
}

const approvalEvent = {
  choices: [
    {
      delta: {
        x_tool_approval_request: {
          tool_call_id: 'call_1',
          name: TOOL,
          args: { owner: 'acme', repo: 'app', pull_number: 7 },
        },
      },
    },
  ],
};

function assistantMessage() {
  return useChatStore.getState().messages.find((m) => m.role === 'assistant');
}

const ApprovalLiveProbe = memo(function ApprovalLiveProbe({ messageId }: { messageId: string }) {
  useToolApprovalResolver();
  return <span data-testid="approval-live">{String(isApprovalTurnLive(messageId))}</span>;
});

const InputLiveProbe = memo(function InputLiveProbe({ messageId }: { messageId: string }) {
  useToolInputResolver();
  return <span data-testid="input-live">{String(isInputTurnLive(messageId))}</span>;
});

function holdNextFetch(): { signal: () => AbortSignal | undefined } {
  let captured: AbortSignal | undefined;
  vi.mocked(fetch).mockImplementationOnce((_url, init) => {
    captured = (init as RequestInit | undefined)?.signal ?? undefined;
    return new Promise<Response>((_resolve, reject) => {
      captured?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
    });
  });
  return { signal: () => captured };
}

function markContinuable(messageId: string) {
  const message = useChatStore.getState().messages.find((m) => m.id === messageId)!;
  useChatStore
    .getState()
    .updateMessage(
      messageId,
      { metadata: { ...message.metadata, finishReason: 'length' } },
      TEMP_CONVERSATION.id,
    );
}

function expectApprovalStateAfterDone(pending: boolean) {
  const state = useChatStore.getState();
  expect(hasPendingMessageApproval(assistantMessage()!)).toBe(pending);
  expect(hasPendingApproval(state.messages)).toBe(pending);
  expect(assistantMessage()?.isStreaming).toBe(false);
  expect(state.isStreaming).toBe(false);
  expect(state.isLoading).toBe(false);
  expect(state.streamingConversationIds).not.toContain(TEMP_CONVERSATION.id);
  expect(state.loadingConversationIds).not.toContain(TEMP_CONVERSATION.id);
}

describe('useChatStream, tool approval → resume', () => {
  beforeEach(() => {
    useChatStore.getState().reset();
    useFreeTrialStore.getState().clearLimitReached();
    __resetPendingTurnsForTests();
    useChatStore.setState({
      activeConversationId: TEMP_CONVERSATION.id,
      conversations: [TEMP_CONVERSATION],
    });
    authMocks.getToken.mockResolvedValue('session-token');
    vi.stubGlobal('fetch', vi.fn());
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    useToolPermissionsStore.setState({ permissions: {} });
  });

  it('surfaces an awaiting_approval card when the turn suspends on a tool', async () => {
    mockSseStream([approvalEvent]);

    const { result } = renderHook(() => useChatStream());
    await act(async () => {
      await result.current.sendMessage('summarize PR 7', {
        conversationId: TEMP_CONVERSATION.id,
      });
    });

    const tools = assistantMessage()?.metadata?.tools ?? [];
    const awaiting = tools.find((t) => t.status === 'awaiting_approval');
    expect(awaiting, 'awaiting_approval card should exist').toBeDefined();
    expect(awaiting?.toolCallId).toBe('call_1');
    expect(awaiting?.requiresApproval).toBe(true);
    expect(awaiting?.name).toBe(TOOL);
    expectApprovalStateAfterDone(true);
  });

  it.each(['allow', 'deny'] as const)(
    'leaves a server approval request pending when the stored level is %s',
    async (level) => {
      useToolPermissionsStore.setState({
        permissions: { github: { get_pull_request_diff: level } },
      });
      mockSseStream([approvalEvent]);

      const { result } = renderHook(() => useChatStream());
      await act(async () => {
        await result.current.sendMessage('summarize PR 7', {
          conversationId: TEMP_CONVERSATION.id,
        });
      });

      const awaiting = assistantMessage()?.metadata?.tools?.find((t) => t.toolCallId === 'call_1');
      expect(awaiting?.status).toBe('awaiting_approval');
      const resumeCalls = vi
        .mocked(fetch)
        .mock.calls.filter((c) => String(c[0]).includes('/api/llm/v1/chat/completions/approve'));
      expect(resumeCalls).toHaveLength(0);
      expectApprovalStateAfterDone(true);
    },
  );

  describe('a run that goes on after an approval', () => {
    beforeEach(() => openServerTurns('user-1'));
    afterEach(() => {
      closeServerTurns();
      window.localStorage.removeItem('agi.server-turns');
    });

    async function approveAndWait() {
      mockSseStream([approvalEvent]);
      const page = renderHook(() => useChatStream());
      await act(async () => {
        await page.result.current.sendMessage('summarize PR 7', {
          conversationId: TEMP_CONVERSATION.id,
        });
      });
      holdNextFetch();
      let resumed: Promise<void> | undefined;
      act(() => {
        resumed = page.result.current.resolveToolApproval(
          assistantMessage()!.id,
          'call_1',
          'approved',
        );
      });
      await vi.waitFor(() =>
        expect(vi.mocked(fetch).mock.calls.at(-1)?.[0]).toBe(
          '/api/llm/v1/chat/completions/approve',
        ),
      );
      return { page, resumed };
    }

    it('is kept when the page that approved it goes', async () => {
      const { page, resumed } = await approveAndWait();
      expect(unattendedServerTurns()).toEqual([]);
      page.unmount();
      await act(async () => void (await resumed?.catch(() => undefined)));
      expect(unattendedServerTurns()).toEqual([
        expect.objectContaining({
          kind: 'chat',
          id: TEMP_CONVERSATION.id,
          runId: RUN_ID,
          running: true,
          resumed: true,
        }),
      ]);
    });

    it('is cancelled on the server by Stop, not only on this page', async () => {
      const { page, resumed } = await approveAndWait();
      vi.mocked(fetch).mockImplementation(async () => new Response('{}', { status: 500 }));
      act(() => page.result.current.stopGeneration(TEMP_CONVERSATION.id));
      await act(async () => void (await resumed?.catch(() => undefined)));
      expect(
        vi
          .mocked(fetch)
          .mock.calls.filter(([url, init]) => url === RUN_PATH && init?.method === 'POST'),
      ).toHaveLength(1);
      page.unmount();
    });
  });

  it('dispatches the resume request on approve and streams the continuation', async () => {
    mockSseStream([approvalEvent]);
    const { result } = renderHook(() => useChatStream());
    await act(async () => {
      await result.current.sendMessage('summarize PR 7', {
        conversationId: TEMP_CONVERSATION.id,
      });
    });

    const assistantId = assistantMessage()!.id;

    mockSseStream([{ choices: [{ delta: { content: 'The PR renames a function.' } }] }]);

    await act(async () => {
      await result.current.resolveToolApproval(assistantId, 'call_1', 'approved');
    });

    const approveCall = vi
      .mocked(fetch)
      .mock.calls.find((c) => String(c[0]).includes('/api/llm/v1/chat/completions/approve'));
    expect(approveCall, 'resume request should target the approve endpoint').toBeDefined();
    const body = JSON.parse((approveCall![1] as RequestInit).body as string);
    expect(body.run_id).toBe(RUN_ID);
    expect(body.tool_approvals).toEqual([{ tool_call_id: 'call_1', decision: 'approved' }]);
    expect(body).not.toHaveProperty('messages');
    expect(body).not.toHaveProperty('model');

    expect(assistantMessage()?.content).toContain('The PR renames a function.');
    expectApprovalStateAfterDone(false);
  });

  it('sends typed guidance with the resume so the run can be redirected instead of stopped', async () => {
    mockSseStream([approvalEvent]);
    const { result } = renderHook(() => useChatStream());
    await act(async () => {
      await result.current.sendMessage('summarize PR 7', {
        conversationId: TEMP_CONVERSATION.id,
      });
    });

    const assistantId = assistantMessage()!.id;
    mockSseStream([{ choices: [{ delta: { content: 'ok' } }] }]);

    await act(async () => {
      await result.current.resolveToolApproval(
        assistantId,
        'call_1',
        'approved',
        '  Only touch the docs directory.  ',
      );
    });

    const approveCall = vi
      .mocked(fetch)
      .mock.calls.find((c) => String(c[0]).includes('/api/llm/v1/chat/completions/approve'));
    const body = JSON.parse((approveCall![1] as RequestInit).body as string);
    expect(body.guidance).toBe('Only touch the docs directory.');
  });

  it('keeps the same server-owned run across consecutive approval boundaries', async () => {
    mockSseStream([approvalEvent]);
    const { result } = renderHook(() => useChatStream());
    await act(async () => {
      await result.current.sendMessage('summarize PR 7', {
        conversationId: TEMP_CONVERSATION.id,
      });
    });
    const assistantId = assistantMessage()!.id;
    expectApprovalStateAfterDone(true);

    const REAL_RESULT = '# My Project\n\nThis project does X, Y, and Z.';

    mockSseStream([
      {
        choices: [
          {
            delta: {
              x_tool_result: {
                tool_call_id: 'call_1',
                name: TOOL,
                content: REAL_RESULT,
                is_error: false,
              },
            },
          },
        ],
      },
      {
        choices: [
          {
            delta: {
              x_tool_approval_request: { tool_call_id: 'call_2', name: TOOL, args: {} },
            },
          },
        ],
      },
    ]);
    await act(async () => {
      await result.current.resolveToolApproval(assistantId, 'call_1', 'approved');
    });

    expectApprovalStateAfterDone(true);

    mockSseStream([{ choices: [{ delta: { content: 'done' } }] }]);
    await act(async () => {
      await result.current.resolveToolApproval(assistantId, 'call_2', 'approved');
    });

    const approveCalls = vi
      .mocked(fetch)
      .mock.calls.filter((c) => String(c[0]).includes('/approve'));
    expect(approveCalls).toHaveLength(2);
    const firstBody = JSON.parse((approveCalls[0]![1] as RequestInit).body as string);
    const secondBody = JSON.parse((approveCalls[1]![1] as RequestInit).body as string);
    expect(firstBody.run_id).toBe(RUN_ID);
    expect(secondBody.run_id).toBe(RUN_ID);
    expect(secondBody.tool_approvals).toEqual([{ tool_call_id: 'call_2', decision: 'approved' }]);
    expect(secondBody).not.toHaveProperty('messages');
    expectApprovalStateAfterDone(false);
  });

  it("folds the continuation into the same message: the approved call's result, then the next card", async () => {
    const CODE_TOOL = 'execute_code';
    let sequence = 0;
    const agentEvent = (event: Record<string, unknown>) => ({
      choices: [
        {
          delta: {
            x_agent_event: {
              schemaVersion: AGENT_EVENT_SCHEMA_VERSION,
              sessionId: 'session-1',
              turnId: 'turn-1',
              sequence: sequence++,
              emittedAtMs: 1_700_000_000_000 + sequence,
              event,
            },
          },
        },
      ],
    });

    mockSseStream([
      agentEvent({
        type: 'approval-requested',
        approvalId: 'appr_1',
        toolCallId: 'call_1',
        name: CODE_TOOL,
        category: 'code-execution',
        summary: 'Review Execute Code action',
        input: { code: 'read_csv()' },
      }),
      agentEvent({ type: 'task-state-changed', taskId: 'task-1', state: 'paused' }),
      {
        choices: [
          {
            delta: {
              x_tool_approval_request: {
                tool_call_id: 'call_1',
                name: CODE_TOOL,
                args: { code: 'read_csv()' },
              },
            },
          },
        ],
      },
    ]);

    const { result } = renderHook(() => useChatStream());
    await act(async () => {
      await result.current.sendMessage('summarize this csv', {
        conversationId: TEMP_CONVERSATION.id,
      });
    });
    const assistantId = assistantMessage()!.id;

    mockSseStream([
      agentEvent({ type: 'approval-resolved', approvalId: 'appr_1', decision: 'approved' }),
      agentEvent({
        type: 'tool-execution-end',
        toolCallId: 'call_1',
        name: CODE_TOOL,
        output: { stdout: 'rows: 42' },
        isError: false,
        elapsedMs: 900,
      }),
      {
        choices: [
          {
            delta: {
              x_tool_result: {
                tool_call_id: 'call_1',
                name: CODE_TOOL,
                content: 'rows: 42',
                is_error: false,
              },
            },
          },
        ],
      },
      agentEvent({
        type: 'approval-requested',
        approvalId: 'appr_2',
        toolCallId: 'call_2',
        name: CODE_TOOL,
        category: 'code-execution',
        summary: 'Review Execute Code action',
        input: { code: 'plot()' },
      }),
      agentEvent({ type: 'task-state-changed', taskId: 'task-1', state: 'paused' }),
      {
        choices: [
          {
            delta: {
              x_tool_approval_request: {
                tool_call_id: 'call_2',
                name: CODE_TOOL,
                args: { code: 'plot()' },
              },
            },
          },
        ],
      },
    ]);

    await act(async () => {
      await result.current.resolveToolApproval(assistantId, 'call_1', 'approved');
    });

    const messages = useChatStore.getState().messages.filter((m) => m.role === 'assistant');
    expect(messages, 'the continuation stays in the same assistant message').toHaveLength(1);

    const metadata = messages[0]!.metadata!;
    const approved = metadata.tools?.find((t) => t.toolCallId === 'call_1');
    expect(approved?.status).toBe('completed');
    expect(approved?.result).toBe('rows: 42');
    expect(approved?.requiresApproval).toBe(false);

    const next = metadata.tools?.find((t) => t.toolCallId === 'call_2');
    expect(next?.status).toBe('awaiting_approval');
    expect(next?.requiresApproval).toBe(true);

    const spine = metadata.agentActivity!;
    expect(
      spine.entries
        .filter((entry) => entry.kind === 'tool')
        .map((entry) => [entry.id, entry.status]),
    ).toEqual([
      ['tool:call_1', 'completed'],
      ['tool:call_2', 'awaiting-approval'],
    ]);
    expect(hasOpenApprovalDecision(spine)).toBe(true);
    expect(settledActivityStatus(spine)).toBe('awaiting-approval');

    expect(metadata.cloudApproval?.calls.map((call) => call.toolCallId)).toEqual(['call_2']);
    expectApprovalStateAfterDone(true);
    expect(isApprovalTurnLive(assistantId)).toBe(true);
  });

  it.each([
    ['http', true],
    ['auth', true],
    ['http', false],
    ['auth', false],
  ] as const)(
    'keeps approval controls available after %s failure (temporary=%s)',
    async (failure, temporary) => {
      mockSseStream([approvalEvent]);
      const { result } = renderHook(() => useChatStream());
      await act(async () => {
        await result.current.sendMessage('summarize PR 7', {
          conversationId: TEMP_CONVERSATION.id,
        });
      });
      const assistantId = assistantMessage()!.id;
      if (!temporary) {
        useChatStore.setState({ conversations: [{ ...TEMP_CONVERSATION, isTemporary: false }] });
        __resetPendingTurnsForTests();
      }
      vi.mocked(fetch).mockImplementation(async () => new Response('{}', { status: 200 }));
      if (failure === 'auth') {
        authMocks.getToken.mockResolvedValue(null);
      } else {
        vi.mocked(fetch).mockResolvedValueOnce(
          new Response(JSON.stringify({ error: 'Service unavailable' }), { status: 503 }),
        );
      }
      await act(async () => {
        await result.current.resolveToolApproval(assistantId, 'call_1', 'approved');
      });
      expect(collectPendingApprovals([assistantMessage()!])).toEqual([
        expect.objectContaining({ toolCallId: 'call_1' }),
      ]);
      expect(
        assistantMessage()?.metadata?.tools?.find((tool) => tool.toolCallId === 'call_1')?.approved,
      ).toBeUndefined();
      __resetPendingTurnsForTests();
      expect(isApprovalTurnLive(assistantId)).toBe(true);
      if (!temporary && failure === 'http') {
        const save = vi.mocked(fetch).mock.calls.find(([url]) => String(url).includes('/messages'));
        expect(save).toBeDefined();
        const body = JSON.parse(String((save![1] as RequestInit).body));
        expect(body.metadata.cloudApproval.calls[0].approvalDecision).toBeUndefined();
      }
      authMocks.getToken.mockResolvedValue('session-token');
      mockSseStream([{ choices: [{ delta: { content: 'Recovered.' } }] }]);
      await act(async () => {
        await result.current.resolveToolApproval(assistantId, 'call_1', 'rejected');
      });
      expect(assistantMessage()?.content).toContain('Recovered.');
    },
  );

  it('follows the run when another device answers the approval and folds the result in', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    mockSseStream([approvalEvent]);
    const { result } = renderHook(() => useChatStream());
    await act(async () => {
      await result.current.sendMessage('summarize PR 7', {
        conversationId: TEMP_CONVERSATION.id,
      });
    });
    const assistantId = assistantMessage()!.id;
    expect(isApprovalTurnLive(assistantId)).toBe(true);

    const envelope = (sequence: number, event: Record<string, unknown>) => ({
      schemaVersion: AGENT_EVENT_SCHEMA_VERSION,
      sessionId: TEMP_CONVERSATION.id,
      turnId: 'turn-remote',
      sequence,
      emittedAtMs: 3_000 + sequence,
      event,
    });
    vi.mocked(fetch).mockImplementation(async (input) => {
      if (!String(input).startsWith(RUN_PATH))
        throw new Error(`Unexpected request: ${String(input)}`);
      return new Response(
        JSON.stringify({
          run: {
            id: RUN_ID,
            userId: 'user-1',
            requestId: 'request-1',
            conversationId: TEMP_CONVERSATION.id,
            originSurface: 'web',
            workMode: 'chat',
            state: 'ready_for_review',
            provider: 'openai',
            model: 'model-1',
            lastEventSequence: 1,
            cancellationRequestedAt: null,
            completedAt: '2026-09-28T20:00:00.000Z',
            createdAt: '2026-09-28T19:00:00.000Z',
            updatedAt: '2026-09-28T20:00:00.000Z',
          },
          events: [
            envelope(0, { type: 'text-delta', delta: 'Approved on the phone.' }),
            envelope(1, { type: 'stop', reason: 'end-turn' }),
          ],
          nextAfterSequence: 1,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    });

    await act(async () => {
      await vi.advanceTimersByTimeAsync(5_000);
    });
    await vi.waitFor(() => expect(assistantMessage()?.content).toContain('Approved on the phone.'));

    expect(isApprovalTurnLive(assistantId)).toBe(false);
    expect(assistantMessage()?.metadata?.cloudApproval).toBeFalsy();
    expect(
      vi
        .mocked(fetch)
        .mock.calls.some((call) =>
          String(call[0]).includes('/api/llm/v1/chat/completions/approve'),
        ),
    ).toBe(false);
  });

  it('after a reload, follows a run whose approval another device answered', async () => {
    mockSseStream([approvalEvent]);
    const first = renderHook(() => useChatStream());
    await act(async () => {
      await first.result.current.sendMessage('summarize PR 7', {
        conversationId: TEMP_CONVERSATION.id,
      });
    });
    const assistantId = assistantMessage()!.id;
    expect(assistantMessage()?.metadata?.cloudApproval).toBeTruthy();
    first.unmount();
    __resetPendingTurnsForTests();
    vi.useFakeTimers({ shouldAdvanceTime: true });

    const envelope = (sequence: number, event: Record<string, unknown>) => ({
      schemaVersion: AGENT_EVENT_SCHEMA_VERSION,
      sessionId: TEMP_CONVERSATION.id,
      turnId: 'turn-remote',
      sequence,
      emittedAtMs: 3_000 + sequence,
      event,
    });
    vi.mocked(fetch).mockImplementation(async (input) => {
      if (!String(input).startsWith(RUN_PATH))
        throw new Error(`Unexpected request: ${String(input)}`);
      return new Response(
        JSON.stringify({
          run: {
            id: RUN_ID,
            userId: 'user-1',
            requestId: 'request-1',
            conversationId: TEMP_CONVERSATION.id,
            originSurface: 'web',
            workMode: 'chat',
            state: 'ready_for_review',
            provider: 'openai',
            model: 'model-1',
            lastEventSequence: 1,
            cancellationRequestedAt: null,
            completedAt: '2026-09-28T20:00:00.000Z',
            createdAt: '2026-09-28T19:00:00.000Z',
            updatedAt: '2026-09-28T20:00:00.000Z',
          },
          events: [
            envelope(0, { type: 'text-delta', delta: 'Approved on the phone.' }),
            envelope(1, { type: 'stop', reason: 'end-turn' }),
          ],
          nextAfterSequence: 1,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    });

    renderHook(() => useChatStream());
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5_000);
    });
    await vi.waitFor(() => expect(assistantMessage()?.content).toContain('Approved on the phone.'));

    expect(isApprovalTurnLive(assistantId)).toBe(false);
    expect(assistantMessage()?.metadata?.cloudApproval).toBeFalsy();
    expect(
      vi
        .mocked(fetch)
        .mock.calls.some((call) =>
          String(call[0]).includes('/api/llm/v1/chat/completions/approve'),
        ),
    ).toBe(false);
  });

  describe('a request nobody answers', () => {
    const waitingRun = () =>
      new Response(
        JSON.stringify({
          run: {
            id: RUN_ID,
            userId: 'user-1',
            requestId: 'request-1',
            conversationId: TEMP_CONVERSATION.id,
            originSurface: 'web',
            workMode: 'chat',
            state: 'awaiting_input',
            provider: 'openai',
            model: 'model-1',
            lastEventSequence: 0,
            cancellationRequestedAt: null,
            completedAt: null,
            createdAt: '2026-09-28T19:00:00.000Z',
            updatedAt: '2026-09-28T19:00:00.000Z',
          },
          events: [],
          nextAfterSequence: -1,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    const runReads = () =>
      vi.mocked(fetch).mock.calls.filter((call) => String(call[0]).startsWith(RUN_PATH)).length;
    const wait = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));

    async function askForApproval(expiresAt?: string) {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      // The last touch is remembered across tests, and the test before moved the clock ahead.
      document.dispatchEvent(new Event('keydown'));
      mockSseStream([
        {
          choices: [
            {
              delta: {
                x_tool_approval_request: {
                  ...approvalEvent.choices[0]!.delta.x_tool_approval_request,
                  ...(expiresAt ? { expires_at: expiresAt } : {}),
                },
              },
            },
          ],
        },
      ]);
      const { result } = renderHook(() => useChatStream());
      await act(async () => {
        await result.current.sendMessage('summarize PR 7', {
          conversationId: TEMP_CONVERSATION.id,
        });
      });
      vi.mocked(fetch).mockImplementation(async () => waitingRun());
      return assistantMessage()!.id;
    }

    it('is not read while the page is hidden, and is read once on return', async () => {
      await askForApproval();
      const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
      await wait(10 * 60_000);
      expect(runReads()).toBe(0);

      visibility.mockReturnValue('visible');
      await act(async () => {
        document.dispatchEvent(new Event('visibilitychange'));
        await vi.advanceTimersByTimeAsync(10);
      });
      expect(runReads()).toBe(1);
    });

    it('stops being read on a page nobody touches, and is read at once on the next touch', async () => {
      await askForApproval();
      await wait(60_000);
      expect(runReads()).toBeGreaterThan(5);
      await wait(10 * 60_000);
      const untouched = runReads();
      await wait(12 * 60 * 60_000);
      expect(runReads()).toBe(untouched);

      await act(async () => {
        document.dispatchEvent(new Event('keydown'));
        await vi.advanceTimersByTimeAsync(10);
      });
      expect(runReads()).toBe(untouched + 1);
    });

    it('is let go once it has expired, and the card says so', async () => {
      const assistantId = await askForApproval(new Date(Date.now() + 12_000).toISOString());
      expect(isApprovalTurnLive(assistantId)).toBe(true);
      await wait(20_000);
      expect(isApprovalTurnLive(assistantId)).toBe(false);
      const reads = runReads();
      expect(reads).toBeGreaterThan(0);
      await wait(60_000);
      expect(runReads()).toBe(reads);
    });
  });

  it('stops following a waiting run the server no longer knows, and when the conversation changes', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    mockSseStream([approvalEvent]);
    const { result } = renderHook(() => useChatStream());
    await act(async () => {
      await result.current.sendMessage('summarize PR 7', {
        conversationId: TEMP_CONVERSATION.id,
      });
    });
    vi.mocked(fetch).mockImplementation(
      async () =>
        new Response(JSON.stringify({ error: { message: 'Run not found' } }), {
          status: 404,
          headers: { 'Content-Type': 'application/json' },
        }),
    );
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5_000);
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000);
    });
    const runReads = () =>
      vi.mocked(fetch).mock.calls.filter((call) => String(call[0]).startsWith(RUN_PATH)).length;
    expect(runReads()).toBe(1);

    __resetPendingTurnsForTests();
    mockSseStream([approvalEvent]);
    await act(async () => {
      await result.current.sendMessage('summarize PR 8', {
        conversationId: TEMP_CONVERSATION.id,
      });
    });
    useChatStore.setState({ activeConversationId: 'another-conversation', messages: [] });
    const before = runReads();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(20_000);
    });
    expect(runReads()).toBe(before);
  });

  it('sends decision "rejected" and marks the card failed without executing', async () => {
    mockSseStream([approvalEvent]);
    const { result } = renderHook(() => useChatStream());
    await act(async () => {
      await result.current.sendMessage('summarize PR 7', {
        conversationId: TEMP_CONVERSATION.id,
      });
    });
    const assistantId = assistantMessage()!.id;
    expectApprovalStateAfterDone(true);

    mockSseStream([{ choices: [{ delta: { content: 'Understood, skipping.' } }] }]);
    await act(async () => {
      await result.current.resolveToolApproval(assistantId, 'call_1', 'rejected');
    });

    const approveCall = vi.mocked(fetch).mock.calls.find((c) => String(c[0]).includes('/approve'));
    const body = JSON.parse((approveCall![1] as RequestInit).body as string);
    expect(body.run_id).toBe(RUN_ID);
    expect(body.tool_approvals).toEqual([{ tool_call_id: 'call_1', decision: 'rejected' }]);

    const card = assistantMessage()?.metadata?.tools?.find((t) => t.toolCallId === 'call_1');
    expect(['failed', 'completed']).toContain(card?.status);
    expect(assistantMessage()?.content).toContain('Understood, skipping.');
    expectApprovalStateAfterDone(false);
  });

  it.each(['approved', 'rejected'] as const)(
    'keeps the request open when an "%s" answer never reaches the server, and sends it once on the next press',
    async (decision) => {
      mockSseStream([approvalEvent]);
      const { result } = renderHook(() => useChatStream());
      await act(async () => {
        await result.current.sendMessage('summarize PR 7', {
          conversationId: TEMP_CONVERSATION.id,
        });
      });
      const assistantId = assistantMessage()!.id;
      vi.mocked(fetch).mockRejectedValueOnce(new TypeError('Failed to fetch'));

      await act(async () => {
        await result.current.resolveToolApproval(assistantId, 'call_1', decision, 'only the docs');
      });

      const reopened = assistantMessage()?.metadata?.tools?.find((t) => t.toolCallId === 'call_1');
      expect(reopened?.status).toBe('awaiting_approval');
      expect(reopened?.approved).toBeUndefined();
      expect(reopened?.error).toBeUndefined();
      expect(isApprovalTurnLive(assistantId)).toBe(true);
      expect(isPausedAnswerUnsent(assistantId)).toBe(true);
      expectApprovalStateAfterDone(true);

      mockSseStream([{ choices: [{ delta: { content: 'Carried on.' } }] }]);
      await act(async () => {
        await result.current.resolveToolApproval(assistantId, 'call_1', decision, 'only the docs');
      });

      const approveCalls = vi
        .mocked(fetch)
        .mock.calls.filter((c) => String(c[0]).includes('/approve'));
      expect(approveCalls).toHaveLength(2);
      const body = JSON.parse((approveCalls[1]![1] as RequestInit).body as string);
      expect(body.tool_approvals).toEqual([{ tool_call_id: 'call_1', decision }]);
      expect(body.guidance).toBe('only the docs');
      expect(isPausedAnswerUnsent(assistantId)).toBe(false);
      expect(assistantMessage()?.content).toContain('Carried on.');
      expectApprovalStateAfterDone(false);
    },
  );

  it('waits for the run instead of failing the card when the server already holds the answer whose reply was lost', async () => {
    mockSseStream([approvalEvent]);
    const { result } = renderHook(() => useChatStream());
    await act(async () => {
      await result.current.sendMessage('summarize PR 7', {
        conversationId: TEMP_CONVERSATION.id,
      });
    });
    const assistantId = assistantMessage()!.id;
    const alreadyResuming = () =>
      Response.json(
        { error: { message: 'This approval is already being resumed.' } },
        { status: 409 },
      );
    const status = () =>
      assistantMessage()?.metadata?.tools?.find((t) => t.toolCallId === 'call_1')?.status;

    vi.mocked(fetch).mockRejectedValueOnce(new TypeError('Failed to fetch'));
    await act(async () => {
      await result.current.resolveToolApproval(assistantId, 'call_1', 'approved');
    });
    vi.mocked(fetch).mockResolvedValueOnce(alreadyResuming());
    await act(async () => {
      await result.current.resolveToolApproval(assistantId, 'call_1', 'approved');
    });
    expect(status()).toBe('awaiting_approval');

    vi.mocked(fetch).mockResolvedValueOnce(alreadyResuming());
    await act(async () => {
      await result.current.resolveToolApproval(assistantId, 'call_1', 'approved');
    });
    expect(status()).toBe('failed');
  });

  it('stopGeneration aborts an in-flight tool-approval resume (Finding 4: resolveToolApproval used to keep its own private AbortController that stopGeneration never touched)', async () => {
    mockSseStream([approvalEvent]);
    const { result } = renderHook(() => useChatStream());
    await act(async () => {
      await result.current.sendMessage('summarize PR 7', {
        conversationId: TEMP_CONVERSATION.id,
      });
    });
    const assistantId = assistantMessage()!.id;

    let capturedSignal: AbortSignal | undefined;
    vi.mocked(fetch).mockImplementationOnce((_url, init) => {
      capturedSignal = (init as RequestInit | undefined)?.signal ?? undefined;
      return new Promise<Response>(() => {});
    });

    await act(async () => {
      void result.current.resolveToolApproval(assistantId, 'call_1', 'approved');
      await vi.waitFor(() => expect(capturedSignal).toBeDefined());
    });
    expect(capturedSignal!.aborted).toBe(false);

    act(() => {
      result.current.stopGeneration();
    });

    expect(capturedSignal!.aborted).toBe(true);
  });

  it.each([false, true])(
    'ends an older paused approval as expired without aborting the newer reply being written (restored after a reload: %s)',
    async (reloaded) => {
      mockSseStream([approvalEvent]);
      const { result } = renderHook(() => useChatStream());
      await act(async () => {
        await result.current.sendMessage('summarize PR 7', {
          conversationId: TEMP_CONVERSATION.id,
        });
      });
      const olderId = assistantMessage()!.id;
      if (reloaded) __resetPendingTurnsForTests();
      expect(isApprovalTurnLive(olderId)).toBe(true);

      let replySignal: AbortSignal | undefined;
      vi.mocked(fetch).mockImplementationOnce((_url, init) => {
        replySignal = (init as RequestInit | undefined)?.signal ?? undefined;
        return new Promise<Response>((_resolve, reject) => {
          replySignal?.addEventListener('abort', () =>
            reject(new DOMException('Aborted', 'AbortError')),
          );
        });
      });
      let reply: Promise<unknown> | undefined;
      await act(async () => {
        reply = result.current.sendMessage('now summarize PR 8', {
          conversationId: TEMP_CONVERSATION.id,
        });
        await vi.waitFor(() => expect(replySignal).toBeDefined());
      });
      const fetchesBeforeDecision = vi.mocked(fetch).mock.calls.length;

      await act(async () => {
        await result.current.resolveToolApproval(olderId, 'call_1', 'approved');
      });

      expect(replySignal!.aborted).toBe(false);
      expect(vi.mocked(fetch).mock.calls).toHaveLength(fetchesBeforeDecision);
      expect(isApprovalTurnLive(olderId)).toBe(false);
      const older = useChatStore.getState().messages.find((m) => m.id === olderId);
      expect(older?.metadata?.tools?.find((t) => t.toolCallId === 'call_1')?.approved).toBe(
        undefined,
      );

      await act(async () => {
        result.current.stopGeneration();
        await reply;
      });
    },
  );

  it.each([false, true])(
    'ends the newest paused approval as expired, and shows it, while another message is being continued (restored after a reload: %s)',
    async (reloaded) => {
      mockSseStream([{ choices: [{ delta: { content: 'PR 6 renames a file' } }] }]);
      const first = renderHook(() => useChatStream());
      await act(async () => {
        await first.result.current.sendMessage('summarize PR 6', {
          conversationId: TEMP_CONVERSATION.id,
        });
      });
      const continuedId = assistantMessage()!.id;
      markContinuable(continuedId);
      mockSseStream([approvalEvent]);
      await act(async () => {
        await first.result.current.sendMessage('summarize PR 7', {
          conversationId: TEMP_CONVERSATION.id,
        });
      });
      const thread = useChatStore.getState().messages;
      const pausedId = thread[thread.length - 1]!.id;
      expect(pausedId).not.toBe(continuedId);
      first.unmount();
      if (reloaded) __resetPendingTurnsForTests();
      const { result } = renderHook(() => useChatStream());
      const probe = render(<ApprovalLiveProbe messageId={pausedId} />);
      expect(probe.getByTestId('approval-live').textContent).toBe('true');

      const continuation = holdNextFetch();
      let continuing: Promise<void> | undefined;
      await act(async () => {
        continuing = result.current.continueGeneration(continuedId, {
          conversationId: TEMP_CONVERSATION.id,
        });
        await vi.waitFor(() => expect(continuation.signal()).toBeDefined());
      });
      const fetchesBeforeDecision = vi.mocked(fetch).mock.calls.length;

      await act(async () => {
        await result.current.resolveToolApproval(pausedId, 'call_1', 'approved');
      });

      expect(continuation.signal()!.aborted).toBe(false);
      expect(vi.mocked(fetch).mock.calls).toHaveLength(fetchesBeforeDecision);
      expect(isApprovalTurnLive(pausedId)).toBe(false);
      expect(probe.getByTestId('approval-live').textContent).toBe('false');

      probe.unmount();
      await act(async () => {
        result.current.stopGeneration();
        await continuing;
      });
    },
  );

  it('leaves the newer reply running when an answered card on an older message would resume', async () => {
    const answeredCard = parseInteractiveCardDelta({
      card: {
        schemaVersion: 1,
        cardId: 'toolu_01abc',
        kind: 'clarify.v1',
        createdAt: '2026-06-05T10:00:00.000Z',
        fallback: { headline: 'A question', text: 'Which pull request?' },
        producedBy: { toolCallId: 'toolu_01abc', toolName: 'ask_clarifying_questions' },
        body: {
          questions: [
            {
              id: 'q1',
              header: 'Pull request',
              question: 'Which pull request?',
              options: [
                { id: 'o1', label: 'PR 7', description: 'Open' },
                { id: 'o2', label: 'PR 8', description: 'Draft' },
              ],
              multiSelect: false,
              isOther: true,
              isSecret: false,
            },
          ],
          state: {
            status: 'answered',
            answeredAt: '2026-06-05T10:05:00.000Z',
            answers: [{ questionId: 'q1', kind: 'options', optionIds: ['o1'], labels: ['PR 7'] }],
          },
        },
      },
    });
    expect(answeredCard).not.toBeNull();
    mockSseStream([{ choices: [{ delta: { content: 'A question' } }] }]);
    const first = renderHook(() => useChatStream());
    await act(async () => {
      await first.result.current.sendMessage('summarize a PR', {
        conversationId: TEMP_CONVERSATION.id,
      });
    });
    const cardMessage = assistantMessage()!;
    useChatStore
      .getState()
      .updateMessage(
        cardMessage.id,
        { metadata: { ...cardMessage.metadata, interactiveCards: [answeredCard!] } },
        TEMP_CONVERSATION.id,
      );
    first.unmount();
    const { result } = renderHook(() => useChatStream());

    const reply = holdNextFetch();
    let replying: Promise<unknown> | undefined;
    await act(async () => {
      replying = result.current.sendMessage('now summarize PR 8', {
        conversationId: TEMP_CONVERSATION.id,
      });
      await vi.waitFor(() => expect(reply.signal()).toBeDefined());
    });
    const fetchesBeforeResume = vi.mocked(fetch).mock.calls.length;

    await act(async () => {
      await result.current.resumeInteractiveCardTurn(cardMessage.id);
    });

    expect(reply.signal()!.aborted).toBe(false);
    expect(vi.mocked(fetch).mock.calls).toHaveLength(fetchesBeforeResume);

    await act(async () => {
      result.current.stopGeneration();
      await replying;
    });
  });

  it('resumes the newest paused approval while an older one is expired', async () => {
    mockSseStream([approvalEvent]);
    const { result } = renderHook(() => useChatStream());
    await act(async () => {
      await result.current.sendMessage('summarize PR 7', {
        conversationId: TEMP_CONVERSATION.id,
      });
    });
    const olderId = assistantMessage()!.id;
    mockSseStream([approvalEvent]);
    await act(async () => {
      await result.current.sendMessage('summarize PR 8', {
        conversationId: TEMP_CONVERSATION.id,
      });
    });
    const assistants = useChatStore.getState().messages.filter((m) => m.role === 'assistant');
    const newestId = assistants[assistants.length - 1]!.id;
    expect(newestId).not.toBe(olderId);
    expect(isApprovalTurnLive(olderId)).toBe(false);
    expect(isApprovalTurnLive(newestId)).toBe(true);

    await act(async () => {
      await result.current.resolveToolApproval(olderId, 'call_1', 'approved');
    });
    const approveCalls = () =>
      vi.mocked(fetch).mock.calls.filter((c) => String(c[0]).includes('/approve'));
    expect(approveCalls()).toHaveLength(0);

    mockSseStream([{ choices: [{ delta: { content: 'PR 8 adds tests.' } }] }]);
    await act(async () => {
      await result.current.resolveToolApproval(newestId, 'call_1', 'approved');
    });
    expect(approveCalls()).toHaveLength(1);
    expect(useChatStore.getState().messages.find((m) => m.id === newestId)?.content).toContain(
      'PR 8 adds tests.',
    );
  });

  it('does not resume until every pending tool is decided', async () => {
    mockSseStream([
      approvalEvent,
      {
        choices: [
          {
            delta: {
              x_tool_approval_request: { tool_call_id: 'call_2', name: TOOL, args: {} },
            },
          },
        ],
      },
    ]);
    const { result } = renderHook(() => useChatStream());
    await act(async () => {
      await result.current.sendMessage('two tools', { conversationId: TEMP_CONVERSATION.id });
    });
    const assistantId = assistantMessage()!.id;
    const fetchCountAfterSend = vi.mocked(fetch).mock.calls.length;

    await act(async () => {
      await result.current.resolveToolApproval(assistantId, 'call_1', 'approved');
    });
    expect(vi.mocked(fetch).mock.calls.length).toBe(fetchCountAfterSend);

    mockSseStream([{ choices: [{ delta: { content: 'done' } }] }]);
    await act(async () => {
      await result.current.resolveToolApproval(assistantId, 'call_2', 'approved');
    });
    const approveCalls = vi
      .mocked(fetch)
      .mock.calls.filter((c) => String(c[0]).includes('/approve'));
    expect(approveCalls.length).toBe(1);
    const body = JSON.parse((approveCalls[0]![1] as RequestInit).body as string);
    expect(body.run_id).toBe(RUN_ID);
    expect(body.tool_approvals).toHaveLength(2);
  });

  it('keeps one pending call when the same request arrives twice in one stream', async () => {
    mockSseStream([approvalEvent, approvalEvent]);
    const { result } = renderHook(() => useChatStream());
    await act(async () => {
      await result.current.sendMessage('one tool, sent twice', {
        conversationId: TEMP_CONVERSATION.id,
      });
    });
    const awaiting = (assistantMessage()?.metadata?.tools ?? []).filter(
      (t) => t.toolCallId === 'call_1',
    );
    expect(awaiting).toHaveLength(1);
    expect(awaiting[0]?.status).toBe('awaiting_approval');

    mockSseStream([{ choices: [{ delta: { content: 'done' } }] }]);
    await act(async () => {
      await result.current.resolveToolApproval(assistantMessage()!.id, 'call_1', 'approved');
    });
    const approveCalls = vi
      .mocked(fetch)
      .mock.calls.filter((c) => String(c[0]).includes('/approve'));
    expect(approveCalls).toHaveLength(1);
    const body = JSON.parse((approveCalls[0]![1] as RequestInit).body as string);
    expect(body.tool_approvals).toHaveLength(1);
  });

  it('persists a partial multi-tool decision before reload', async () => {
    useChatStore.setState({
      activeConversationId: PERSISTED_CONVERSATION_ID,
      conversations: [
        {
          id: PERSISTED_CONVERSATION_ID,
          title: 'Durable approvals',
          createdAt: '2026-07-17T12:00:00.000Z',
          updatedAt: '2026-07-17T12:00:00.000Z',
          isTemporary: false,
        },
      ],
      messages: [
        {
          id: PERSISTED_ASSISTANT_ID,
          role: 'assistant',
          content: 'I need permission to continue.',
          createdAt: '2026-07-17T12:00:01.000Z',
          model: 'auto',
          metadata: {
            cloudAgentRun: {
              runId: RUN_ID,
              runPath: RUN_PATH,
              lastSequence: 9,
              detachable: true,
              state: 'awaiting_input',
            },
            cloudApproval: {
              schemaVersion: 1,
              runId: RUN_ID,
              calls: [
                { toolCallId: 'call_1', name: TOOL, input: '{"owner":"acme"}' },
                { toolCallId: 'call_2', name: TOOL },
              ],
            },
            tools: [
              {
                name: TOOL,
                status: 'awaiting_approval',
                requiresApproval: true,
                toolCallId: 'call_1',
              },
              {
                name: TOOL,
                status: 'awaiting_approval',
                requiresApproval: true,
                toolCallId: 'call_2',
              },
            ],
          },
        },
      ],
    });
    __resetPendingTurnsForTests();
    vi.mocked(fetch).mockResolvedValueOnce(
      new Response('{}', { status: 200, headers: { 'Content-Type': 'application/json' } }),
    );

    const { result } = renderHook(() => useChatStream());
    await act(async () => {
      await result.current.resolveToolApproval(PERSISTED_ASSISTANT_ID, 'call_1', 'approved');
    });

    expect(vi.mocked(fetch)).toHaveBeenCalledTimes(1);
    const [url, init] = vi.mocked(fetch).mock.calls[0]!;
    expect(String(url)).toContain(`/api/chat/conversations/${PERSISTED_CONVERSATION_ID}/messages`);
    expect(String(url)).not.toContain('/approve');
    const body = JSON.parse(String((init as RequestInit).body));
    expect(body.metadata.cloudApproval).toEqual({
      schemaVersion: 1,
      runId: RUN_ID,
      calls: [
        {
          toolCallId: 'call_1',
          name: TOOL,
          input: '{"owner":"acme"}',
          approvalDecision: 'approved',
        },
        { toolCallId: 'call_2', name: TOOL },
      ],
    });
  });

  it('fires exactly one resume when two decisions complete the batch concurrently', async () => {
    useChatStore.setState({
      activeConversationId: PERSISTED_CONVERSATION_ID,
      conversations: [
        {
          id: PERSISTED_CONVERSATION_ID,
          title: 'Durable approvals',
          createdAt: '2026-07-17T12:00:00.000Z',
          updatedAt: '2026-07-17T12:00:00.000Z',
          isTemporary: false,
        },
      ],
      messages: [
        {
          id: PERSISTED_ASSISTANT_ID,
          role: 'assistant',
          content: 'I need permission to continue.',
          createdAt: '2026-07-17T12:00:01.000Z',
          model: 'auto',
          metadata: {
            cloudAgentRun: {
              runId: RUN_ID,
              runPath: RUN_PATH,
              lastSequence: 9,
              detachable: true,
              state: 'awaiting_input',
            },
            cloudApproval: {
              schemaVersion: 1,
              runId: RUN_ID,
              calls: [
                { toolCallId: 'call_1', name: TOOL, input: '{"owner":"acme"}' },
                { toolCallId: 'call_2', name: TOOL },
              ],
            },
            tools: [
              {
                name: TOOL,
                status: 'awaiting_approval',
                requiresApproval: true,
                toolCallId: 'call_1',
              },
              {
                name: TOOL,
                status: 'awaiting_approval',
                requiresApproval: true,
                toolCallId: 'call_2',
              },
            ],
          },
        },
      ],
    });
    __resetPendingTurnsForTests();

    vi.mocked(fetch).mockImplementation(async (url) => {
      if (String(url).includes('/approve')) {
        const stream = new ReadableStream({
          start(controller) {
            controller.enqueue(new TextEncoder().encode('data: [DONE]\n\n'));
            controller.close();
          },
        });
        return new Response(stream, {
          status: 200,
          headers: new Headers({ 'X-AGI-Agent-Run-Id': RUN_ID, 'X-AGI-Agent-Run-URL': RUN_PATH }),
        });
      }
      return new Response('{}', { status: 200, headers: { 'Content-Type': 'application/json' } });
    });

    const { result } = renderHook(() => useChatStream());
    await act(async () => {
      const p1 = result.current.resolveToolApproval(PERSISTED_ASSISTANT_ID, 'call_1', 'approved');
      const p2 = result.current.resolveToolApproval(PERSISTED_ASSISTANT_ID, 'call_2', 'approved');
      await Promise.all([p1, p2]);
    });

    const approveCalls = vi
      .mocked(fetch)
      .mock.calls.filter((c) => String(c[0]).includes('/approve'));
    expect(approveCalls.length, 'exactly one resume POST despite two concurrent decisions').toBe(1);
  });

  it.each(['approved', 'approved-for-session', 'approved-always'] as const)(
    'restores partial %s decisions after reload and resumes once complete',
    async (decision) => {
      mockSseStream([
        approvalEvent,
        {
          choices: [
            {
              delta: {
                x_tool_approval_request: { tool_call_id: 'call_2', name: TOOL, args: {} },
              },
            },
          ],
        },
      ]);
      const { result } = renderHook(() => useChatStream());
      await act(async () => {
        await result.current.sendMessage('two tools', { conversationId: TEMP_CONVERSATION.id });
      });
      const assistantId = assistantMessage()!.id;

      await act(async () => {
        await result.current.resolveToolApproval(assistantId, 'call_1', decision);
      });
      __resetPendingTurnsForTests();
      expect(isApprovalTurnLive(assistantId)).toBe(true);

      mockSseStream([{ choices: [{ delta: { content: 'done' } }] }]);
      await act(async () => {
        await result.current.resolveToolApproval(assistantId, 'call_2', 'rejected');
      });

      const approveCall = vi
        .mocked(fetch)
        .mock.calls.find((call) => String(call[0]).includes('/approve'));
      const body = JSON.parse((approveCall![1] as RequestInit).body as string);
      expect(body).toEqual({
        run_id: RUN_ID,
        tool_approvals: [
          { tool_call_id: 'call_1', decision },
          { tool_call_id: 'call_2', decision: 'rejected' },
        ],
      });
    },
  );
});

describe('isApprovalTurnLive', () => {
  beforeEach(() => {
    useChatStore.getState().reset();
    useFreeTrialStore.getState().clearLimitReached();
    __resetPendingTurnsForTests();
    useChatStore.setState({
      activeConversationId: TEMP_CONVERSATION.id,
      conversations: [TEMP_CONVERSATION],
    });
    authMocks.getToken.mockResolvedValue('session-token');
    vi.stubGlobal('fetch', vi.fn());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('is false for a message id that never suspended', () => {
    expect(isApprovalTurnLive('some-random-id')).toBe(false);
  });

  it('is true right after a turn suspends on an approval request', async () => {
    mockSseStream([approvalEvent]);
    const { result } = renderHook(() => useChatStream());
    await act(async () => {
      await result.current.sendMessage('summarize PR 7', {
        conversationId: TEMP_CONVERSATION.id,
      });
    });
    const assistantId = assistantMessage()!.id;
    expect(isApprovalTurnLive(assistantId)).toBe(true);
  });

  it('is false again once the turn resolves (no longer pending)', async () => {
    mockSseStream([approvalEvent]);
    const { result } = renderHook(() => useChatStream());
    await act(async () => {
      await result.current.sendMessage('summarize PR 7', {
        conversationId: TEMP_CONVERSATION.id,
      });
    });
    const assistantId = assistantMessage()!.id;

    mockSseStream([{ choices: [{ delta: { content: 'Done.' } }] }]);
    await act(async () => {
      await result.current.resolveToolApproval(assistantId, 'call_1', 'approved');
    });

    expect(assistantMessage()?.metadata?.cloudApproval).toBeNull();
    expect(assistantMessage()?.metadata?.tools?.[0]?.requiresApproval).toBe(false);
    expect(isApprovalTurnLive(assistantId)).toBe(false);
  });

  it('remains live after reload when the persisted card has a durable run handle', async () => {
    mockSseStream([approvalEvent]);
    const { result } = renderHook(() => useChatStream());
    await act(async () => {
      await result.current.sendMessage('summarize PR 7', {
        conversationId: TEMP_CONVERSATION.id,
      });
    });
    const assistantId = assistantMessage()!.id;
    expect(isApprovalTurnLive(assistantId)).toBe(true);

    __resetPendingTurnsForTests();

    const stillAwaiting = assistantMessage()?.metadata?.tools?.find(
      (t) => t.status === 'awaiting_approval',
    );
    expect(stillAwaiting, 'persisted card still shows awaiting_approval').toBeDefined();
    expect(assistantMessage()?.metadata?.cloudAgentRun?.runId).toBe(RUN_ID);
    expect(isApprovalTurnLive(assistantId)).toBe(true);
  });
});

describe('useChatStream, approval scopes and connector input', () => {
  beforeEach(() => {
    useChatStore.getState().reset();
    useFreeTrialStore.getState().clearLimitReached();
    __resetPendingTurnsForTests();
    useChatStore.setState({
      activeConversationId: TEMP_CONVERSATION.id,
      conversations: [TEMP_CONVERSATION],
    });
    authMocks.getToken.mockResolvedValue('session-token');
    vi.stubGlobal('fetch', vi.fn());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const reviewedApproval = {
    choices: [
      {
        delta: {
          x_tool_approval_request: {
            ...approvalEvent.choices[0]!.delta.x_tool_approval_request,
            risk_tier: 'low',
            destructive: false,
            approval_scopes: ['once', 'session', 'always'],
          },
        },
      },
    ],
  };

  const inputEvent = {
    choices: [
      {
        delta: {
          x_tool_input_request: {
            tool_call_id: 'call_9',
            name: 'mcp__custom-abc__create_task',
            connector_id: 'custom-abc',
            round: 0,
            input_requests: {
              priority: {
                method: 'elicitation/create',
                params: {
                  mode: 'form',
                  message: 'Which priority?',
                  requestedSchema: {
                    type: 'object',
                    properties: { priority: { type: 'string', enum: ['low', 'high'] } },
                    required: ['priority'],
                  },
                },
              },
            },
          },
        },
      },
    ],
  };

  it('keeps the server review on the awaiting entry and sends the chosen scope verbatim', async () => {
    mockSseStream([reviewedApproval]);
    const { result } = renderHook(() => useChatStream());
    await act(async () => {
      await result.current.sendMessage('summarize PR 7', { conversationId: TEMP_CONVERSATION.id });
    });
    const entry = assistantMessage()?.metadata?.tools?.find((t) => t.toolCallId === 'call_1');
    expect(entry?.approvalReview).toEqual({
      riskTier: 'low',
      destructive: false,
      scopes: ['once', 'session', 'always'],
    });

    mockSseStream([{ choices: [{ delta: { content: 'Done.' } }] }]);
    await act(async () => {
      await result.current.resolveToolApproval(
        assistantMessage()!.id,
        'call_1',
        'approved-for-session',
      );
    });
    const approveCall = vi
      .mocked(fetch)
      .mock.calls.find((c) => String(c[0]).includes('/api/llm/v1/chat/completions/approve'));
    expect(JSON.parse((approveCall![1] as RequestInit).body as string).tool_approvals).toEqual([
      { tool_call_id: 'call_1', decision: 'approved-for-session' },
    ]);
    expect(assistantMessage()?.content).toContain('Done.');
  });

  it('returns the action hash it was shown and keeps the agent, reason and expiry', async () => {
    const actionHash = 'b'.repeat(64);
    mockSseStream([
      {
        choices: [
          {
            delta: {
              x_tool_approval_request: {
                ...reviewedApproval.choices[0]!.delta.x_tool_approval_request,
                action_hash: actionHash,
                reason: 'approval_level',
                expires_at: '2099-12-01T12:00:00.000Z',
                agent: { id: 'agent-1', name: 'Inbox helper' },
              },
            },
          },
        ],
      },
    ]);
    const { result } = renderHook(() => useChatStream());
    await act(async () => {
      await result.current.sendMessage('send it', { conversationId: TEMP_CONVERSATION.id });
    });
    const entry = assistantMessage()?.metadata?.tools?.find((t) => t.toolCallId === 'call_1');
    expect(entry?.approvalRequest).toEqual({
      actionHash,
      reason: 'approval_level',
      expiresAt: '2099-12-01T12:00:00.000Z',
      agent: { id: 'agent-1', name: 'Inbox helper' },
    });

    mockSseStream([{ choices: [{ delta: { content: 'Done.' } }] }]);
    await act(async () => {
      await result.current.resolveToolApproval(assistantMessage()!.id, 'call_1', 'approved');
    });
    const approveCall = vi
      .mocked(fetch)
      .mock.calls.find((c) => String(c[0]).includes('/api/llm/v1/chat/completions/approve'));
    expect(JSON.parse((approveCall![1] as RequestInit).body as string).tool_approvals).toEqual([
      { tool_call_id: 'call_1', decision: 'approved', action_hash: actionHash },
    ]);
  });

  it('names the email it showed with the decision', async () => {
    const mail = {
      service: 'Gmail',
      kind: 'draft',
      to: ['ada@example.com'],
      cc: [],
      bcc: [],
      subject: 'Lease',
      text: 'Hello',
      cut: false,
      files: [],
      hash: 'd'.repeat(64),
    };
    const request = reviewedApproval.choices[0]!.delta.x_tool_approval_request;
    mockSseStream([{ choices: [{ delta: { x_tool_approval_request: { ...request, mail } } }] }]);
    const { result } = renderHook(() => useChatStream());
    await act(async () => {
      await result.current.sendMessage('send it', { conversationId: TEMP_CONVERSATION.id });
    });
    mockSseStream([{ choices: [{ delta: { content: 'Done.' } }] }]);
    await act(async () => {
      await result.current.resolveToolApproval(assistantMessage()!.id, 'call_1', 'approved');
    });
    const approveCall = vi
      .mocked(fetch)
      .mock.calls.find((c) => String(c[0]).includes('/api/llm/v1/chat/completions/approve'));
    expect(JSON.parse((approveCall![1] as RequestInit).body as string).tool_approvals).toEqual([
      { tool_call_id: 'call_1', decision: 'approved', mail_hash: mail.hash },
    ]);
  });

  it('pauses on a connector input request and resumes through resume-input with the answers', async () => {
    mockSseStream([inputEvent]);
    const { result } = renderHook(() => useChatStream());
    await act(async () => {
      await result.current.sendMessage('make a task', { conversationId: TEMP_CONVERSATION.id });
    });
    const entry = assistantMessage()?.metadata?.tools?.find((t) => t.toolCallId === 'call_9');
    expect(entry?.status).toBe('awaiting_input');
    expect(entry?.inputRequests).toEqual(
      inputEvent.choices[0]!.delta.x_tool_input_request.input_requests,
    );
    expect(vi.mocked(fetch).mock.calls).toHaveLength(1);

    mockSseStream([{ choices: [{ delta: { content: 'Task created.' } }] }]);
    const answers = { priority: { action: 'accept' as const, content: { priority: 'high' } } };
    await act(async () => {
      await result.current.resolveToolInput(assistantMessage()!.id, 'call_9', answers);
    });
    const resumeCall = vi
      .mocked(fetch)
      .mock.calls.find((c) => String(c[0]).includes('/api/llm/v1/chat/completions/resume-input'));
    expect(resumeCall, 'resume request should target resume-input').toBeDefined();
    expect(JSON.parse((resumeCall![1] as RequestInit).body as string)).toEqual({
      run_id: RUN_ID,
      tool_inputs: [{ tool_call_id: 'call_9', input_responses: answers }],
    });
    expect(assistantMessage()?.content).toContain('Task created.');
  });

  it('keeps a connector question open when its answer never reaches the server', async () => {
    mockSseStream([inputEvent]);
    const { result } = renderHook(() => useChatStream());
    await act(async () => {
      await result.current.sendMessage('make a task', { conversationId: TEMP_CONVERSATION.id });
    });
    const assistantId = assistantMessage()!.id;
    const answers = { priority: { action: 'accept' as const, content: { priority: 'high' } } };
    vi.mocked(fetch).mockRejectedValueOnce(new TypeError('Failed to fetch'));

    let sent: boolean | undefined;
    await act(async () => {
      sent = await result.current.resolveToolInput(assistantId, 'call_9', answers);
    });

    expect(sent).toBe(false);
    expect(
      assistantMessage()?.metadata?.tools?.find((t) => t.toolCallId === 'call_9')?.status,
    ).toBe('awaiting_input');
    expect(isInputTurnLive(assistantId)).toBe(true);
    expect(isPausedAnswerUnsent(assistantId)).toBe(true);
  });

  it.each([false, true])(
    'ends an older connector question as expired without aborting the newer reply being written (restored after a reload: %s)',
    async (reloaded) => {
      mockSseStream([inputEvent]);
      const { result } = renderHook(() => useChatStream());
      await act(async () => {
        await result.current.sendMessage('make a task', { conversationId: TEMP_CONVERSATION.id });
      });
      const olderId = assistantMessage()!.id;
      if (reloaded) __resetPendingTurnsForTests();
      expect(isInputTurnLive(olderId)).toBe(true);

      let replySignal: AbortSignal | undefined;
      vi.mocked(fetch).mockImplementationOnce((_url, init) => {
        replySignal = (init as RequestInit | undefined)?.signal ?? undefined;
        return new Promise<Response>((_resolve, reject) => {
          replySignal?.addEventListener('abort', () =>
            reject(new DOMException('Aborted', 'AbortError')),
          );
        });
      });
      let reply: Promise<unknown> | undefined;
      await act(async () => {
        reply = result.current.sendMessage('make another task', {
          conversationId: TEMP_CONVERSATION.id,
        });
        await vi.waitFor(() => expect(replySignal).toBeDefined());
      });
      const fetchesBeforeAnswer = vi.mocked(fetch).mock.calls.length;

      let sent: boolean | undefined;
      await act(async () => {
        sent = await result.current.resolveToolInput(olderId, 'call_9', {
          priority: { action: 'accept', content: { priority: 'high' } },
        });
      });

      expect(sent).toBe(false);
      expect(replySignal!.aborted).toBe(false);
      expect(vi.mocked(fetch).mock.calls).toHaveLength(fetchesBeforeAnswer);
      expect(isInputTurnLive(olderId)).toBe(false);

      await act(async () => {
        result.current.stopGeneration();
        await reply;
      });
    },
  );

  it('ends the newest connector question as expired, and shows it, while another message is being continued', async () => {
    mockSseStream([{ choices: [{ delta: { content: 'Task list ready' } }] }]);
    const first = renderHook(() => useChatStream());
    await act(async () => {
      await first.result.current.sendMessage('list my tasks', {
        conversationId: TEMP_CONVERSATION.id,
      });
    });
    const continuedId = assistantMessage()!.id;
    markContinuable(continuedId);
    mockSseStream([inputEvent]);
    await act(async () => {
      await first.result.current.sendMessage('make a task', {
        conversationId: TEMP_CONVERSATION.id,
      });
    });
    const thread = useChatStore.getState().messages;
    const pausedId = thread[thread.length - 1]!.id;
    first.unmount();
    const { result } = renderHook(() => useChatStream());
    const probe = render(<InputLiveProbe messageId={pausedId} />);
    expect(probe.getByTestId('input-live').textContent).toBe('true');

    const continuation = holdNextFetch();
    let continuing: Promise<void> | undefined;
    await act(async () => {
      continuing = result.current.continueGeneration(continuedId, {
        conversationId: TEMP_CONVERSATION.id,
      });
      await vi.waitFor(() => expect(continuation.signal()).toBeDefined());
    });
    const fetchesBeforeAnswer = vi.mocked(fetch).mock.calls.length;

    let sent: boolean | undefined;
    await act(async () => {
      sent = await result.current.resolveToolInput(pausedId, 'call_9', {
        priority: { action: 'accept', content: { priority: 'high' } },
      });
    });

    expect(sent).toBe(false);
    expect(continuation.signal()!.aborted).toBe(false);
    expect(vi.mocked(fetch).mock.calls).toHaveLength(fetchesBeforeAnswer);
    expect(probe.getByTestId('input-live').textContent).toBe('false');

    probe.unmount();
    await act(async () => {
      result.current.stopGeneration();
      await continuing;
    });
  });

  it.each([400, 410])(
    'keeps retryable input open and expired input closed after HTTP %i',
    async (status) => {
      mockSseStream([inputEvent]);
      const { result } = renderHook(() => useChatStream());
      await act(async () => {
        await result.current.sendMessage('make a task', { conversationId: TEMP_CONVERSATION.id });
      });
      vi.mocked(fetch).mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            error: {
              message: 'This input request expired and can no longer be resumed.',
              type: 'invalid_request_error',
              code: 'tool_input_invalid',
            },
          }),
          { status },
        ),
      );
      await act(async () => {
        await result.current.resolveToolInput(assistantMessage()!.id, 'call_9', {
          priority: { action: 'cancel' },
        });
      });
      const entry = assistantMessage()?.metadata?.tools?.find((t) => t.toolCallId === 'call_9');
      expect(entry?.status).toBe(status === 410 ? 'failed' : 'awaiting_input');
      expect(entry?.inputRequests).toEqual(
        status === 410
          ? undefined
          : inputEvent.choices[0]!.delta.x_tool_input_request.input_requests,
      );
    },
  );
});
