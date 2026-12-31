import { APPROVAL_MORE_ANSWERS_LABEL } from '@agiworkforce/ui';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Message } from '@shared/stores/web-chat-store';
import { useChatToolAllowanceStore } from '../../stores/chat-tool-allowance-store';
import { useApprovalDockState } from './ApprovalDock';
import { APPROVAL_SETTLE_MS } from './DockedApproval';

type UsechatstreamModule = typeof import('@/lib/hooks/useChatStream');
const turn = vi.hoisted(() => ({ live: true, unsent: false }));

vi.mock('@/lib/hooks/useChatStream', async (importOriginal) => ({
  ...(await importOriginal<UsechatstreamModule>()),
  isApprovalTurnLive: () => turn.live,
  isPausedAnswerUnsent: () => turn.unsent,
}));

type Tool = NonNullable<NonNullable<Message['metadata']>['tools']>[number];
const CHAT = 'chat-1';
const onResolve = vi.fn().mockResolvedValue(undefined);

function tool(id: string, extra: Partial<Tool> = {}): Tool {
  return {
    id,
    toolCallId: id,
    name: 'mcp__gmail__send_email',
    status: 'awaiting_approval',
    requiresApproval: true,
    parameters: { to: `${id}@example.com` },
    approvalReview: { riskTier: 'medium', destructive: false, scopes: ['once'] },
    ...extra,
  } as Tool;
}

function thread(tools: Tool[], metadata: Message['metadata'] = {}): Message[] {
  return [
    { id: 'u1', role: 'user', content: 'Tell Lena.', createdAt: '2026-12-26T10:00:00Z' },
    {
      id: 'a1',
      role: 'assistant',
      content: 'I would like to tell her.',
      createdAt: '2026-12-26T10:00:01Z',
      metadata: { ...metadata, tools },
    },
  ];
}

function Harness({ messages }: { messages: Message[] }) {
  const { dock, question } = useApprovalDockState({ messages, conversationId: CHAT, onResolve });
  return (
    <>
      <output>{`${dock.shownKey ?? 'none'} ${dock.holdsTurn('a1')}`}</output>
      {dock.resume ? (
        <button type="button" onClick={dock.resume}>
          back
        </button>
      ) : null}
      {question}
    </>
  );
}

const state = () => screen.getByRole('status').textContent;
const settle = () => act(() => vi.advanceTimersByTime(APPROVAL_SETTLE_MS));

function more(name: string) {
  fireEvent.keyDown(screen.getByRole('button', { name: APPROVAL_MORE_ANSWERS_LABEL }), {
    key: 'Enter',
  });
  fireEvent.click(screen.getByRole('menuitem', { name }));
}

beforeEach(() => {
  vi.useFakeTimers();
  turn.live = true;
  turn.unsent = false;
  onResolve.mockClear();
  useChatToolAllowanceStore.setState({ allowedByConversation: {} });
});
afterEach(() => vi.useRealTimers());

describe('the questions of a chat, asked at the message box', () => {
  it('asks the waiting request and sends the answer for that call', () => {
    render(<Harness messages={thread([tool('call_1')])} />);
    expect(state()).toBe('a1:call_1 true');
    expect(screen.getByText('call_1@example.com')).toBeInTheDocument();
    expect(screen.queryByText(/^Question/)).toBeNull();
    settle();
    fireEvent.click(screen.getByRole('button', { name: 'Deny' }));
    expect(onResolve).toHaveBeenCalledExactlyOnceWith('a1', 'call_1', 'rejected');
  });

  it('asks several one after the other and says which one this is', () => {
    const { rerender } = render(<Harness messages={thread([tool('call_1'), tool('call_2')])} />);
    expect(screen.getByText('Question 1 of 2')).toBeInTheDocument();
    expect(screen.queryByText('call_2@example.com')).toBeNull();
    rerender(
      <Harness
        messages={thread([tool('call_1', { approved: true }), tool('call_2')], {
          cloudApproval: {
            schemaVersion: 1,
            runId: 'run_1',
            calls: [
              {
                toolCallId: 'call_1',
                name: 'mcp__gmail__send_email',
                approvalDecision: 'approved',
              },
              {
                toolCallId: 'call_2',
                name: 'mcp__gmail__send_email',
                input: '{"to":"call_2@example.com"}',
              },
            ],
          },
        })}
      />,
    );
    expect(screen.getByText('Question 2 of 2')).toBeInTheDocument();
    expect(screen.getByText('call_2@example.com')).toBeInTheDocument();
  });

  it('goes away when the answer came from the approvals list, another window or a phone', () => {
    const { rerender } = render(<Harness messages={thread([tool('call_1')])} />);
    expect(screen.getByRole('button', { name: 'Allow' })).toBeInTheDocument();
    rerender(
      <Harness
        messages={thread([tool('call_1', { status: 'running', requiresApproval: false })])}
      />,
    );
    expect(state()).toBe('none false');
    expect(screen.queryByRole('button', { name: 'Allow' })).toBeNull();
  });

  it('asks nothing for a request that can no longer be answered', () => {
    turn.live = false;
    render(<Harness messages={thread([tool('call_1')])} />);
    expect(state()).toBe('none false');
    expect(screen.queryByRole('button', { name: 'Allow' })).toBeNull();
  });

  it('gives the message box back on request, and the question again', () => {
    render(<Harness messages={thread([tool('call_1')])} />);
    settle();
    more('Say what to change');
    expect(state()).toBe('none true');
    expect(screen.queryByRole('button', { name: 'Allow' })).toBeNull();
    expect(onResolve).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'back' }));
    expect(state()).toBe('a1:call_1 true');
  });

  it('says that an answer did not arrive', () => {
    turn.unsent = true;
    render(<Harness messages={thread([tool('call_1')])} />);
    expect(screen.getByRole('alert')).toHaveTextContent('Your answer was not sent. Try again.');
  });

  it('still allows a call without a review for the whole chat, unless it needs care', () => {
    const waiting = thread([tool('call_1', { approvalReview: undefined })]);
    const { unmount } = render(<Harness messages={waiting} />);
    settle();
    more('Allow in this chat');
    expect(useChatToolAllowanceStore.getState().allowedByConversation[CHAT]).toEqual([
      'mcp__gmail__send_email',
    ]);
    expect(onResolve).toHaveBeenCalledExactlyOnceWith('a1', 'call_1', 'approved');
    unmount();

    waiting[1]!.metadata!.agentActivity = {
      entries: [
        { kind: 'tool', id: 't', toolCallId: 'call_1', approval: { id: 'x', riskLevel: 'high' } },
      ],
    } as never;
    render(<Harness messages={waiting} />);
    settle();
    fireEvent.keyDown(screen.getByRole('button', { name: APPROVAL_MORE_ANSWERS_LABEL }), {
      key: 'Enter',
    });
    expect(screen.queryByRole('menuitem', { name: 'Allow in this chat' })).toBeNull();
    expect(
      screen.getByText(
        /This could send private data from this chat outside AGI\. Check where it goes first\./,
      ),
    ).toBeInTheDocument();
  });
});
