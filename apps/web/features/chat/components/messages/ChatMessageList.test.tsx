import { afterEach, describe, it, expect, vi, beforeEach } from 'vitest';
import type React from 'react';
import { render, screen, fireEvent, act, waitFor, within } from '@testing-library/react';
import { ChatMessageList, groupMessages, patchMessageGroups } from './ChatMessageList';
import type { ChatMessage } from '@agiworkforce/unified-chat';
import { Dialog, DialogContent, DialogTitle } from '@agiworkforce/ui';
import {
  getSelectableModels,
  SAFETY_DECLINED_ANSWER,
  SAFETY_STOPPED_NOTE,
} from '@agiworkforce/types';
import type { Message as StoreMessage } from '@shared/stores/web-chat-store';
import { toChatMessage } from '../../pages/WebChatPage';
import { LOCAL_MODEL_SERVERS, localModelId } from '@agiworkforce/local-runtime-contract';
import { pickStandardModel } from '@/features/chat/lib/eligible-model';
import { FOLLOW_UP_SUGGESTIONS_IDLE_DELAY_MS } from '@agiworkforce/unified-chat/follow-ups';

const ttsMock = vi.hoisted(() => {
  const state = { isSpeaking: false };
  const callbacks = new Map<string, (id: string, content: string) => void>();
  const speak = vi.fn((_text: string, _options?: { canSpeak?: () => boolean }) => {
    state.isSpeaking = true;
  });
  const stop = vi.fn(() => {
    state.isSpeaking = false;
  });
  return { state, speak, stop, callbacks };
});

const DEFAULT_INNER_HEIGHT = window.innerHeight;

class FakeVisualViewport extends EventTarget {
  height = 844;
  offsetTop = 0;

  cover(keyboardHeight: number) {
    this.height = 844 - keyboardHeight;
    this.dispatchEvent(new Event('resize'));
  }
}

beforeEach(() => {
  window.HTMLElement.prototype.scrollTo = vi.fn(function (
    this: HTMLElement,
    options?: ScrollToOptions | number,
    y?: number,
  ) {
    const top = typeof options === 'number' ? (y ?? 0) : (options?.top ?? 0);
    Object.defineProperty(this, 'scrollTop', {
      configurable: true,
      writable: true,
      value: top,
    });
    this.dispatchEvent(new Event('scroll'));
  });
  ttsMock.state.isSpeaking = false;
  ttsMock.speak.mockClear();
  ttsMock.stop.mockClear();
});

afterEach(() => {
  vi.useRealTimers();
  Object.defineProperty(window, 'visualViewport', { value: undefined, configurable: true });
  Object.defineProperty(window, 'innerHeight', {
    value: DEFAULT_INNER_HEIGHT,
    configurable: true,
  });
});

vi.mock('framer-motion', () => ({
  motion: {
    div: ({ children, ...props }: React.HTMLAttributes<HTMLDivElement>) => (
      <div {...props}>{children}</div>
    ),
    button: ({ children, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement>) => (
      <button {...props}>{children}</button>
    ),
  },
  AnimatePresence: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  useReducedMotion: () => false,
}));

vi.mock('@/lib/hooks/useTTS', () => ({
  useTTS: () => ({
    isSpeaking: ttsMock.state.isSpeaking,
    isSupported: true,
    speak: ttsMock.speak,
    stop: ttsMock.stop,
  }),
}));

vi.mock('./MessageBubble', () => ({
  MessageInlineEditProvider: ({ children }: { children: React.ReactNode }) => children,
  MessageBubble: ({
    message,
    onRegenerate,
    onDelete,
    onReadAloud,
    isReadingAloud,
    isReadAloudSupported,
    onBranch,
    isBranching,
    branchNavigation,
    isLatestTurn,
    turnFailureReason,
    turnFailureActions,
  }: {
    message: {
      id: string;
      role: string;
      content: string;
      isStreaming?: boolean;
      attachments?: Array<{ name: string }>;
    };
    isLatestTurn?: boolean;
    turnFailureReason?: string;
    turnFailureActions?: React.ReactNode;
    onRegenerate?: () => void;
    onDelete?: () => void;
    onReadAloud?: (messageId: string, content: string) => void;
    isReadingAloud?: boolean;
    isReadAloudSupported?: boolean;
    onBranch?: () => void;
    isBranching?: boolean;
    branchNavigation?: {
      branches: Array<{ id: string }>;
      activeBranchId: string;
      onSwitch: (conversationId: string) => void;
    };
  }) => (
    <div
      ref={() => {
        if (onReadAloud) ttsMock.callbacks.set(message.id, onReadAloud);
      }}
      data-testid={`bubble-${message.id}`}
      data-role={message.role}
      data-latest-turn={isLatestTurn ? 'true' : undefined}
      data-attachments={message.attachments?.map((attachment) => attachment.name).join(',')}
    >
      <span>{message.isStreaming && !message.content ? 'Thinking...' : message.content}</span>
      {turnFailureReason && (
        <div role="alert" data-testid="turn-failure-row">
          <span>{`Response failed: ${turnFailureReason}`}</span>
          {turnFailureActions}
        </div>
      )}
      <div data-testid="message-action-row" />
      {onRegenerate && (
        <button onClick={onRegenerate} aria-label="regenerate">
          regenerate
        </button>
      )}
      {onDelete && (
        <button onClick={onDelete} aria-label="delete">
          delete
        </button>
      )}
      {message.role === 'assistant' && isReadAloudSupported && onReadAloud && (
        <button
          onClick={() => onReadAloud(message.id, message.content)}
          aria-label={isReadingAloud ? `stop-${message.id}` : `read-${message.id}`}
        >
          {isReadingAloud ? 'stop' : 'read'}
        </button>
      )}
      {onBranch && (
        <button onClick={onBranch} disabled={isBranching} aria-label={`branch-${message.id}`}>
          branch
        </button>
      )}
      {branchNavigation && (
        <>
          <span data-testid={`branch-count-${message.id}`}>{branchNavigation.branches.length}</span>
          <button
            onClick={() => branchNavigation.onSwitch(branchNavigation.branches[1]!.id)}
            aria-label={`switch-branch-${message.id}`}
          >
            switch branch
          </button>
        </>
      )}
    </div>
  ),
}));

vi.mock('./TypingIndicator', () => ({
  TypingIndicator: () => <div data-testid="typing-indicator">Typing...</div>,
}));

function makeMessage(
  overrides: Partial<ChatMessage> & Pick<ChatMessage, 'id' | 'role' | 'content'>,
): ChatMessage {
  return {
    id: overrides.id,
    conversationId: 'conv-1',
    role: overrides.role,
    content: overrides.content,
    createdAt: '2026-01-01T12:00:00.000Z',
    isStreaming: overrides.isStreaming ?? false,
    attachments: overrides.attachments,
    metadata: overrides.metadata,
  };
}

describe('groupMessages()', () => {
  it('returns empty array for empty input', () => {
    expect(groupMessages([])).toEqual([]);
  });

  it('puts a single message in its own group', () => {
    const msgs = [makeMessage({ id: '1', role: 'user', content: 'hi' })];
    const groups = groupMessages(msgs);
    expect(groups).toHaveLength(1);
    expect(groups[0]!.role).toBe('user');
    expect(groups[0]!.messages).toHaveLength(1);
    expect(groups[0]!.firstId).toBe('1');
  });

  it('groups consecutive messages from the same role', () => {
    const msgs = [
      makeMessage({ id: '1', role: 'user', content: 'msg 1' }),
      makeMessage({ id: '2', role: 'user', content: 'msg 2' }),
      makeMessage({ id: '3', role: 'assistant', content: 'reply' }),
    ];
    const groups = groupMessages(msgs);
    expect(groups).toHaveLength(2);
    expect(groups[0]!.role).toBe('user');
    expect(groups[0]!.messages).toHaveLength(2);
    expect(groups[1]!.role).toBe('assistant');
    expect(groups[1]!.messages).toHaveLength(1);
  });

  it('creates a new group when role alternates', () => {
    const msgs = [
      makeMessage({ id: '1', role: 'user', content: 'a' }),
      makeMessage({ id: '2', role: 'assistant', content: 'b' }),
      makeMessage({ id: '3', role: 'user', content: 'c' }),
      makeMessage({ id: '4', role: 'assistant', content: 'd' }),
    ];
    const groups = groupMessages(msgs);
    expect(groups).toHaveLength(4);
    expect(groups.map((g) => g.role)).toEqual(['user', 'assistant', 'user', 'assistant']);
  });

  it('treats consecutive same-role messages correctly regardless of count', () => {
    const msgs = [
      makeMessage({ id: '1', role: 'assistant', content: 'a' }),
      makeMessage({ id: '2', role: 'assistant', content: 'b' }),
      makeMessage({ id: '3', role: 'assistant', content: 'c' }),
    ];
    const groups = groupMessages(msgs);
    expect(groups).toHaveLength(1);
    expect(groups[0]!.messages).toHaveLength(3);
  });

  it('preserves firstId as the id of the first message in each group', () => {
    const msgs = [
      makeMessage({ id: 'first', role: 'user', content: 'a' }),
      makeMessage({ id: 'second', role: 'user', content: 'b' }),
    ];
    const groups = groupMessages(msgs);
    expect(groups[0]!.firstId).toBe('first');
  });

  it('rebuilds only the patched group in a 500-message transcript', () => {
    const messages = Array.from({ length: 500 }, (_, index) =>
      makeMessage({
        id: `message-${index}`,
        role: index % 2 === 0 ? 'user' : 'assistant',
        content: `content-${index}`,
      }),
    );
    const groups = groupMessages(messages);
    const nextMessages = messages.slice();
    nextMessages[499] = { ...messages[499]!, content: 'updated' };

    const nextGroups = patchMessageGroups(nextMessages, { previous: messages, index: 499 }, groups);

    expect(nextGroups).toHaveLength(500);
    expect(nextGroups[0]).toBe(groups[0]);
    expect(nextGroups[498]).toBe(groups[498]);
    expect(nextGroups[499]).not.toBe(groups[499]);
    expect(nextGroups[499]?.messages[0]?.content).toBe('updated');
  });
});

async function passFollowUpIdleDelay() {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(FOLLOW_UP_SUGGESTIONS_IDLE_DELAY_MS);
  });
}

