import { describe, expect, it, vi, beforeEach } from 'vitest';
import { act, render } from '@testing-library/react';
import type { ChatMessage } from '@agiworkforce/unified-chat';
import { ApprovalDockProvider } from '../approvals/ApprovalDock';
import { ChatMessageList } from './ChatMessageList';

const scrollToRow = vi.fn();

type UseTtsModule = typeof import('@/lib/hooks/useTTS');
type MessageBubbleModule = typeof import('./MessageBubble');

vi.mock('react-window', () => ({
  useDynamicRowHeight: () => ({
    getAverageRowHeight: () => 160,
    getRowHeight: () => 160,
    setRowHeight: () => {},
    observeRowElements: () => () => {},
  }),
  List: ({
    rowComponent: Row,
    rowCount,
    rowProps,
    listRef,
  }: {
    rowComponent: React.ComponentType<Record<string, unknown>>;
    rowCount: number;
    rowProps: Record<string, unknown>;
    listRef?: { current: unknown };
  }) => {
    if (listRef) {
      listRef.current = {
        element: { scrollTop: 0, scrollHeight: 900, clientHeight: 600 },
        scrollToRow,
      };
    }
    return (
      <div>
        {Array.from({ length: rowCount }, (_, index) => (
          <Row key={index} index={index} style={{}} ariaAttributes={{}} {...rowProps} />
        ))}
      </div>
    );
  },
}));

vi.mock('framer-motion', () => ({
  motion: { div: 'div', button: 'button' },
  AnimatePresence: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  useReducedMotion: () => true,
}));

vi.mock('@/lib/hooks/useTTS', async (importOriginal) => ({
  ...(await importOriginal<UseTtsModule>()),
  useTTS: () => ({ isSpeaking: false, isSupported: false, speak: vi.fn(), stop: vi.fn() }),
}));

vi.mock('./MessageBubble', async (importOriginal) => ({
  ...(await importOriginal<MessageBubbleModule>()),
  MessageBubble: ({ message }: { message: { id: string; content: string } }) => (
    <div>{message.content}</div>
  ),
}));

vi.mock('./TypingIndicator', () => ({
  TypingIndicator: () => <div />,
}));

function userMessage(id: string, content: string): ChatMessage {
  return { id, role: 'user', content, createdAt: new Date() } as unknown as ChatMessage;
}

function streamingAnswer(id: string, content: string): ChatMessage {
  return {
    id,
    role: 'assistant',
    content,
    isStreaming: true,
    createdAt: new Date(),
  } as unknown as ChatMessage;
}

describe('the first question of a new chat', () => {
  beforeEach(() => scrollToRow.mockClear());

  it('is pinned to the top of the transcript while its answer is generated', () => {
    render(
      <ChatMessageList
        messages={[userMessage('u1', 'Our test parcel code is VELA-74.')]}
        conversationId="new-chat"
        isLoading
      />,
    );

    expect(scrollToRow).toHaveBeenCalledWith({ align: 'start', behavior: 'auto', index: 0 });
    expect(scrollToRow).toHaveBeenLastCalledWith({ align: 'start', behavior: 'auto', index: 0 });
  });

  it('is not pinned when a short chat is reopened with nothing generating', () => {
    render(
      <ChatMessageList
        messages={[userMessage('u1', 'Our test parcel code is VELA-74.')]}
        conversationId="old-chat"
      />,
    );

    expect(scrollToRow).not.toHaveBeenCalledWith(expect.objectContaining({ align: 'start' }));
  });

  it('stays pinned when the chat trades its local id for the server id mid-answer', () => {
    const question = userMessage('u1', 'Give me a shopping list grouped by aisle.');
    const view = render(
      <ChatMessageList
        messages={[question, streamingAnswer('a1', 'Produce')]}
        conversationId="local-cb445e5a"
        isConversationStreaming
      />,
    );
    expect(scrollToRow).toHaveBeenLastCalledWith({ align: 'start', behavior: 'auto', index: 0 });
    scrollToRow.mockClear();
    act(() => {
      view.rerender(
        <ChatMessageList
          messages={[question, streamingAnswer('a1', 'Produce')]}
          conversationId="4a80c98b-server"
          isConversationStreaming
        />,
      );
    });
    act(() => {
      view.rerender(
        <ChatMessageList
          messages={[question, streamingAnswer('a1', 'Produce\n- Onions\n- Garlic\n- Spinach')]}
          conversationId="4a80c98b-server"
          isConversationStreaming
        />,
      );
    });

    expect(scrollToRow).not.toHaveBeenCalledWith(expect.objectContaining({ align: 'end' }));
  });
});

describe('a permission question at the message box', () => {
  beforeEach(() => scrollToRow.mockClear());

  it('lets go of the pinned question, so the lines above the box say why AGI asks', () => {
    const messages = [
      userMessage('u1', 'Round the prices and tell Lena.'),
      streamingAnswer('a1', 'I would like to tell her.'),
    ];
    const list = (shownKey: string | null) => (
      <ApprovalDockProvider
        value={{ holds: () => true, holdsTurn: () => true, shownKey, resume: null }}
      >
        <ChatMessageList messages={messages} conversationId="chat" isConversationStreaming />
      </ApprovalDockProvider>
    );
    vi.useFakeTimers();
    const view = render(list(null));
    act(() => vi.runOnlyPendingTimers());
    scrollToRow.mockClear();
    view.rerender(list('a1:call_1'));
    act(() => vi.runOnlyPendingTimers());
    vi.useRealTimers();
    expect(scrollToRow).toHaveBeenCalledWith(expect.objectContaining({ align: 'end' }));
  });
});
