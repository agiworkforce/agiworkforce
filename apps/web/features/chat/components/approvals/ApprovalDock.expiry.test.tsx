import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useChatStore, type Message } from '@shared/stores/web-chat-store';
import { __resetPendingTurnsForTests } from '@/lib/hooks/useChatStream';
import { useApprovalDockState } from './ApprovalDock';
import { ApprovalInbox } from './ApprovalInbox';

const CHAT = '00000000-0000-4000-8000-000000000931';

function request(id: string, expiresAt: string): Message {
  return {
    id,
    role: 'assistant',
    content: 'I would like to tell her.',
    createdAt: '2026-12-26T10:00:01.000Z',
    metadata: {
      cloudAgentRun: { runId: '55555555-5555-4555-8555-555555555555' },
      tools: [
        {
          id: 'call_1',
          toolCallId: 'call_1',
          name: 'mcp__gmail__send_email',
          status: 'awaiting_approval',
          requiresApproval: true,
          parameters: { to: 'lena@example.com' },
          approvalReview: { riskTier: 'medium', destructive: false, scopes: ['once'] },
          approvalRequest: { reason: 'approval_level', expiresAt },
        },
      ],
    } as unknown as Message['metadata'],
  };
}

function Page() {
  const messages = useChatStore((state) => state.messages);
  const { question, waiting } = useApprovalDockState({
    messages,
    conversationId: CHAT,
    onResolve: vi.fn(),
  });
  return (
    <>
      <output>{waiting ? 'Needs you' : 'nothing asked'}</output>
      <ApprovalInbox messages={messages} onResolve={vi.fn()} />
      {question}
    </>
  );
}

function open(messages: Message[]) {
  act(() => useChatStore.getState().setActiveConversationWithMessages(CHAT, messages));
}

const state = () => screen.getByRole('status').textContent;

beforeEach(() => {
  vi.useFakeTimers({ now: Date.parse('2026-12-26T10:00:00.000Z') });
  useChatStore.getState().reset();
  __resetPendingTurnsForTests();
});
afterEach(() => vi.useRealTimers());

describe('a request whose time runs out', () => {
  it('leaves the message box at that moment, and nothing asks for attention any more', () => {
    render(<Page />);
    open([request('a1', '2026-12-26T10:01:00.000Z')]);
    expect(state()).toBe('Needs you');
    expect(screen.getByRole('button', { name: 'Allow' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Approvals 1' })).toBeInTheDocument();

    act(() => vi.advanceTimersByTime(60_000));
    expect(state()).toBe('nothing asked');
    expect(screen.queryByRole('button', { name: 'Allow' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Approvals' }));
    expect(screen.getByText('No tools are waiting for a decision.')).toBeInTheDocument();
    expect(screen.getByText('This request expired. Ask again to run it.')).toBeInTheDocument();
  });

  it('never takes the box when it was over before it arrived', () => {
    render(<Page />);
    open([request('a1', '2026-12-26T09:59:00.000Z')]);
    expect(state()).toBe('nothing asked');
    expect(screen.queryByRole('button', { name: 'Allow' })).toBeNull();
  });
});

describe('a request a newer message left behind', () => {
  it('is no longer counted', () => {
    render(<Page />);
    open([
      request('a1', '2026-12-26T11:00:00.000Z'),
      { id: 'u2', role: 'user', content: 'Also March.', createdAt: '2026-12-26T10:00:30.000Z' },
      { id: 'a2', role: 'assistant', content: 'Fine.', createdAt: '2026-12-26T10:00:31.000Z' },
    ]);
    expect(state()).toBe('nothing asked');
    expect(screen.getByRole('button', { name: 'Approvals' })).toBeInTheDocument();
  });
});
