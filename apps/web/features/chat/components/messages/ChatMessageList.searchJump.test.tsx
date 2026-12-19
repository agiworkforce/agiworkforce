import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render } from '@testing-library/react';
import type { ChatMessage } from '@agiworkforce/unified-chat';
import { ChatMessageList } from './ChatMessageList';
type TtsModule = typeof import('@/lib/hooks/useTTS');
type MessageBubbleModule = typeof import('./MessageBubble');

const mockScrollToRow = vi.fn();
const mockListElement = document.createElement('div');

vi.mock('react-window', () => ({
  useDynamicRowHeight: () => ({
    getAverageRowHeight: () => 160,
    getRowHeight: () => 160,
    setRowHeight: () => {},
    observeRowElements: () => () => {},
  }),
  List: ({ listRef }: { listRef?: { current: unknown } }) => {
    if (listRef) listRef.current = { element: mockListElement, scrollToRow: mockScrollToRow };
    return <div data-testid="virtual-list" />;
  },
}));

vi.mock('framer-motion', () => ({
  motion: { div: 'div', button: 'button' },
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

function chatMessage(id: string, role: 'user' | 'assistant'): ChatMessage {
  return { id, role, content: id, createdAt: new Date(BASE_TIME) } as unknown as ChatMessage;
}

const LONG_TRANSCRIPT = Array.from({ length: 40 }, (_, index) =>
  chatMessage(`m${index}`, index % 2 === 0 ? 'user' : 'assistant'),
);

describe('ChatMessageList jump to a message opened from search', () => {
  beforeEach(() => {
    mockScrollToRow.mockClear();
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame'] });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('scrolls the virtualised list to the row that holds an older message', () => {
    render(
      <ChatMessageList
        messages={LONG_TRANSCRIPT}
        conversationId="c1"
        activeLeafId="m39"
        jumpToMessageId="m4"
      />,
    );
    act(() => {
      vi.advanceTimersToNextFrame();
      vi.advanceTimersToNextFrame();
    });

    const jumps = mockScrollToRow.mock.calls.filter(([options]) => options.align === 'center');
    expect(jumps.length).toBeGreaterThan(0);
    for (const [options] of jumps)
      expect(options).toEqual({ align: 'center', behavior: 'auto', index: 4 });
    const lastCall = mockScrollToRow.mock.calls.at(-1)?.[0];
    expect(lastCall).toEqual({ align: 'center', behavior: 'auto', index: 4 });
  });

  it('jumps once, so later renders do not pull the reader back', () => {
    const { rerender } = render(
      <ChatMessageList
        messages={LONG_TRANSCRIPT}
        conversationId="c1"
        activeLeafId="m39"
        jumpToMessageId="m4"
      />,
    );
    act(() => {
      vi.advanceTimersToNextFrame();
    });
    mockScrollToRow.mockClear();

    rerender(
      <ChatMessageList
        messages={[...LONG_TRANSCRIPT]}
        conversationId="c1"
        activeLeafId="m39"
        jumpToMessageId="m4"
      />,
    );
    act(() => {
      vi.advanceTimersToNextFrame();
    });

    expect(mockScrollToRow.mock.calls.filter(([options]) => options.align === 'center')).toEqual(
      [],
    );
  });
});
