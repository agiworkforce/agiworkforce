import { APPROVAL_MORE_ANSWERS_LABEL } from '@agiworkforce/ui';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { AgentActivityState } from '@agiworkforce/client-runtime';
import { ToolApprovalProvider } from '@/lib/hooks/useChatStream';
import { ApprovalDockProvider, type ApprovalDock } from '../approvals/ApprovalDock';
import { useChatToolAllowanceStore } from '../../stores/chat-tool-allowance-store';
import { MessageBubble } from './MessageBubble';

type UsechatstreamModule = typeof import('@/lib/hooks/useChatStream');

const liveness = vi.hoisted(() => ({ live: true, unsent: false }));

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('@/lib/hooks/useChatStream', async (importOriginal) => ({
  ...(await importOriginal<UsechatstreamModule>()),
  isApprovalTurnLive: () => liveness.live,
  isPausedAnswerUnsent: () => liveness.unsent,
}));

const name = 'mcp__github__get_pull_request_diff';
const conversationId = 'scope-review-chat';
const toolCallId = 'scope-review-call';
const resolve = vi.fn().mockResolvedValue(undefined);

function message(
  canonical: boolean,
  scopes: Array<'once' | 'session' | 'always'>,
): Parameters<typeof MessageBubble>[0]['message'] {
  const activity: AgentActivityState = {
    schemaVersion: 1,
    sessionId: 'scope-session',
    turnId: 'scope-turn',
    lastSequence: 1,
    status: 'awaiting-approval',
    startedAtMs: 1,
    updatedAtMs: 2,
    entries: [
      {
        kind: 'tool',
        id: 'scope-tool',
        toolCallId,
        name,
        category: 'connector',
        summary: 'Review pull request',
        status: 'awaiting-approval',
        startedAtMs: 1,
        approval: { id: 'scope-approval', riskLevel: 'low' },
        input: { pull_number: 7 },
      },
    ],
  };
  return {
    id: 'scope-message',
    sessionId: conversationId,
    role: 'assistant',
    content: 'Review the requested pull request.',
    timestamp: new Date(),
    metadata: {
      tools: [
        {
          id: 'scope-tool',
          toolCallId,
          name,
          status: 'awaiting_approval',
          requiresApproval: true,
          parameters: { pull_number: 7 },
          approvalReview: { riskTier: 'low', destructive: false, scopes },
        },
      ],
      ...(canonical ? { agentActivity: activity } : {}),
    },
  };
}

const MORE = { name: APPROVAL_MORE_ANSWERS_LABEL };

function choose(answer: string) {
  fireEvent.keyDown(screen.getByRole('button', MORE), { key: 'Enter' });
  fireEvent.click(screen.getByRole('menuitem', { name: answer }));
}

beforeEach(() => {
  vi.clearAllMocks();
  liveness.live = true;
  liveness.unsent = false;
  useChatToolAllowanceStore.setState({ allowedByConversation: {} });
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('Unexpected network call')));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