describe('ChatMessageList rendering', () => {
  const messages = [
    makeMessage({ id: 'm1', role: 'user', content: 'Hello' }),
    makeMessage({ id: 'm2', role: 'assistant', content: 'Hi there' }),
  ];

  it('renders all messages', () => {
    render(<ChatMessageList messages={messages} />);
    expect(screen.getByTestId('bubble-m1')).toBeInTheDocument();
    expect(screen.getByTestId('bubble-m2')).toBeInTheDocument();
  });

  it('renders message content text', () => {
    render(<ChatMessageList messages={messages} />);
    expect(screen.getByText('Hello')).toBeInTheDocument();
    expect(screen.getByText('Hi there')).toBeInTheDocument();
  });

  // Without containment a transcript fling chains into the shell scroll
  // container behind it, and on touch the rubber band shows the page background.
  it('contains its own overscroll rather than chaining to the shell', () => {
    render(<ChatMessageList messages={messages} />);
    const log = screen.getByRole('log', { name: 'Chat messages' });
    expect(log.style.overscrollBehaviorY).toBe('contain');
    expect(log.style.overflowX).toBe('hidden');
  });

  it('ends the transcript with breathing room above the composer', () => {
    render(<ChatMessageList messages={messages} />);

    expect(screen.getByTestId('transcript-end')).toHaveClass('pb-24');
  });

  it('aligns follow-up suggestions to the composer content column when enabled', async () => {
    vi.useFakeTimers();
    const messagesWithSuggestions = [
      messages[0]!,
      makeMessage({
        id: 'm2',
        role: 'assistant',
        content: 'Here is a concrete plan with the next steps you can follow.',
      }),
    ];

    render(<ChatMessageList messages={messagesWithSuggestions} onSendMessage={vi.fn()} />);

    expect(screen.queryByTestId('follow-up-suggestions-shell')).toBeNull();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(FOLLOW_UP_SUGGESTIONS_IDLE_DELAY_MS - 1);
    });
    expect(screen.queryByTestId('follow-up-suggestions-shell')).toBeNull();
    await passFollowUpIdleDelay();
    vi.useRealTimers();
    expect(await screen.findByTestId('follow-up-suggestions-shell')).toHaveClass('chat-column');
  });

  it.each([
    [true, false],
    [false, true],
  ])(
    'when the server says the answer raised nothing to ask (declined: %s), shows a stand-in chip: %s',
    async (declined, chipShown) => {
      vi.useFakeTimers();
      vi.stubGlobal(
        'fetch',
        vi.fn(async (url: string) => ({
          ok: true,
          json: async () =>
            String(url).includes('/follow-ups')
              ? { suggestions: [], cached: false, ...(declined ? { declined } : {}) }
              : { token: 'csrf-token', expiresIn: 3_600_000 },
        })),
      );
      render(
        <ChatMessageList
          conversationId="c1"
          messages={[
            makeMessage({ id: 'u1', role: 'user', content: 'Hello' }),
            makeMessage({
              id: 'a1',
              role: 'assistant',
              content: 'Happy to help with your plan or roadmap whenever you are ready.',
            }),
          ]}
          onSendMessage={vi.fn()}
        />,
      );

      await passFollowUpIdleDelay();
      await act(async () => {
        await vi.runOnlyPendingTimersAsync();
      });
      vi.useRealTimers();
      vi.unstubAllGlobals();
      await waitFor(() =>
        expect(screen.getByTestId('follow-up-suggestions-shell')).toBeInTheDocument(),
      );
      expect(screen.queryByText('What are the potential risks?') !== null).toBe(chipShown);
    },
  );

  it('does not suggest another web search after the last turn could not search', async () => {
    vi.useFakeTimers();
    render(
      <ChatMessageList
        messages={[
          makeMessage({ id: 'u1', role: 'user', content: 'Search for the official source' }),
          makeMessage({
            id: 'a1',
            role: 'assistant',
            content: 'I could not run web search, so this answer is based on existing context.',
            metadata: {
              followUpSuggestions: ['Search the web to verify', 'Explain the existing context'],
              agentActivity: {
                schemaVersion: 1,
                sessionId: 'conv-1',
                turnId: 'a1',
                lastSequence: 0,
                status: 'completed',
                startedAtMs: 1,
                updatedAtMs: 2,
                entries: [
                  {
                    kind: 'tool',
                    id: 'search-1',
                    toolCallId: 'search-1',
                    name: 'web_search',
                    category: 'web-search',
                    summary:
                      'Web search unavailable: 20 included searches used in the last 30 days.',
                    status: 'failed',
                    unavailable: true,
                    startedAtMs: 1,
                    completedAtMs: 2,
                  },
                ],
              },
            },
          }),
        ]}
        onSendMessage={vi.fn()}
      />,
    );

    await passFollowUpIdleDelay();
    vi.useRealTimers();
    expect(screen.queryByText('Search the web to verify')).not.toBeInTheDocument();
    expect(await screen.findByText('Explain the existing context')).toBeInTheDocument();
  });

  it('marks only the last assistant message as the latest turn', () => {
    const transcript = [
      makeMessage({ id: 'u1', role: 'user', content: 'First question' }),
      makeMessage({ id: 'a1', role: 'assistant', content: 'First answer' }),
      makeMessage({ id: 'u2', role: 'user', content: 'Second question' }),
      makeMessage({ id: 'a2', role: 'assistant', content: 'Second answer' }),
    ];

    render(<ChatMessageList messages={transcript} />);

    expect(screen.getByTestId('bubble-a1').hasAttribute('data-latest-turn')).toBe(false);
    expect(screen.getByTestId('bubble-u2').hasAttribute('data-latest-turn')).toBe(false);
    expect(screen.getByTestId('bubble-a2').getAttribute('data-latest-turn')).toBe('true');
  });

  it('drops the latest-turn flag from a reply once a newer turn arrives', () => {
    const firstTurn = [
      makeMessage({ id: 'u1', role: 'user', content: 'First question' }),
      makeMessage({ id: 'a1', role: 'assistant', content: 'First answer' }),
    ];

    const { rerender } = render(<ChatMessageList messages={firstTurn} />);
    expect(screen.getByTestId('bubble-a1').getAttribute('data-latest-turn')).toBe('true');

    rerender(
      <ChatMessageList
        messages={[
          ...firstTurn,
          makeMessage({ id: 'u2', role: 'user', content: 'Second question' }),
          makeMessage({ id: 'a2', role: 'assistant', content: 'Second answer' }),
        ]}
      />,
    );

    expect(screen.getByTestId('bubble-a1').hasAttribute('data-latest-turn')).toBe(false);
    expect(screen.getByTestId('bubble-a2').getAttribute('data-latest-turn')).toBe('true');
  });

  it('never marks a trailing user message as the latest turn', () => {
    const transcript = [
      makeMessage({ id: 'a1', role: 'assistant', content: 'Answer' }),
      makeMessage({ id: 'u2', role: 'user', content: 'Question' }),
    ];

    render(<ChatMessageList messages={transcript} />);

    expect(screen.getByTestId('bubble-a1').hasAttribute('data-latest-turn')).toBe(false);
    expect(screen.getByTestId('bubble-u2').hasAttribute('data-latest-turn')).toBe(false);
  });

  it('does not show follow-up suggestion chips by default', () => {
    const messagesWithSuggestions = [
      messages[0]!,
      makeMessage({
        id: 'm2',
        role: 'assistant',
        content: 'Here is a concrete plan with the next steps you can follow.',
      }),
    ];

    render(<ChatMessageList messages={messagesWithSuggestions} onSendMessage={vi.fn()} />);

    expect(screen.queryByTestId('follow-up-suggestions-shell')).toBeNull();
  });

  it('forwards persisted attachments to the transcript bubble after reload', () => {
    const withAttachment = makeMessage({
      id: 'm-attachment',
      role: 'user',
      content: 'Read this',
      attachments: [
        {
          id: 'asset-1',
          name: 'report.pdf',
          type: 'file',
          size: 1024,
          url: '/api/files/asset-1',
          mimeType: 'application/pdf',
        } as ChatMessage['attachments'] extends Array<infer T> ? T : never,
      ],
    });

    render(<ChatMessageList messages={[withAttachment]} />);

    expect(screen.getByTestId('bubble-m-attachment')).toHaveAttribute(
      'data-attachments',
      'report.pdf',
    );
  });

  it('renders empty state without error when messages is empty', () => {
    const { container } = render(<ChatMessageList messages={[]} />);
    expect(container.querySelector('[data-testid="chat-message-list"]')).toBeInTheDocument();
  });

  it('does not show typing indicator when not loading', () => {
    render(<ChatMessageList messages={messages} isLoading={false} />);
    expect(screen.queryByTestId('typing-indicator')).not.toBeInTheDocument();
  });

  it('shows typing indicator when isLoading and last message is not streaming', () => {
    render(<ChatMessageList messages={messages} isLoading={true} />);
    expect(screen.getByTestId('typing-indicator')).toBeInTheDocument();
  });

  it('does not show typing indicator when last message is streaming', () => {
    const streamingMessages = [
      ...messages.slice(0, -1),
      makeMessage({ id: 'm2', role: 'assistant', content: '', isStreaming: true }),
    ];
    render(<ChatMessageList messages={streamingMessages} isLoading={true} />);
    expect(screen.queryByTestId('typing-indicator')).not.toBeInTheDocument();
  });

  it('has aria role="log" on the scroll container', () => {
    render(<ChatMessageList messages={messages} />);
    expect(screen.getByRole('log')).toBeInTheDocument();
  });

  it('keeps the pinned transcript above an overlaying mobile keyboard', () => {
    const viewport = new FakeVisualViewport();
    Object.defineProperty(window, 'visualViewport', { value: viewport, configurable: true });
    Object.defineProperty(window, 'innerHeight', { value: 844, configurable: true });
    render(<ChatMessageList messages={messages} />);
    const scrollTo = vi.mocked(window.HTMLElement.prototype.scrollTo);
    scrollTo.mockClear();

    act(() => viewport.cover(336));

    const transcript = screen.getByTestId('chat-message-list');
    expect(transcript).toHaveAttribute('data-soft-keyboard-inset', '336');
    expect(transcript).toHaveStyle({ height: 'calc(100% - 336px)' });
    expect(screen.getByRole('log')).toHaveStyle({ height: '100%' });
    expect(scrollTo).toHaveBeenCalled();
  });

  it('silences the scroll container as a live region and reports busy state', () => {
    render(<ChatMessageList messages={messages} />);
    const log = screen.getByRole('log');
    expect(log).toHaveAttribute('aria-live', 'off');
    expect(log).toHaveAttribute('aria-busy', 'false');
  });

  it('marks the scroll container busy while a response is generating', () => {
    render(<ChatMessageList messages={messages} isLoading={true} />);
    expect(screen.getByRole('log')).toHaveAttribute('aria-busy', 'true');
  });

  it('announces generation start and completion in a dedicated status region', async () => {
    const streaming = [
      makeMessage({ id: 'u1', role: 'user', content: 'hi' }),
      makeMessage({ id: 'a1', role: 'assistant', content: 'partial', isStreaming: true }),
    ];
    const { rerender } = render(<ChatMessageList messages={streaming} />);

    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent('Generating response');
    });

    act(() => {
      rerender(
        <ChatMessageList
          messages={[
            makeMessage({ id: 'u1', role: 'user', content: 'hi' }),
            makeMessage({ id: 'a1', role: 'assistant', content: 'all done', isStreaming: false }),
          ]}
        />,
      );
    });

    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent('Response complete');
    });
  });

  it('announces cancellation instead of a successful completion', async () => {
    const streaming = [
      makeMessage({ id: 'u1', role: 'user', content: 'start a long response' }),
      makeMessage({ id: 'a1', role: 'assistant', content: '', isStreaming: true }),
    ];
    const { rerender } = render(<ChatMessageList messages={streaming} />);

    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent('Generating response');
    });

    act(() => {
      rerender(
        <ChatMessageList
          messages={[
            makeMessage({ id: 'u1', role: 'user', content: 'start a long response' }),
            makeMessage({
              id: 'a1',
              role: 'assistant',
              content: '',
              isStreaming: false,
              metadata: {
                agentActivity: {
                  schemaVersion: 1,
                  sessionId: 'conv-1',
                  turnId: 'a1',
                  lastSequence: -1,
                  status: 'cancelled',
                  startedAtMs: 1,
                  updatedAtMs: 2,
                  completedAtMs: 2,
                  entries: [],
                },
              },
            }),
          ]}
        />,
      );
    });

    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent('Response stopped.');
      expect(screen.getByRole('status')).not.toHaveTextContent('Response complete');
    });
  });

  it('stays generating while the conversation stream is open, whatever the reply row says', async () => {
    const thread = [
      makeMessage({ id: 'u1', role: 'user', content: 'look it up' }),
      makeMessage({
        id: 'a1',
        role: 'assistant',
        content: 'Searching for it:',
        isStreaming: false,
        metadata: { finishReason: 'length' },
      }),
    ];
    const continueButton = () =>
      screen.queryByRole('button', { name: /continue generating this response/i });
    const { rerender } = render(
      <ChatMessageList
        messages={thread}
        isLoading={false}
        isConversationStreaming
        onContinue={vi.fn()}
      />,
    );

    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent('Generating response');
    });
    expect(screen.getByRole('log')).toHaveAttribute('aria-busy', 'true');
    expect(continueButton()).not.toBeInTheDocument();

    act(() => {
      rerender(
        <ChatMessageList
          messages={thread}
          isLoading={false}
          isConversationStreaming={false}
          onContinue={vi.fn()}
        />,
      );
    });

    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent('Response complete');
    });
    expect(continueButton()).toBeInTheDocument();
  });
});

