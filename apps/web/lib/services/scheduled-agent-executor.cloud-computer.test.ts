import { describe, expect, it, vi } from 'vitest';

type ToolLoopModule = typeof import('@/app/api/llm/v1/chat/completions/lib/tool-loop');

/**
 * A schedule or Slack approval resumes through runScheduledToolLoop. The page
 * class each cloud-computer step asked as travels from the stored checkpoint
 * to the executor, as it does through /approve, so an approved Send click runs
 * instead of being refused at the re-check and asked again.
 */
vi.mock('server-only', () => ({}));

const toolLoop = vi.hoisted(() => ({ options: [] as Array<Record<string, unknown>> }));
vi.mock('@/app/api/llm/v1/chat/completions/lib/tool-loop', async (importOriginal) => ({
  ...(await importOriginal<ToolLoopModule>()),
  runToolLoop: (_processed: unknown, options: Record<string, unknown>) => {
    toolLoop.options.push(options);
    return (async function* () {})();
  },
}));

const { approvalToolCalls, runScheduledToolLoop } = await import('./scheduled-agent-executor');

function checkpoint() {
  return {
    sessionId: 'session-1',
    turnId: 'turn-1',
    nextEventSequence: 4,
    completedSteps: 1,
    messages: [],
    pendingToolCalls: [
      {
        id: 'call_click',
        qualifiedName: 'device_click',
        args: { x: 200, y: 212 },
        cloudComputerAction: 'send' as const,
      },
      {
        id: 'call_search',
        qualifiedName: 'web_search',
        args: { query: 'q' },
        shownContentHash: 'c'.repeat(64),
      },
    ],
    route: { provider: 'p', providerModelId: 'm', modelKey: 'm', routeId: 'r' },
    sensitiveContextPresent: false,
  };
}

async function resumeWith(decision: 'approved' | 'rejected') {
  toolLoop.options.length = 0;
  await runScheduledToolLoop({
    processed: {} as never,
    plan: { mcpTools: [], toolApprovalPolicy: 'auto_approve_read_only' } as never,
    approvalMode: 'manual',
    userId: 'user-1',
    signal: new AbortController().signal,
    usage: { inputTokens: 0, outputTokens: 0 } as never,
    pricing: {} as never,
    resume: { checkpoint: checkpoint(), decision, missedExecution: null } as never,
  });
  return toolLoop.options[0]!['resume'] as Record<string, unknown>;
}

describe('a schedule or Slack approval of a cloud computer step', () => {
  it('names no email as shown, because neither place shows one', async () => {
    expect(await resumeWith('approved')).not.toHaveProperty('shownContentHashes');
  });

  it('carries the class the page read as when it asked, from the stored checkpoint', async () => {
    expect(await resumeWith('approved')).toEqual({
      approvals: [
        { toolCallId: 'call_click', decision: 'approved' },
        { toolCallId: 'call_search', decision: 'approved' },
      ],
      cloudComputerActions: { call_click: 'send' },
    });
  });

  it('says in the question that an email it cannot show is sent only from the chat', () => {
    const asked = (qualifiedName: string, args: Record<string, unknown>) =>
      approvalToolCalls({
        ...checkpoint(),
        events: [],
        pendingToolCalls: [{ id: 'call-1', qualifiedName, args }],
      } as never)[0]?.summary;
    expect(asked('mcp__gmail__send_draft', { draft_id: 'r1' })).toMatch(
      /only be sent from the chat.*sends nothing/,
    );
    expect(asked('mcp__gmail__send_message', { to: ['a@example.test'] })).not.toMatch(/chat/);
  });

  it('carries no class for a denial', async () => {
    expect(await resumeWith('rejected')).not.toHaveProperty('cloudComputerActions');
  });
});