for (const canonical of [false, true]) {
  describe(canonical ? 'canonical activity approval' : 'legacy tool timeline approval', () => {
    it('uses the server scopes once, without replaying a browser-local chat allowance', () => {
      useChatToolAllowanceStore.getState().allowForChat(conversationId, name);
      render(
        <ToolApprovalProvider value={resolve}>
          <MessageBubble message={message(canonical, ['once'])} />
        </ToolApprovalProvider>,
      );
      const groups = screen.getAllByRole('group', { name: /Decision for/ });
      expect(groups).toHaveLength(1);
      const group = within(groups[0]!);
      expect(group.queryByRole('button', MORE)).toBeNull();
      expect(resolve).not.toHaveBeenCalled();
      expect(screen.queryByRole('group', { name: /Remember permission/ })).toBeNull();
      fireEvent.click(group.getByRole('button', { name: 'Allow' }));
      expect(resolve).toHaveBeenCalledExactlyOnceWith('scope-message', toolCallId, 'approved');
    });

    it('refreshes a narrowed server review without retaining stale scope controls', () => {
      const original = message(canonical, ['once', 'session', 'always']);
      const rendered = render(
        <ToolApprovalProvider value={resolve}>
          <MessageBubble message={original} />
        </ToolApprovalProvider>,
      );
      expect(screen.getByRole('button', MORE)).toBeInTheDocument();
      rendered.rerender(
        <ToolApprovalProvider value={resolve}>
          <MessageBubble
            message={{
              ...original,
              metadata: {
                ...original.metadata,
                tools: original.metadata!.tools!.map((tool) => ({
                  ...tool,
                  approvalReview: { riskTier: 'low', destructive: false, scopes: ['once'] },
                })),
              },
            }}
          />
        </ToolApprovalProvider>,
      );
      expect(screen.queryByRole('button', MORE)).toBeNull();
      expect(resolve).not.toHaveBeenCalled();
    });

    it('sends a scoped decision to the current resolver without writing a second local permission', () => {
      render(
        <ToolApprovalProvider value={resolve}>
          <MessageBubble message={message(canonical, ['once', 'session'])} />
        </ToolApprovalProvider>,
      );
      choose('Allow for this chat');
      expect(resolve).toHaveBeenCalledExactlyOnceWith(
        'scope-message',
        toolCallId,
        'approved-for-session',
      );
      expect(useChatToolAllowanceStore.getState().allowedByConversation).toEqual({});
    });
  });
}

it('denies or always allows the tool from the public chat', () => {
  const denied = render(
    <ToolApprovalProvider value={resolve}>
      <MessageBubble message={message(true, ['once', 'session', 'always'])} />
    </ToolApprovalProvider>,
  );
  const deniedGroup = within(screen.getByRole('group', { name: /Decision for/ }));
  expect(deniedGroup.getByRole('button', { name: 'Allow' })).toBeEnabled();
  fireEvent.click(deniedGroup.getByRole('button', { name: 'Deny' }));
  expect(resolve).toHaveBeenCalledExactlyOnceWith('scope-message', toolCallId, 'rejected');
  denied.unmount();
  resolve.mockClear();

  render(
    <ToolApprovalProvider value={resolve}>
      <MessageBubble message={message(true, ['once', 'session', 'always'])} />
    </ToolApprovalProvider>,
  );
  choose('Always allow');
  expect(resolve).toHaveBeenCalledExactlyOnceWith('scope-message', toolCallId, 'approved-always');
});

it('keeps a decided server review disabled while canonical activity catches up', () => {
  const original = message(true, ['once', 'session']);
  render(
    <ToolApprovalProvider value={resolve}>
      <MessageBubble
        message={{
          ...original,
          metadata: {
            ...original.metadata,
            tools: original.metadata!.tools!.map((tool) => ({
              ...tool,
              approved: true,
              status: 'running',
            })),
          },
        }}
      />
    </ToolApprovalProvider>,
  );
  const group = within(screen.getByRole('group', { name: /Decision for/ }));
  expect(group.getByRole('button', { name: 'Allow' })).toBeDisabled();
  expect(group.getByRole('button', MORE)).toBeDisabled();
  expect(resolve).not.toHaveBeenCalled();
});

for (const canonical of [false, true]) {
  it(`keeps explicit Resend recovery for an expired ${canonical ? 'canonical' : 'legacy'} approval`, () => {
    liveness.live = false;
    const onRegenerate = vi.fn();
    render(
      <ToolApprovalProvider value={resolve}>
        <MessageBubble message={message(canonical, ['once'])} onRegenerate={onRegenerate} />
      </ToolApprovalProvider>,
    );

    expect(screen.getByText('This request expired. Ask again to run it.')).toBeInTheDocument();
    expect(screen.queryByText(/Waiting for approval\. This response is partial/)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Regenerate response' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Resend' }));
    expect(onRegenerate).toHaveBeenCalledExactlyOnceWith('scope-message');
    expect(resolve).not.toHaveBeenCalled();
  });
}