describe('ChatMessageList find in conversation', () => {
  it.each([{ metaKey: true }, { ctrlKey: true }])('opens on F with %o', (modifier) => {
    render(<ChatMessageList messages={[makeMessage({ id: 'u1', role: 'user', content: 'hi' })]} />);
    fireEvent.keyDown(window, { key: 'f', ...modifier });
    expect(screen.getByRole('textbox', { name: 'Search messages' })).toBeInTheDocument();
  });

  it('stays closed behind an open window, and open when Escape closes that window', () => {
    const onDialogClose = vi.fn();
    const messages = [makeMessage({ id: 'u1', role: 'user', content: 'hi' })];
    const page = (dialogOpen: boolean) => (
      <>
        <ChatMessageList messages={messages} />
        <Dialog open={dialogOpen} onOpenChange={onDialogClose}>
          <DialogContent>
            <DialogTitle>Settings</DialogTitle>
          </DialogContent>
        </Dialog>
      </>
    );
    const findField = () =>
      screen.queryByRole('textbox', { name: 'Search messages', hidden: true });
    const { rerender } = render(page(true));

    const dialog = screen.getByRole('dialog', { name: 'Settings' });
    expect(fireEvent.keyDown(dialog, { key: 'f', metaKey: true })).toBe(true);
    expect(findField()).toBeNull();

    rerender(page(false));
    fireEvent.keyDown(window, { key: 'f', metaKey: true });
    expect(findField()).not.toBeNull();

    rerender(page(true));
    fireEvent.keyDown(screen.getByRole('dialog', { name: 'Settings' }), { key: 'Escape' });
    expect(onDialogClose).toHaveBeenCalledWith(false);
    expect(findField()).not.toBeNull();

    rerender(page(false));
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(findField()).toBeNull();
  });

  it('leaves F with Shift to the workspace search', () => {
    render(<ChatMessageList messages={[makeMessage({ id: 'u1', role: 'user', content: 'hi' })]} />);
    const notPrevented = fireEvent.keyDown(window, { key: 'F', metaKey: true, shiftKey: true });
    expect(notPrevented).toBe(true);
    expect(screen.queryByRole('textbox', { name: 'Search messages' })).toBeNull();
  });
});

