import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import type { ChatMessage } from '@agiworkforce/unified-chat';
import { ChatMessageList } from './ChatMessageList';
type TtsModule = typeof import('@/lib/hooks/useTTS');
type MessageBubbleModule = typeof import('./MessageBubble');

const mockDynamicRowHeightKeys: Array<string | number | undefined> = [];
const mockSetRowHeightCalls: Array<{ index: number; size: number }> = [];

/**
 * A stable stand-in for react-window's measurement cache. The real one lives
 * behind a `key` that empties it, so these two collections are the only way to
 * see what this component asks it to forget.
 */
const mockRowHeightApi = {
  getAverageRowHeight: () => 160,
  getRowHeight: () => 160,
  setRowHeight: (index: number, size: number) => {
    mockSetRowHeightCalls.push({ index, size });
  },
  observeRowElements: () => () => {},
};

vi.mock('react-window', () => ({
  useDynamicRowHeight: ({ key }: { defaultRowHeight: number; key?: string | number }) => {
    mockDynamicRowHeightKeys.push(key);
    return mockRowHeightApi;
  },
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
    if (listRef) listRef.current = { element: null, scrollToRow: () => {} };
    return (
      <div data-testid="virtual-list">
        {Array.from({ length: rowCount }, (_, index) => (
          <Row key={index} index={index} style={{}} ariaAttributes={{}} {...rowProps} />
        ))}
      </div>
    );
  },
}));

vi.mock('framer-motion', () => ({
  motion: { div: 'div' },
  AnimatePresence: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  useReducedMotion: () => true,
}));

vi.mock('@/lib/hooks/useTTS', async (importOriginal) => ({
  ...(await importOriginal<TtsModule>()),
  useTTS: () => ({ isSpeaking: false, isSupported: false, speak: vi.fn(), stop: vi.fn() }),
}));

vi.mock('./MessageBubble', async (importOriginal) => ({
  ...(await importOriginal<MessageBubbleModule>()),
  MessageBubble: ({ message }: { message: { id: string; content: string } }) => (
    <div data-testid={`bubble-${message.id}`}>{message.content}</div>
  ),
}));

vi.mock('./TypingIndicator', () => ({
  TypingIndicator: () => <div data-testid="typing-indicator" />,
}));

const BASE_TIME = Date.parse('2026-09-01T10:00:00.000Z');

function chatMessage(id: string, content: string, role: 'user' | 'assistant'): ChatMessage {
  return {
    id,
    role,
    content,
    createdAt: new Date(BASE_TIME),
  } as unknown as ChatMessage;
}

const FIRST_TURN = [chatMessage('u1', 'hello', 'user'), chatMessage('a1', 'hi', 'assistant')];

describe('ChatMessageList when the first message gets its saved conversation id', () => {
  beforeEach(() => {
    mockDynamicRowHeightKeys.length = 0;
    mockSetRowHeightCalls.length = 0;
  });

  it('keeps the list and its rows as the same nodes', () => {
    const { rerender } = render(
      <ChatMessageList messages={FIRST_TURN} conversationId="client-id" activeLeafId="a1" />,
    );
    const list = screen.getByTestId('chat-message-list');
    const userRow = screen.getByTestId('bubble-u1');
    const assistantRow = screen.getByTestId('bubble-a1');

    rerender(<ChatMessageList messages={FIRST_TURN} conversationId="saved-id" activeLeafId="a1" />);

    expect(screen.getByTestId('chat-message-list')).toBe(list);
    expect(screen.getByTestId('bubble-u1')).toBe(userRow);
    expect(screen.getByTestId('bubble-a1')).toBe(assistantRow);
  });

  it('keeps the measured row heights, so no row falls back to the default estimate', () => {
    const { rerender } = render(
      <ChatMessageList messages={FIRST_TURN} conversationId="client-id" activeLeafId="a1" />,
    );

    rerender(<ChatMessageList messages={FIRST_TURN} conversationId="saved-id" activeLeafId="a1" />);

    expect(new Set(mockDynamicRowHeightKeys)).toEqual(new Set(['client-id']));
    expect(mockSetRowHeightCalls).toEqual([]);
  });

  it('still forgets everything when a different conversation is opened', () => {
    const { rerender } = render(
      <ChatMessageList messages={FIRST_TURN} conversationId="client-id" activeLeafId="a1" />,
    );

    rerender(
      <ChatMessageList
        messages={[chatMessage('x1', 'elsewhere', 'user')]}
        conversationId="other-id"
        activeLeafId="x1"
      />,
    );

    expect(new Set(mockDynamicRowHeightKeys)).toEqual(new Set(['client-id', 'other-id']));
  });
});