function dock(resume: ApprovalDock['resume'] = null): ApprovalDock {
  return {
    holds: (messageId, callId) => messageId === 'scope-message' && callId === toolCallId,
    holdsTurn: (messageId) => messageId === 'scope-message',
    shownKey: resume ? null : `scope-message:${toolCallId}`,
    resume,
  };
}

for (const canonical of [false, true]) {
  describe(`a request asked at the message box, ${canonical ? 'canonical' : 'legacy'}`, () => {
    it('leaves one line in the transcript and no second set of answers', () => {
      render(
        <ApprovalDockProvider value={dock()}>
          <ToolApprovalProvider value={resolve}>
            <MessageBubble message={message(canonical, ['once', 'session'])} />
          </ToolApprovalProvider>
        </ApprovalDockProvider>,
      );
      expect(screen.queryByRole('button', { name: 'Allow' })).toBeNull();
      expect(screen.queryByRole('group', { name: /Decision for/ })).toBeNull();
      expect(screen.queryByText('Waiting for your answer')).toBeNull();
      expect(screen.queryByText(/This response is partial/)).toBeNull();
      expect(screen.queryByRole('button', { name: /^Copy/ })).toBeNull();
      const line = screen.getByRole('button', {
        name: canonical ? /agent activity: Needs approval/ : 'Toggle tool timeline',
      });
      expect(line).toHaveTextContent(/approval/i);
      fireEvent.click(line);
      expect(screen.getByText('Waiting for your answer')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Allow' })).toBeNull();
    });

    it('leaves an answer that was not sent to the question, and says it once that is set aside', () => {
      liveness.unsent = true;
      const bubble = (held: ApprovalDock) => (
        <ApprovalDockProvider value={held}>
          <ToolApprovalProvider value={resolve}>
            <MessageBubble message={message(canonical, ['once'])} />
          </ToolApprovalProvider>
        </ApprovalDockProvider>
      );
      const view = render(bubble(dock()));
      expect(screen.queryByText('Your answer was not sent. Try again.')).toBeNull();
      view.rerender(bubble(dock(vi.fn())));
      expect(screen.getByText('Your answer was not sent. Try again.')).toBeInTheDocument();
    });

    it('offers the way back to a question that was set aside', () => {
      const resume = vi.fn();
      render(
        <ApprovalDockProvider value={dock(resume)}>
          <ToolApprovalProvider value={resolve}>
            <MessageBubble message={message(canonical, ['once'])} />
          </ToolApprovalProvider>
        </ApprovalDockProvider>,
      );
      fireEvent.click(screen.getByRole('button', { name: 'Answer' }));
      expect(resume).toHaveBeenCalledTimes(1);
      expect(screen.getByRole('button', { name: /^Copy/ })).toBeInTheDocument();
      expect(resolve).not.toHaveBeenCalled();
    });
  });
}

it('offers one way to try a failed answer again', () => {
  const failed = {
    id: 'failed-message',
    sessionId: conversationId,
    role: 'assistant' as const,
    content: 'Half an answer.',
    timestamp: new Date(),
    metadata: {},
  };
  const { rerender } = render(
    <MessageBubble message={failed} onRegenerate={vi.fn()} isLatestTurn />,
  );
  expect(screen.getByRole('button', { name: 'Regenerate response' })).toBeInTheDocument();
  rerender(
    <MessageBubble
      message={failed}
      onRegenerate={vi.fn()}
      isLatestTurn
      turnFailureReason="The model did not answer."
      turnFailureActions={<button type="button">Retry</button>}
    />,
  );
  expect(screen.queryByRole('button', { name: 'Regenerate response' })).toBeNull();
});