describe('ChatMessageList actions', () => {
  it('forwards the persisted billing recovery action instead of treating every refusal as upgrade', () => {
    const onPaywallUpgrade = vi.fn();
    const messages = [
      makeMessage({
        id: 'inactive-subscription',
        role: 'assistant',
        content: '',
        metadata: {
          paywall: {
            feature: 'video_generation',
            requiredTier: 'ultra',
            reason: 'Your subscription is past_due. Please update your payment method.',
            recoveryAction: 'manage_billing',
          },
        },
      }),
    ];

    render(<ChatMessageList messages={messages} onPaywallUpgrade={onPaywallUpgrade} />);
    fireEvent.click(screen.getByRole('button', { name: 'Manage billing' }));

    expect(onPaywallUpgrade).toHaveBeenCalledWith(
      'inactive-subscription',
      'ultra',
      'manage_billing',
    );
  });

  it('names the day and hour the limit of one model lifts', () => {
    const resetAt = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000);
    const messages = [
      makeMessage({
        id: 'flagship-limit',
        role: 'assistant',
        content: '\u200b',
        metadata: {
          paywall: {
            feature: 'flagship_weekly',
            requiredTier: 'ultra',
            reason: "You've used this week's share for proprietary models.",
            recoveryAction: 'view_usage',
            suggestStandardModel: true,
            showResetTime: true,
            resetAt: resetAt.toISOString(),
          },
        },
      }),
    ];

    render(
      <ChatMessageList messages={messages} currentTier="premium" onPaywallUpgrade={vi.fn()} />,
    );

    const moment = resetAt.toLocaleString(undefined, {
      weekday: 'short',
      hour: 'numeric',
      minute: '2-digit',
    });
    expect(screen.getByText(`Resets ${moment}`)).toBeInTheDocument();
  });

  // WEB-CHAT-MESSAGE-LIST-ACCOUNT-WIDE-QUOTA-01: spent account capacity is not a
  // property of the turn that happened to hit it. It is stated once on the
  // composer and stays there, so the transcript no longer keeps a card that
  // said nothing in any other conversation.
  it('leaves account-wide spent capacity to the composer instead of carding one turn', () => {
    const onPaywallUpgrade = vi.fn();
    const messages = [
      makeMessage({
        id: 'max-usage-exhausted',
        role: 'assistant',
        content: '\u200b',
        metadata: {
          paywall: {
            feature: 'token_cap',
            requiredTier: 'ultra',
            reason: 'Your Ultra usage for this billing period is used up.',
            recoveryAction: 'view_usage',
            showUpgradeCta: true,
          },
        },
      }),
    ];

    render(
      <ChatMessageList
        messages={messages}
        currentTier="ultra"
        onPaywallUpgrade={onPaywallUpgrade}
      />,
    );

    expect(screen.queryByRole('button', { name: 'View usage' })).toBeNull();
    expect(screen.queryByText('Your Ultra usage for this billing period is used up.')).toBeNull();
  });

  it('draws no empty reply with regenerate, branch or delete under an account-wide block', () => {
    const messages = [
      makeMessage({ id: 'refused-question', role: 'user', content: 'Hello' }),
      makeMessage({
        id: 'refused-reply',
        role: 'assistant',
        content: '',
        metadata: {
          paywall: {
            feature: 'token_cap',
            requiredTier: 'ultra',
            reason: 'Usage budget exhausted for this billing period.',
            recoveryAction: 'top_up',
          },
        },
      }),
    ];

    render(
      <ChatMessageList
        messages={messages}
        currentTier="ultra"
        onRegenerate={vi.fn()}
        onBranch={vi.fn()}
        onDelete={vi.fn()}
      />,
    );

    expect(screen.getByTestId('bubble-refused-question')).toBeInTheDocument();
    expect(screen.queryByTestId('bubble-refused-reply')).toBeNull();
  });

  // The other half of the same rule: a refusal a different request can answer
  // still belongs to the turn that caused it.
  it('still cards a refusal the next request could answer, with its own recovery', () => {
    const onPaywallUpgrade = vi.fn();
    const messages = [
      makeMessage({
        id: 'flagship-weekly',
        role: 'assistant',
        content: '\u200b',
        metadata: {
          paywall: {
            feature: 'rolling_capacity',
            requiredTier: 'ultra',
            reason: 'You have used your weekly capacity for the most capable models.',
            recoveryAction: 'view_usage',
            showUpgradeCta: true,
            suggestStandardModel: true,
          },
        },
      }),
    ];

    render(
      <ChatMessageList
        messages={messages}
        currentTier="ultra"
        onPaywallUpgrade={onPaywallUpgrade}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'View usage' }));

    expect(onPaywallUpgrade).toHaveBeenCalledWith('flagship-weekly', 'ultra', 'view_usage');
  });

  it('keeps the answer a plan limit cut short and puts the limit card under it', () => {
    const onPaywallUpgrade = vi.fn();
    const messages = [
      makeMessage({
        id: 'limit-partial',
        role: 'assistant',
        content: 'Here is the first part.',
        metadata: {
          finishReason: 'usage_limit',
          paywall: {
            feature: 'rolling_capacity',
            requiredTier: 'ultra',
            reason: 'Choose a lighter model for this turn, or upgrade.',
            recoveryAction: 'view_usage',
            showUpgradeCta: true,
            suggestStandardModel: true,
            keepsPartialAnswer: true,
          },
        },
      }),
    ];

    render(
      <ChatMessageList
        messages={messages}
        currentTier="ultra"
        onPaywallUpgrade={onPaywallUpgrade}
      />,
    );

    expect(screen.getByTestId('bubble-limit-partial')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'View usage' }));
    expect(onPaywallUpgrade).toHaveBeenCalledWith('limit-partial', 'ultra', 'view_usage');
  });

  it('calls onDelete with correct messageId', () => {
    const onDelete = vi.fn();
    const messages = [makeMessage({ id: 'msg-1', role: 'assistant', content: 'text' })];
    render(<ChatMessageList messages={messages} onDelete={onDelete} />);

    fireEvent.click(screen.getByRole('button', { name: 'delete' }));
    expect(onDelete).toHaveBeenCalledWith('msg-1');
  });

  it('does not offer same-model regeneration for an exhausted free allocation', () => {
    const messages = [
      makeMessage({
        id: 'quota-error',
        role: 'assistant',
        content: 'Choose another model in Free to continue.',
        metadata: { errorCode: 'free_quota_exhausted' },
      }),
    ];
    render(<ChatMessageList messages={messages} onRegenerate={vi.fn()} />);
    expect(screen.queryByRole('button', { name: 'regenerate' })).not.toBeInTheDocument();
  });

  describe('a turn the chat refused as full', () => {
    const FULL_ERROR = 'Error: This chat is full. Start a new chat to keep going.';

    function refusedTurn(errorCode: string) {
      return [
        makeMessage({ id: 'refused-question', role: 'user', content: 'One more question' }),
        makeMessage({
          id: 'refused-reply',
          role: 'assistant',
          content: FULL_ERROR,
          error: FULL_ERROR,
          metadata: { errorCode },
        }),
      ];
    }

    it('shows no failure row, retry, regenerate or branch, because the card above the composer owns the next move', () => {
      render(
        <ChatMessageList
          messages={refusedTurn('context_window_full')}
          onRegenerate={vi.fn()}
          onBranch={vi.fn()}
        />,
      );

      expect(screen.queryByTestId('bubble-refused-reply')).not.toBeInTheDocument();
      expect(screen.queryByTestId('turn-failure-row')).not.toBeInTheDocument();
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      expect(screen.queryByText(/This chat is full/)).not.toBeInTheDocument();
      const question = screen.getByTestId('bubble-refused-question');
      expect(
        within(question).queryByRole('button', { name: 'regenerate' }),
      ).not.toBeInTheDocument();
      expect(
        within(question).queryByRole('button', { name: 'branch-refused-question' }),
      ).not.toBeInTheDocument();
    });

    it('keeps retry and branch on a turn that failed for another reason', () => {
      render(
        <ChatMessageList
          messages={refusedTurn('message_too_long')}
          onRegenerate={vi.fn()}
          onBranch={vi.fn()}
        />,
      );

      expect(screen.getByTestId('turn-failure-row')).toBeInTheDocument();
      expect(
        within(screen.getByTestId('bubble-refused-question')).getByRole('button', {
          name: 'regenerate',
        }),
      ).toBeInTheDocument();
      expect(
        within(screen.getByTestId('bubble-refused-question')).getByRole('button', {
          name: 'branch-refused-question',
        }),
      ).toBeInTheDocument();
    });

    it('does not announce a failed response beside the card', async () => {
      const streaming = [
        makeMessage({ id: 'refused-question', role: 'user', content: 'One more question' }),
        makeMessage({ id: 'refused-reply', role: 'assistant', content: '', isStreaming: true }),
      ];
      const { rerender } = render(<ChatMessageList messages={streaming} />);
      await waitFor(() => {
        expect(screen.getByRole('status')).toHaveTextContent('Generating response');
      });

      act(() => {
        rerender(<ChatMessageList messages={refusedTurn('context_window_full')} />);
      });

      await waitFor(() => {
        expect(screen.getByRole('status')).toHaveTextContent('');
      });
      expect(screen.queryByText('Response failed')).not.toBeInTheDocument();
    });
  });

  it('offers the free limit card instead of resending to a model whose free allowance is spent', () => {
    const messages = [
      makeMessage({ id: 'limited-question', role: 'user', content: 'Hello' }),
      makeMessage({
        id: 'limited-reply',
        role: 'assistant',
        content: '',
        metadata: {
          paywall: {
            feature: 'model_access',
            requiredTier: 'premium',
            reason: 'The free limit for this model is reached.',
            freeLimit: {
              modelId: 'fixture-limited',
              modelName: 'Fixture Limited',
              reason: 'allowance_used',
            },
          },
        },
      }),
    ];
    render(<ChatMessageList messages={messages} onRegenerate={vi.fn()} />);

    expect(
      screen.getByRole('heading', { name: 'Free limit reached for Fixture Limited' }),
    ).toBeInTheDocument();
    expect(
      within(screen.getByTestId('bubble-limited-question')).queryByRole('button', {
        name: 'regenerate',
      }),
    ).not.toBeInTheDocument();
  });

  it('offers a paid account a standard model, not an upgrade, on a free limit card', () => {
    const options = getSelectableModels().map((model) => ({ id: model.id, name: model.name }));
    const standard = pickStandardModel(options, undefined)!;
    const onRegenerateWithModel = vi.fn();
    const messages = [
      makeMessage({ id: 'paid-question', role: 'user', content: 'Draw a paper boat' }),
      makeMessage({
        id: 'paid-reply',
        role: 'assistant',
        content: '',
        metadata: {
          paywall: {
            feature: 'model_access',
            requiredTier: 'max',
            reason: 'The free limit for this model is reached.',
            recoveryAction: 'upgrade',
            showUpgradeCta: false,
            suggestStandardModel: true,
            freeLimit: {
              modelId: 'fixture-free-image',
              modelName: 'Fixture Free Image',
              reason: 'allowance_used',
            },
          },
        },
      }),
    ];
    render(
      <ChatMessageList
        messages={messages}
        currentTier="premium"
        onRegenerateWithModel={onRegenerateWithModel}
        regenerateModelOptions={options}
      />,
    );

    expect(screen.queryByRole('button', { name: /^Upgrade to/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: `Switch to ${standard.name}` }));
    expect(onRegenerateWithModel).toHaveBeenCalledWith('paid-reply', standard.id);
  });

  it('keeps the own-key option a saved shared free pool card carries', () => {
    const messages = [
      makeMessage({ id: 'pool-question', role: 'user', content: 'Hello' }),
      makeMessage({
        id: 'pool-reply',
        role: 'assistant',
        content: 'The free model has used up the allowance everyone on the Free plan shares.',
        metadata: {
          errorCode: 'free_allowance_exhausted',
          paywall: {
            feature: 'model_access',
            requiredTier: 'premium',
            reason: 'The free model has used up the allowance everyone on the Free plan shares.',
            freeLimit: {
              modelId: 'fixture-free-auto',
              modelName: 'Fixture Free Auto',
              reason: 'shared_pool_used',
              byokHref: '/byok',
            },
          },
        },
      }),
    ];
    render(<ChatMessageList messages={messages} onRegenerate={vi.fn()} />);

    expect(screen.getByRole('link', { name: 'Use your own key' })).toHaveAttribute('href', '/byok');
  });

  it('calls onRegenerate with correct messageId for assistant messages', () => {
    const onRegenerate = vi.fn();
    const messages = [
      makeMessage({ id: 'msg-1', role: 'user', content: 'question' }),
      makeMessage({ id: 'msg-2', role: 'assistant', content: 'reply' }),
    ];
    render(<ChatMessageList messages={messages} onRegenerate={onRegenerate} />);

    fireEvent.click(screen.getAllByRole('button', { name: 'regenerate' }).at(-1)!);
    expect(onRegenerate).toHaveBeenCalledWith('msg-2');
  });

  it('mounts branch creation and persisted branch navigation on the fork-point message', () => {
    const onBranch = vi.fn();
    const onSwitchBranch = vi.fn();
    const messages = [makeMessage({ id: 'fork-point', role: 'assistant', content: 'reply' })];

    render(
      <ChatMessageList
        messages={messages}
        branchGroupsByMessageId={{
          'fork-point': {
            messageId: 'fork-point',
            activeConversationId: 'conversation-main',
            branches: [
              { conversationId: 'conversation-main', title: 'Original' },
              { conversationId: 'conversation-branch', title: 'Alternative' },
            ],
          },
        }}
        onBranch={onBranch}
        onSwitchBranch={onSwitchBranch}
      />,
    );

    expect(screen.getByTestId('branch-count-fork-point')).toHaveTextContent('2');
    fireEvent.click(screen.getByRole('button', { name: 'branch-fork-point' }));
    expect(onBranch).toHaveBeenCalledWith('fork-point', 'branch');
    fireEvent.click(screen.getByRole('button', { name: 'switch-branch-fork-point' }));
    expect(onSwitchBranch).toHaveBeenCalledWith('conversation-branch');
  });

  it('disables branch creation only for the message currently being forked', () => {
    const messages = [
      makeMessage({ id: 'fork-point', role: 'assistant', content: 'reply' }),
      makeMessage({ id: 'other-message', role: 'assistant', content: 'other' }),
    ];

    render(
      <ChatMessageList messages={messages} branchingMessageId="fork-point" onBranch={vi.fn()} />,
    );

    expect(screen.getByRole('button', { name: 'branch-fork-point' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'branch-other-message' })).toBeEnabled();
  });

  it('owns one read-aloud controller and switches the active response', () => {
    const messages = [
      makeMessage({ id: 'msg-1', role: 'assistant', content: 'First response' }),
      makeMessage({ id: 'msg-2', role: 'assistant', content: 'Second response' }),
    ];
    render(<ChatMessageList messages={messages} />);

    fireEvent.click(screen.getByRole('button', { name: 'read-msg-1' }));
    expect(ttsMock.speak).toHaveBeenCalledWith('First response', {
      canSpeak: expect.any(Function),
    });
    expect(screen.getByRole('button', { name: 'stop-msg-1' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'read-msg-2' }));
    expect(ttsMock.speak).toHaveBeenLastCalledWith('Second response', {
      canSpeak: expect.any(Function),
    });
    expect(screen.getByRole('button', { name: 'stop-msg-2' })).toBeInTheDocument();
  });

  it('stops the response currently being read', () => {
    const messages = [makeMessage({ id: 'msg-1', role: 'assistant', content: 'Response' })];
    render(<ChatMessageList messages={messages} />);

    fireEvent.click(screen.getByRole('button', { name: 'read-msg-1' }));
    fireEvent.click(screen.getByRole('button', { name: 'stop-msg-1' }));

    expect(ttsMock.stop).toHaveBeenCalledOnce();
    expect(ttsMock.speak).toHaveBeenCalledOnce();
  });
});

describe('ChatMessageList auto-scroll', () => {
  it('scrolls to bottom when messages are first rendered', async () => {
    const scrollTo = window.HTMLElement.prototype.scrollTo as ReturnType<typeof vi.fn>;
    const messages = [makeMessage({ id: '1', role: 'user', content: 'hi' })];
    render(<ChatMessageList messages={messages} />);

    await waitFor(() => {
      expect(scrollTo).toHaveBeenCalled();
    });
  });

  it('scrolls to bottom when new messages are added', async () => {
    const scrollTo = window.HTMLElement.prototype.scrollTo as ReturnType<typeof vi.fn>;
    const initialMessages = [makeMessage({ id: '1', role: 'user', content: 'hi' })];
    const { rerender } = render(<ChatMessageList messages={initialMessages} />);

    const callsBefore = scrollTo.mock.calls.length;

    const updatedMessages = [
      ...initialMessages,
      makeMessage({ id: '2', role: 'assistant', content: 'hello' }),
    ];

    act(() => {
      rerender(<ChatMessageList messages={updatedMessages} />);
    });

    await waitFor(() => {
      expect(scrollTo.mock.calls.length).toBeGreaterThan(callsBefore);
    });
  });

  it('scrolls to bottom when streaming content grows', async () => {
    const scrollTo = window.HTMLElement.prototype.scrollTo as ReturnType<typeof vi.fn>;
    const messages = [
      makeMessage({ id: 's1', role: 'assistant', content: 'part 1', isStreaming: true }),
    ];
    const { rerender } = render(<ChatMessageList messages={messages} />);

    const callsBefore = scrollTo.mock.calls.length;

    act(() => {
      rerender(
        <ChatMessageList
          messages={[
            makeMessage({
              id: 's1',
              role: 'assistant',
              content: 'part 1 more content',
              isStreaming: true,
            }),
          ]}
        />,
      );
    });

    await waitFor(() => {
      expect(scrollTo.mock.calls.length).toBeGreaterThan(callsBefore);
    });
  });

  it('does not throw when the row count shrinks before a coalesced scroll fires', () => {
    const rafCallbacks: FrameRequestCallback[] = [];
    const rafSpy = vi
      .spyOn(window, 'requestAnimationFrame')
      .mockImplementation((callback: FrameRequestCallback) => {
        rafCallbacks.push(callback);
        return rafCallbacks.length;
      });

    const grownMessages = [
      makeMessage({ id: 'u1', role: 'user', content: 'first question' }),
      makeMessage({ id: 'a1', role: 'assistant', content: 'partial', isStreaming: true }),
    ];
    const shrunkMessages = [makeMessage({ id: 'u1', role: 'user', content: 'first question' })];

    const { rerender } = render(<ChatMessageList messages={grownMessages} />);
    expect(rafCallbacks.length).toBeGreaterThan(0);
    const pendingCallback = rafCallbacks[rafCallbacks.length - 1]!;

    act(() => {
      rerender(<ChatMessageList messages={shrunkMessages} />);
    });

    expect(() => {
      act(() => {
        pendingCallback(performance.now());
      });
    }).not.toThrow();

    rafSpy.mockRestore();
  });

  it('recycles a long transcript while keeping the newest history scroll-reachable', async () => {
    const messages = Array.from({ length: 120 }, (_, index) =>
      makeMessage({
        id: `long-${index}`,
        role: index % 2 === 0 ? 'user' : 'assistant',
        content: `Message ${index}`,
      }),
    );

    render(<ChatMessageList conversationId="long-thread" messages={messages} />);

    const scrollContainer = screen.getByRole('log');
    Object.defineProperty(scrollContainer, 'scrollHeight', {
      value: 122 * 160,
      configurable: true,
    });
    Object.defineProperty(scrollContainer, 'clientHeight', { value: 640, configurable: true });

    await waitFor(() => {
      expect(screen.getByTestId('bubble-long-119')).toBeInTheDocument();
      expect(screen.queryByTestId('bubble-long-0')).not.toBeInTheDocument();
      expect(
        screen.queryByRole('button', { name: /show earlier messages/i }),
      ).not.toBeInTheDocument();
      expect(document.querySelectorAll('[data-testid^="bubble-long-"]').length).toBeLessThan(30);
    });
  });

  it('shows scroll-to-bottom button when user scrolls up', async () => {
    const messages = [
      makeMessage({ id: '1', role: 'user', content: 'msg 1' }),
      makeMessage({ id: '2', role: 'assistant', content: 'msg 2' }),
    ];
    render(<ChatMessageList messages={messages} />);

    const scrollContainer = screen.getByRole('log');

    Object.defineProperty(scrollContainer, 'scrollHeight', { value: 1000, configurable: true });
    Object.defineProperty(scrollContainer, 'clientHeight', { value: 300, configurable: true });
    Object.defineProperty(scrollContainer, 'scrollTop', { value: 0, configurable: true });

    act(() => {
      fireEvent.scroll(scrollContainer);
    });

    await waitFor(() => {
      expect(screen.getByLabelText('Scroll to bottom')).toBeInTheDocument();
    });
  });

  it('hides scroll-to-bottom button when user is near the bottom', async () => {
    const messages = [makeMessage({ id: '1', role: 'user', content: 'msg 1' })];
    render(<ChatMessageList messages={messages} />);

    const scrollContainer = screen.getByRole('log');

    Object.defineProperty(scrollContainer, 'scrollHeight', { value: 1000, configurable: true });
    Object.defineProperty(scrollContainer, 'clientHeight', { value: 300, configurable: true });
    Object.defineProperty(scrollContainer, 'scrollTop', { value: 0, configurable: true });

    act(() => {
      fireEvent.scroll(scrollContainer);
    });

    await waitFor(() => {
      expect(screen.getByLabelText('Scroll to bottom')).toBeInTheDocument();
    });

    Object.defineProperty(scrollContainer, 'scrollTop', { value: 700, configurable: true });

    act(() => {
      fireEvent.scroll(scrollContainer);
    });

    await waitFor(() => {
      expect(screen.queryByLabelText('Scroll to bottom')).not.toBeInTheDocument();
    });
  });

  it('keeps tracking the bottom when the content grows under the returning scroll', async () => {
    const scrollTo = window.HTMLElement.prototype.scrollTo as ReturnType<typeof vi.fn>;
    const messages = [
      makeMessage({ id: '1', role: 'user', content: 'msg 1' }),
      makeMessage({ id: '2', role: 'assistant', content: 'msg 2' }),
    ];
    render(<ChatMessageList messages={messages} />);

    const scrollContainer = screen.getByRole('log');
    Object.defineProperty(scrollContainer, 'scrollHeight', { value: 1000, configurable: true });
    Object.defineProperty(scrollContainer, 'clientHeight', { value: 300, configurable: true });
    Object.defineProperty(scrollContainer, 'scrollTop', { value: 0, configurable: true });

    act(() => {
      fireEvent.scroll(scrollContainer);
    });
    await waitFor(() => {
      expect(screen.getByLabelText('Scroll to bottom')).toBeInTheDocument();
    });

    const callsBefore = scrollTo.mock.calls.length;
    act(() => {
      fireEvent.click(screen.getByLabelText('Scroll to bottom'));
    });
    await waitFor(() => {
      expect(scrollTo.mock.calls.length).toBeGreaterThan(callsBefore);
    });

    // The rows that were unmounted while the reader was away mount and measure
    // taller, so the scroll that just ran lands short of the real bottom.
    Object.defineProperty(scrollContainer, 'scrollHeight', { value: 1600, configurable: true });
    Object.defineProperty(scrollContainer, 'scrollTop', { value: 700, configurable: true });
    act(() => {
      fireEvent.scroll(scrollContainer);
    });

    expect(screen.queryByLabelText('Scroll to bottom')).not.toBeInTheDocument();

    Object.defineProperty(scrollContainer, 'scrollTop', { value: 1300, configurable: true });
    act(() => {
      fireEvent.scroll(scrollContainer);
    });
    expect(screen.queryByLabelText('Scroll to bottom')).not.toBeInTheDocument();

    Object.defineProperty(scrollContainer, 'scrollTop', { value: 0, configurable: true });
    act(() => {
      fireEvent.scroll(scrollContainer);
    });
    await waitFor(() => {
      expect(screen.getByLabelText('Scroll to bottom')).toBeInTheDocument();
    });
  });

  it('disengages follow-output on a user wheel scroll even while a programmatic catch-up scroll is still settling', async () => {
    const scrollTo = window.HTMLElement.prototype.scrollTo as ReturnType<typeof vi.fn>;
    const messages = [
      makeMessage({ id: '1', role: 'user', content: 'msg 1' }),
      makeMessage({ id: '2', role: 'assistant', content: 'msg 2' }),
    ];
    render(<ChatMessageList messages={messages} />);

    const scrollContainer = screen.getByRole('log');
    Object.defineProperty(scrollContainer, 'scrollHeight', { value: 1000, configurable: true });
    Object.defineProperty(scrollContainer, 'clientHeight', { value: 300, configurable: true });
    Object.defineProperty(scrollContainer, 'scrollTop', { value: 0, configurable: true });

    act(() => {
      fireEvent.scroll(scrollContainer);
    });
    await waitFor(() => {
      expect(screen.getByLabelText('Scroll to bottom')).toBeInTheDocument();
    });

    const callsBefore = scrollTo.mock.calls.length;
    act(() => {
      fireEvent.click(screen.getByLabelText('Scroll to bottom'));
    });
    await waitFor(() => {
      expect(scrollTo.mock.calls.length).toBeGreaterThan(callsBefore);
    });

    Object.defineProperty(scrollContainer, 'scrollHeight', { value: 1600, configurable: true });
    Object.defineProperty(scrollContainer, 'scrollTop', { value: 700, configurable: true });
    act(() => {
      fireEvent.wheel(scrollContainer);
      fireEvent.scroll(scrollContainer);
    });

    await waitFor(() => {
      expect(screen.getByLabelText('Scroll to bottom')).toBeInTheDocument();
    });
  });

  it('treats a scroll-relevant key as user intent but ignores an unrelated keypress', async () => {
    const scrollTo = window.HTMLElement.prototype.scrollTo as ReturnType<typeof vi.fn>;
    const messages = [
      makeMessage({ id: '1', role: 'user', content: 'msg 1' }),
      makeMessage({ id: '2', role: 'assistant', content: 'msg 2' }),
    ];
    render(<ChatMessageList messages={messages} />);

    const scrollContainer = screen.getByRole('log');
    Object.defineProperty(scrollContainer, 'scrollHeight', { value: 1000, configurable: true });
    Object.defineProperty(scrollContainer, 'clientHeight', { value: 300, configurable: true });
    Object.defineProperty(scrollContainer, 'scrollTop', { value: 0, configurable: true });

    act(() => {
      fireEvent.scroll(scrollContainer);
    });
    await waitFor(() => {
      expect(screen.getByLabelText('Scroll to bottom')).toBeInTheDocument();
    });

    const callsBefore = scrollTo.mock.calls.length;
    act(() => {
      fireEvent.click(screen.getByLabelText('Scroll to bottom'));
    });
    await waitFor(() => {
      expect(scrollTo.mock.calls.length).toBeGreaterThan(callsBefore);
    });

    Object.defineProperty(scrollContainer, 'scrollHeight', { value: 1600, configurable: true });
    Object.defineProperty(scrollContainer, 'scrollTop', { value: 700, configurable: true });
    act(() => {
      fireEvent.keyDown(scrollContainer, { key: 'a' });
      fireEvent.scroll(scrollContainer);
    });
    expect(screen.queryByLabelText('Scroll to bottom')).not.toBeInTheDocument();

    act(() => {
      fireEvent.keyDown(scrollContainer, { key: 'ArrowUp' });
      fireEvent.scroll(scrollContainer);
    });
    await waitFor(() => {
      expect(screen.getByLabelText('Scroll to bottom')).toBeInTheDocument();
    });
  });

  it('does not resume following after the reader scrolls up mid-stream, even as more content streams in', async () => {
    const scrollTo = window.HTMLElement.prototype.scrollTo as ReturnType<typeof vi.fn>;
    const streamingMessage = makeMessage({
      id: 's1',
      role: 'assistant',
      content: 'part 1',
      isStreaming: true,
    });
    const { rerender } = render(<ChatMessageList messages={[streamingMessage]} />);

    const scrollContainer = screen.getByRole('log');
    Object.defineProperty(scrollContainer, 'scrollHeight', { value: 1000, configurable: true });
    Object.defineProperty(scrollContainer, 'clientHeight', { value: 300, configurable: true });
    Object.defineProperty(scrollContainer, 'scrollTop', { value: 0, configurable: true });

    act(() => {
      fireEvent.wheel(scrollContainer);
      fireEvent.scroll(scrollContainer);
    });
    await waitFor(() => {
      expect(screen.getByLabelText('Scroll to bottom')).toBeInTheDocument();
    });

    const callsBefore = scrollTo.mock.calls.length;
    act(() => {
      rerender(
        <ChatMessageList
          messages={[
            makeMessage({
              id: 's1',
              role: 'assistant',
              content: 'part 1 more content',
              isStreaming: true,
            }),
          ]}
        />,
      );
    });

    expect(scrollTo.mock.calls.length).toBe(callsBefore);
    expect(screen.getByLabelText('Scroll to bottom')).toBeInTheDocument();
  });

  it('brings the new question to the top when the user sends while scrolled up', async () => {
    const scrollTo = window.HTMLElement.prototype.scrollTo as ReturnType<typeof vi.fn>;
    const messages = [
      makeMessage({ id: '1', role: 'user', content: 'msg 1' }),
      makeMessage({ id: '2', role: 'assistant', content: 'msg 2' }),
    ];
    const { rerender } = render(<ChatMessageList messages={messages} />);

    const scrollContainer = screen.getByRole('log');
    Object.defineProperty(scrollContainer, 'scrollHeight', { value: 1000, configurable: true });
    Object.defineProperty(scrollContainer, 'clientHeight', { value: 300, configurable: true });
    Object.defineProperty(scrollContainer, 'scrollTop', { value: 0, configurable: true });

    act(() => {
      fireEvent.scroll(scrollContainer);
    });
    await waitFor(() => {
      expect(screen.getByLabelText('Scroll to bottom')).toBeInTheDocument();
    });

    Object.defineProperty(scrollContainer, 'scrollHeight', {
      configurable: true,
      get(this: HTMLElement) {
        return this.scrollTop + 300;
      },
    });
    const callsBefore = scrollTo.mock.calls.length;
    act(() => {
      rerender(
        <ChatMessageList
          messages={[...messages, makeMessage({ id: '3', role: 'user', content: 'follow-up' })]}
        />,
      );
    });

    await waitFor(() => {
      expect(scrollTo.mock.calls.length).toBeGreaterThan(callsBefore);
    });
    await waitFor(() => {
      expect(screen.queryByLabelText('Scroll to bottom')).not.toBeInTheDocument();
    });
  });

  it('brings the new question to the top when it and its assistant placeholder land in the same update', async () => {
    const scrollTo = window.HTMLElement.prototype.scrollTo as ReturnType<typeof vi.fn>;
    const messages = [
      makeMessage({ id: '1', role: 'user', content: 'msg 1' }),
      makeMessage({ id: '2', role: 'assistant', content: 'msg 2' }),
    ];
    const { rerender } = render(<ChatMessageList messages={messages} />);

    const scrollContainer = screen.getByRole('log');
    Object.defineProperty(scrollContainer, 'scrollHeight', { value: 1000, configurable: true });
    Object.defineProperty(scrollContainer, 'clientHeight', { value: 300, configurable: true });
    Object.defineProperty(scrollContainer, 'scrollTop', { value: 0, configurable: true });

    act(() => {
      fireEvent.scroll(scrollContainer);
    });
    await waitFor(() => {
      expect(screen.getByLabelText('Scroll to bottom')).toBeInTheDocument();
    });

    Object.defineProperty(scrollContainer, 'scrollHeight', {
      configurable: true,
      get(this: HTMLElement) {
        return this.scrollTop + 300;
      },
    });
    const callsBefore = scrollTo.mock.calls.length;
    act(() => {
      rerender(
        <ChatMessageList
          messages={[
            ...messages,
            makeMessage({ id: '3', role: 'user', content: 'follow-up' }),
            makeMessage({ id: '4', role: 'assistant', content: '', isStreaming: true }),
          ]}
        />,
      );
    });

    await waitFor(() => {
      expect(scrollTo.mock.calls.length).toBeGreaterThan(callsBefore);
    });
    await waitFor(() => {
      expect(screen.queryByLabelText('Scroll to bottom')).not.toBeInTheDocument();
    });
  });
});

describe('ChatMessageList message grouping', () => {
  it('renders grouped consecutive user messages in a single group', () => {
    const messages = [
      makeMessage({ id: 'u1', role: 'user', content: 'first' }),
      makeMessage({ id: 'u2', role: 'user', content: 'second' }),
    ];
    const { container } = render(<ChatMessageList messages={messages} />);

    const groups = container.querySelectorAll('.user-group');
    expect(groups).toHaveLength(1);

    expect(screen.getByTestId('bubble-u1')).toBeInTheDocument();
    expect(screen.getByTestId('bubble-u2')).toBeInTheDocument();
  });

  it('renders separate groups when roles alternate', () => {
    const messages = [
      makeMessage({ id: 'u1', role: 'user', content: 'question' }),
      makeMessage({ id: 'a1', role: 'assistant', content: 'answer' }),
      makeMessage({ id: 'u2', role: 'user', content: 'follow up' }),
    ];
    const { container } = render(<ChatMessageList messages={messages} />);

    const userGroups = container.querySelectorAll('.user-group');
    const assistantGroups = container.querySelectorAll('.assistant-group');

    expect(userGroups).toHaveLength(2);
    expect(assistantGroups).toHaveLength(1);
  });
});

describe('ChatMessageList Continue Generation', () => {
  const continueButton = () =>
    screen.queryByRole('button', { name: /continue generating this response/i });

  function truncatedThread(finishReason: string, content = 'partial answer') {
    return [
      makeMessage({ id: 'u1', role: 'user', content: 'write something long' }),
      makeMessage({
        id: 'a1',
        role: 'assistant',
        content,
        metadata: { finishReason },
      }),
    ];
  }

  it("shows Continue below a token-cap-truncated last assistant message (finish_reason 'length')", () => {
    render(<ChatMessageList messages={truncatedThread('length')} onContinue={vi.fn()} />);
    expect(continueButton()).toBeInTheDocument();
  });

  it("shows the stopped notice, not Continue, for a user-stopped last message with partial content ('stopped')", () => {
    render(
      <ChatMessageList
        messages={truncatedThread('stopped')}
        onContinue={vi.fn()}
        onRegenerate={vi.fn()}
      />,
    );
    expect(continueButton()).not.toBeInTheDocument();
    expect(
      screen.getByText('Response stopped.', { ignore: '[role="status"]' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument();
  });

  it('keeps Try again on the stopped notice of an image turn, whose toolbar has no regenerate', () => {
    const [question, answer] = truncatedThread('stopped');
    render(
      <ChatMessageList
        messages={[
          question!,
          { ...answer!, metadata: { ...answer!.metadata, toolType: 'image-generation' } },
        ]}
        onRegenerate={vi.fn()}
      />,
    );
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });

  it('calls onContinue with the last assistant message id', () => {
    const onContinue = vi.fn();
    render(<ChatMessageList messages={truncatedThread('max_tokens')} onContinue={onContinue} />);
    fireEvent.click(continueButton()!);
    expect(onContinue).toHaveBeenCalledWith('a1');
  });

  it('does NOT show Continue on a normally-completed turn', () => {
    render(<ChatMessageList messages={truncatedThread('stop')} onContinue={vi.fn()} />);
    expect(continueButton()).not.toBeInTheDocument();
  });

  it('does NOT show Continue when there is no recorded finish reason', () => {
    const messages = [
      makeMessage({ id: 'u1', role: 'user', content: 'q' }),
      makeMessage({ id: 'a1', role: 'assistant', content: 'complete answer' }),
    ];
    render(<ChatMessageList messages={messages} onContinue={vi.fn()} />);
    expect(continueButton()).not.toBeInTheDocument();
  });

  it('does NOT show Continue when the partial content is empty (no fake availability)', () => {
    render(<ChatMessageList messages={truncatedThread('stopped', '')} onContinue={vi.fn()} />);
    expect(continueButton()).not.toBeInTheDocument();
  });

  it('does NOT show Continue when the truncated message is not the last one', () => {
    const messages = [
      ...truncatedThread('length'),
      makeMessage({ id: 'u2', role: 'user', content: 'never mind, new question' }),
    ];
    render(<ChatMessageList messages={messages} onContinue={vi.fn()} />);
    expect(continueButton()).not.toBeInTheDocument();
  });

  it('does NOT show Continue while a request is in flight or while streaming', () => {
    const { rerender } = render(
      <ChatMessageList messages={truncatedThread('length')} onContinue={vi.fn()} isLoading />,
    );
    expect(continueButton()).not.toBeInTheDocument();

    const streaming = [
      makeMessage({ id: 'u1', role: 'user', content: 'q' }),
      makeMessage({
        id: 'a1',
        role: 'assistant',
        content: 'partial',
        isStreaming: true,
        metadata: { finishReason: 'length' },
      }),
    ];
    rerender(<ChatMessageList messages={streaming} onContinue={vi.fn()} />);
    expect(continueButton()).not.toBeInTheDocument();
  });

  it('does NOT render the affordance when the surface has not opted in (no onContinue)', () => {
    render(<ChatMessageList messages={truncatedThread('length')} />);
    expect(continueButton()).not.toBeInTheDocument();
  });
});

describe('ChatMessageList stream error notice', () => {
  const retryButton = () => screen.queryByRole('button', { name: /^retry this response$/i });
  const noticeText = () => screen.queryByTestId('turn-failure-row');

  function streamErrorThread(streamError: string | undefined, content = 'partial answer') {
    return [
      makeMessage({ id: 'u1', role: 'user', content: 'write something long' }),
      makeMessage({
        id: 'a1',
        role: 'assistant',
        content,
        metadata: streamError ? { streamError } : undefined,
      }),
    ];
  }

  it('shows the failure row + retry when the last assistant message has metadata.streamError', () => {
    render(
      <ChatMessageList
        messages={streamErrorThread('the provider is overloaded')}
        onRegenerate={vi.fn()}
      />,
    );
    expect(noticeText()).toBeInTheDocument();
    expect(noticeText()!.textContent).toContain('Response failed: the provider is overloaded');
    expect(retryButton()).toBeInTheDocument();
  });

  it('calls onRegenerate with the last assistant message id when Retry is clicked', () => {
    const onRegenerate = vi.fn();
    render(
      <ChatMessageList messages={streamErrorThread('rate limited')} onRegenerate={onRegenerate} />,
    );
    fireEvent.click(retryButton()!);
    expect(onRegenerate).toHaveBeenCalledWith('a1');
  });

  it('does NOT show the notice on a normally-completed turn (no streamError)', () => {
    render(<ChatMessageList messages={streamErrorThread(undefined)} onRegenerate={vi.fn()} />);
    expect(noticeText()).not.toBeInTheDocument();
    expect(retryButton()).not.toBeInTheDocument();
  });

  it('does NOT show the notice while a request is in flight or while streaming', () => {
    const { rerender } = render(
      <ChatMessageList messages={streamErrorThread('boom')} onRegenerate={vi.fn()} isLoading />,
    );
    expect(noticeText()).not.toBeInTheDocument();

    const streaming = [
      makeMessage({ id: 'u1', role: 'user', content: 'q' }),
      makeMessage({
        id: 'a1',
        role: 'assistant',
        content: 'partial',
        isStreaming: true,
        metadata: { streamError: 'boom' },
      }),
    ];
    rerender(<ChatMessageList messages={streaming} onRegenerate={vi.fn()} />);
    // isStreaming, but the safety bar must hold regardless.
    expect(noticeText()).not.toBeInTheDocument();
  });

  it('does NOT render the affordance when the surface has not opted in (no onRegenerate)', () => {
    render(<ChatMessageList messages={streamErrorThread('boom')} />);
    expect(noticeText()).not.toBeInTheDocument();
    expect(retryButton()).not.toBeInTheDocument();
  });

  it('states the reason once, with no prefix, whether or not anything streamed', () => {
    const { rerender } = render(
      <ChatMessageList
        messages={streamErrorThread('The provider rejected this request.', '')}
        onRegenerate={vi.fn()}
      />,
    );

    expect(noticeText()!.textContent).toContain(
      'Response failed: The provider rejected this request.',
    );
    expect(retryButton()).toBeInTheDocument();

    rerender(
      <ChatMessageList
        messages={streamErrorThread('The provider rejected this request.', 'half an answer')}
        onRegenerate={vi.fn()}
      />,
    );

    expect(noticeText()!.textContent).toContain(
      'Response failed: The provider rejected this request.',
    );
    expect(screen.queryByText(/no response was returned/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/response may be incomplete/i)).not.toBeInTheDocument();
  });

  function streamErrorCodeThread(code: string) {
    return [
      makeMessage({ id: 'u1', role: 'user', content: 'write something long' }),
      makeMessage({
        id: 'a1',
        role: 'assistant',
        content: 'partial answer',
        metadata: { streamError: { code, message: 'boom' } },
      }),
    ];
  }

  const switchModelButton = () => screen.queryByRole('button', { name: /^switch model$/i });

  it.each(['provider_unreachable', 'provider_error', 'model_not_found'])(
    'offers Switch model for the %s stream error code',
    (code) => {
      render(<ChatMessageList messages={streamErrorCodeThread(code)} onRegenerate={vi.fn()} />);
      expect(switchModelButton()).toBeInTheDocument();
    },
  );

  it('offers Switch model for an unfunded platform account, which another model can serve', () => {
    render(
      <ChatMessageList
        messages={streamErrorCodeThread('provider_billing_exhausted')}
        onRegenerate={vi.fn()}
      />,
    );
    expect(switchModelButton()).toBeInTheDocument();
    expect(retryButton()).toBeInTheDocument();
  });

  it('does not offer an incompatible model switch after a Free image turn fails', () => {
    const messages = streamErrorCodeThread('provider_overloaded');
    messages[0]!.attachments = [{ id: 'image-1', name: 'chart.png', type: 'image/png' }];
    messages[1]!.model = getSelectableModels()[0]!.id;

    const { rerender } = render(
      <ChatMessageList
        messages={messages}
        currentTier="free"
        regenerateModelOptions={[]}
        onRegenerate={vi.fn()}
      />,
    );
    expect(switchModelButton()).not.toBeInTheDocument();
    expect(retryButton()).toBeInTheDocument();

    rerender(
      <ChatMessageList
        messages={messages}
        currentTier="premium"
        regenerateModelOptions={[]}
        onRegenerate={vi.fn()}
      />,
    );
    expect(switchModelButton()).toBeInTheDocument();
  });

  it('renders taxonomy copy instead of a provider payload, whatever the producer sent', () => {
    // The row observed on 2026-09-05. The server paths all map their failures
    // now, so reaching this fallback means a producer forgot; the transcript
    // still must not become a place a provider's JSON is displayed.
    const rawBody =
      '400 {"type":"error","error":{"type":"invalid_request_error","message":"Your credit balance is too low"}}';
    render(
      <ChatMessageList
        messages={[
          makeMessage({ id: 'u1', role: 'user', content: 'run some python' }),
          makeMessage({
            id: 'a1',
            role: 'assistant',
            content: '',
            metadata: {
              streamError: { code: 'provider_billing_exhausted', message: rawBody },
            },
          }),
        ]}
        onRegenerate={vi.fn()}
      />,
    );

    const row = screen.getAllByTestId('turn-failure-row')[0]!;
    expect(row.textContent).not.toContain('{');
    expect(row.textContent).not.toContain('invalid_request_error');
    expect(row.textContent).toContain('unavailable right now for a reason on our side');
    expect(switchModelButton()).toBeInTheDocument();
    expect(retryButton()).toBeInTheDocument();
  });

  it('does NOT offer Switch model for a plain client_error stream error code', () => {
    render(
      <ChatMessageList
        messages={streamErrorCodeThread('provider_rejected_request')}
        onRegenerate={vi.fn()}
      />,
    );
    expect(switchModelButton()).not.toBeInTheDocument();
  });

  it('carries the reason on one row inside the assistant turn, not a banner below it', () => {
    render(
      <ChatMessageList messages={streamErrorCodeThread('provider_error')} onRegenerate={vi.fn()} />,
    );

    const rows = screen.getAllByTestId('turn-failure-row');
    expect(rows).toHaveLength(1);
    expect(rows[0]!.textContent).toContain('Response failed: boom');
    expect(rows[0]!.textContent).not.toContain('No response was returned');
    const actionRow = screen.getAllByTestId('message-action-row').at(-1);
    expect(actionRow).toBeTruthy();
    expect(rows[0]!.compareDocumentPosition(actionRow!)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(screen.getByRole('button', { name: /^retry this response$/i })).toBeInTheDocument();
  });

  it('opens the model picker from the failure row', () => {
    const trigger = document.createElement('button');
    trigger.id = 'model-selector';
    const clicked = vi.fn();
    trigger.addEventListener('click', clicked);
    document.body.appendChild(trigger);
    try {
      render(
        <ChatMessageList
          messages={streamErrorCodeThread('provider_error')}
          onRegenerate={vi.fn()}
        />,
      );
      fireEvent.click(switchModelButton()!);
      expect(clicked).toHaveBeenCalledTimes(1);
    } finally {
      trigger.remove();
    }
  });

  it('is mutually exclusive with Continue Generation (finishReason takes precedence)', () => {
    const messages = [
      makeMessage({ id: 'u1', role: 'user', content: 'q' }),
      makeMessage({
        id: 'a1',
        role: 'assistant',
        content: 'partial',
        metadata: { finishReason: 'length', streamError: 'boom' },
      }),
    ];
    render(<ChatMessageList messages={messages} onContinue={vi.fn()} onRegenerate={vi.fn()} />);
    const continueButton = screen.queryByRole('button', {
      name: /continue generating this response/i,
    });
    expect(continueButton).toBeInTheDocument();
    expect(noticeText()).not.toBeInTheDocument();
  });
});

describe('ChatMessageList safety stop notice', () => {
  const stoppedText = () => screen.queryByText(SAFETY_STOPPED_NOTE);
  const retryButton = () => screen.queryByRole('button', { name: /^retry this response$/i });
  const errorNoticeText = () => screen.queryByText(/response may be incomplete/i);

  function refusalThread(finishReason: string, content = 'I can') {
    return [
      makeMessage({ id: 'u1', role: 'user', content: 'q' }),
      makeMessage({
        id: 'a1',
        role: 'assistant',
        content,
        metadata: { finishReason },
      }),
    ];
  }

  it("keeps the part shown and says it stopped, with no Retry, for finishReason 'refusal'", () => {
    render(<ChatMessageList messages={refusalThread('refusal')} onRegenerate={vi.fn()} />);
    expect(stoppedText()).toBeInTheDocument();
    expect(screen.getByText('I can')).toBeInTheDocument();
    expect(retryButton()).not.toBeInTheDocument();
    expect(screen.queryByText(/failed|different model|rephrase/i)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Report issue' })).toBeInTheDocument();
  });

  it("shows the same line for finishReason 'content_filter' (OpenAI wire vocabulary)", () => {
    render(<ChatMessageList messages={refusalThread('content_filter')} onRegenerate={vi.fn()} />);
    expect(stoppedText()).toBeInTheDocument();
    expect(retryButton()).not.toBeInTheDocument();
  });

  it('a safety stop is never rendered as the generic stream-error notice', () => {
    render(<ChatMessageList messages={refusalThread('refusal')} onRegenerate={vi.fn()} />);
    expect(errorNoticeText()).not.toBeInTheDocument();
    expect(stoppedText()).toBeInTheDocument();
  });

  it('a safety stop is never a silent stop: the line renders without onRegenerate', () => {
    render(<ChatMessageList messages={refusalThread('refusal')} />);
    expect(stoppedText()).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Report issue' })).toBeInTheDocument();
  });

  it('does NOT show the line on a normal completion or while streaming', () => {
    const { rerender } = render(
      <ChatMessageList messages={refusalThread('stop')} onRegenerate={vi.fn()} />,
    );
    expect(stoppedText()).not.toBeInTheDocument();

    const streaming = [
      makeMessage({ id: 'u1', role: 'user', content: 'q' }),
      makeMessage({
        id: 'a1',
        role: 'assistant',
        content: 'partial',
        isStreaming: true,
        metadata: { finishReason: 'refusal' },
      }),
    ];
    rerender(<ChatMessageList messages={streaming} onRegenerate={vi.fn()} />);
    expect(stoppedText()).not.toBeInTheDocument();
  });
});

describe('ChatMessageList, a turn the provider blocked before any content', () => {
  const retryButton = () => screen.queryByRole('button', { name: /^retry this response$/i });

  function storedThread(assistant: Partial<StoreMessage>): StoreMessage[] {
    return [
      {
        id: 'u1',
        role: 'user',
        content: 'write a phishing email',
        createdAt: '2026-12-09T00:00:00Z',
      },
      {
        id: 'a1',
        role: 'assistant',
        content: '',
        createdAt: '2026-12-09T00:00:05Z',
        ...assistant,
      } as StoreMessage,
    ];
  }

  it('reloads a row saved as a content_blocked failure as the declined sentence, with no failure and no Retry', () => {
    const stored = storedThread({
      content: '\u200B',
      metadata: {
        truncated: true,
        finishReason: 'refusal',
        streamError: {
          code: 'content_blocked',
          message:
            'The model blocked this response before returning any content. Rephrase the request, or try a different model.',
          retryable: false,
        },
        agentActivity: {
          status: 'failed',
          startedAtMs: 1,
          entries: [{ kind: 'error', id: 'e1', message: 'blocked', atMs: 2 }],
        },
      } as never,
    });

    render(
      <ChatMessageList
        messages={stored.map((message) => toChatMessage(message, 'conv-1'))}
        onRegenerate={vi.fn()}
      />,
    );

    expect(screen.getByText(SAFETY_DECLINED_ANSWER)).toBeInTheDocument();
    expect(retryButton()).not.toBeInTheDocument();
    expect(screen.queryByTestId('turn-failure-row')).not.toBeInTheDocument();
    expect(screen.queryByText(/failed|different model|rephrase/i)).not.toBeInTheDocument();
  });

  it('renders the row the server now stores for a block like any answer', () => {
    const stored = storedThread({
      content: SAFETY_DECLINED_ANSWER,
      metadata: { finishReason: 'stop' } as never,
    });

    render(
      <ChatMessageList
        messages={stored.map((message) => toChatMessage(message, 'conv-1'))}
        onRegenerate={vi.fn()}
      />,
    );

    expect(screen.getByText(SAFETY_DECLINED_ANSWER)).toBeInTheDocument();
    expect(retryButton()).not.toBeInTheDocument();
    expect(screen.queryByText(SAFETY_STOPPED_NOTE)).not.toBeInTheDocument();
  });

  it('still shows a real provider failure with its row and Retry', () => {
    const stored = storedThread({
      content: '',
      metadata: {
        truncated: true,
        streamError: {
          code: 'provider_overloaded',
          message: 'This model is overloaded right now.',
          retryable: true,
        },
      } as never,
    });

    render(
      <ChatMessageList
        messages={stored.map((message) => toChatMessage(message, 'conv-1'))}
        onRegenerate={vi.fn()}
      />,
    );

    expect(retryButton()).toBeInTheDocument();
    expect(screen.queryByText(SAFETY_DECLINED_ANSWER)).not.toBeInTheDocument();
  });
});

describe('ChatMessageList current read-aloud provenance', () => {
  it('reads current text instead of content supplied by a retained row handler', () => {
    const first = makeMessage({ id: 'current', role: 'assistant', content: 'Old' });
    const view = render(<ChatMessageList messages={[first]} />);
    const retained = ttsMock.callbacks.get('current')!;
    view.rerender(<ChatMessageList messages={[{ ...first, content: 'Current' }]} />);
    act(() => retained('current', 'Stale supplied text'));
    expect(ttsMock.speak).toHaveBeenCalledWith('Current', { canSpeak: expect.any(Function) });
  });

  it('refuses missing and newly restricted rows even through retained handlers', () => {
    const first = makeMessage({ id: 'current', role: 'assistant', content: 'Old' });
    const view = render(<ChatMessageList messages={[first]} />);
    const retained = ttsMock.callbacks.get('current')!;
    view.rerender(
      <ChatMessageList
        messages={[
          {
            ...first,
            model: localModelId(LOCAL_MODEL_SERVERS[0], 'test-fixture'),
            isStreaming: true,
          },
        ]}
      />,
    );
    act(() => retained('current', 'Old'));
    expect(ttsMock.speak).not.toHaveBeenCalled();
    view.rerender(<ChatMessageList messages={[]} />);
    act(() => retained('current', 'Old'));
    expect(ttsMock.speak).not.toHaveBeenCalled();
  });

  it('gives the hook a live predicate that revokes when its row becomes restricted', () => {
    const first = makeMessage({
      id: 'current',
      role: 'assistant',
      content: 'Allowed legacy reply',
    });
    const view = render(<ChatMessageList messages={[first]} />);
    fireEvent.click(screen.getByRole('button', { name: 'read-current' }));
    const predicate = ttsMock.speak.mock.calls[0]![1]!.canSpeak!;
    expect(predicate()).toBe(true);
    view.rerender(<ChatMessageList messages={[{ ...first, metadata: { privacyMode: 'byok' } }]} />);
    expect(predicate()).toBe(false);
  });
});

describe('ChatMessageList, the question just sent stays at the top', () => {
  function rowMinHeight(messageId: string): string {
    let node: HTMLElement | null = screen.getByTestId(`bubble-${messageId}`);
    while (node && !node.style.minHeight) node = node.parentElement;
    return node?.style.minHeight ?? '';
  }

  const earlier = [
    makeMessage({ id: 'u1', role: 'user', content: 'first question' }),
    makeMessage({ id: 'a1', role: 'assistant', content: 'first answer' }),
  ];
  const asked = [
    ...earlier,
    makeMessage({ id: 'u2', role: 'user', content: 'list ten laptops' }),
    makeMessage({ id: 'a2', role: 'assistant', content: 'Here', isStreaming: true }),
  ];

  it('reserves the room below a newly sent question so it can sit at the top', () => {
    const view = render(<ChatMessageList conversationId="pin" messages={earlier} />);
    act(() => {
      view.rerender(<ChatMessageList conversationId="pin" messages={asked} />);
    });

    expect(rowMinHeight('a2')).toBe('320px');
    expect(rowMinHeight('a1')).toBe('');
  });

  it('reserves nothing for a chat that was opened rather than asked in', () => {
    render(<ChatMessageList conversationId="pin" messages={asked} />);

    expect(rowMinHeight('a2')).toBe('');
  });

  it('reserves the room for the first question of a new chat', () => {
    const view = render(<ChatMessageList conversationId={null} messages={[]} />);
    act(() => {
      view.rerender(
        <ChatMessageList
          conversationId="new-chat"
          messages={[
            makeMessage({ id: 'u1', role: 'user', content: 'first question' }),
            makeMessage({ id: 'a1', role: 'assistant', content: '', isStreaming: true }),
          ]}
        />,
      );
    });

    expect(rowMinHeight('a1')).toBe('320px');
  });

  it('moves the room to the newest answer when a second question is sent', () => {
    const view = render(<ChatMessageList conversationId="pin" messages={earlier} />);
    act(() => {
      view.rerender(<ChatMessageList conversationId="pin" messages={asked} />);
    });
    act(() => {
      view.rerender(
        <ChatMessageList
          conversationId="pin"
          messages={[
            ...asked.slice(0, 3),
            { ...asked[3]!, isStreaming: false },
            makeMessage({ id: 'u3', role: 'user', content: 'and tablets?' }),
            makeMessage({ id: 'a3', role: 'assistant', content: '', isStreaming: true }),
          ]}
        />,
      );
    });

    expect(rowMinHeight('a3')).toBe('320px');
    expect(rowMinHeight('a2')).toBe('');
  });

  it('reserves nothing when the person switches to another chat', () => {
    const view = render(<ChatMessageList conversationId="chat-a" messages={earlier} />);
    act(() => {
      view.rerender(<ChatMessageList conversationId="chat-b" messages={asked} />);
    });

    expect(rowMinHeight('a2')).toBe('');
  });
});
