import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';

vi.mock('@/lib/client/csrf', async (importOriginal) => ({
  ...(await importOriginal()),
  addCsrfHeaders: vi.fn(async (base?: Record<string, string>) => base ?? {}),
}));

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { MessageBubble } from '../MessageBubble';

const STARTED = Date.now();

const PREPARING = {
  kind: 'progress',
  id: 'progress:preparing',
  progressId: 'preparing',
  summary: 'Preparing',
  status: 'running',
  startedAtMs: STARTED,
};

const REASONING = {
  kind: 'progress',
  id: 'progress:generation:1',
  progressId: 'generation',
  summary: 'Reasoning',
  status: 'running',
  startedAtMs: STARTED,
};

function activity(entries: unknown[], startedAtMs: number) {
  return {
    schemaVersion: 1,
    sessionId: 'conv-1',
    turnId: 'turn-1',
    lastSequence: 1,
    status: 'running',
    startedAtMs,
    updatedAtMs: startedAtMs,
    entries,
  };
}

function turn({
  content = '',
  entries,
  metadata = {},
  startedAt = STARTED,
}: {
  content?: string;
  entries?: unknown[];
  metadata?: Record<string, unknown>;
  startedAt?: number;
}) {
  return {
    id: 'assistant-1',
    role: 'assistant' as const,
    content,
    isStreaming: true,
    timestamp: new Date(startedAt),
    sessionId: 'conv-1',
    metadata: { ...(entries ? { agentActivity: activity(entries, startedAt) } : {}), ...metadata },
  } as never;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({ ok: true, status: 200, json: async () => ({}) })),
  );
});

describe('the wait before an answer starts, behind its activity row', () => {
  it('shows a skeleton and no Thinking word when the turn did not ask for reasoning', () => {
    render(
      <MessageBubble
        message={turn({ entries: [PREPARING], metadata: { reasoningRequested: false } })}
        isLatestTurn
      />,
    );
    expect(screen.getByTestId('response-skeleton')).toHaveAttribute('aria-hidden', 'true');
    expect(screen.queryByText(/Thinking/)).toBeNull();
    expect(screen.queryByTestId('activity-row-reserve')).toBeNull();
    expect(within(screen.getByTestId('response-skeleton')).queryByRole('status')).toBeNull();
  });

  it('shows no counter however long the wait runs', () => {
    render(
      <MessageBubble
        message={turn({
          entries: [PREPARING],
          metadata: { reasoningRequested: false },
          startedAt: STARTED - 95_000,
        })}
        isLatestTurn
      />,
    );
    expect(screen.getByTestId('response-skeleton')).toBeInTheDocument();
    expect(screen.queryByText(/\d+m \d+s|\d+s$/)).toBeNull();
  });

  it('treats a turn that carries no record of its request as not reasoning', () => {
    render(<MessageBubble message={turn({ entries: [PREPARING] })} isLatestTurn />);
    expect(screen.getByTestId('response-skeleton')).toBeInTheDocument();
    expect(screen.queryByText('Thinking')).toBeNull();
  });

  it('keeps the Thinking line and timer when the turn asked for reasoning', () => {
    render(
      <MessageBubble
        message={turn({
          entries: [PREPARING],
          metadata: { reasoningRequested: true },
          startedAt: STARTED - 95_000,
        })}
        isLatestTurn
      />,
    );
    expect(screen.getByText(/^Thinking 1m \d+s$/)).toHaveClass('chat-activity-shimmer');
    expect(screen.queryByTestId('response-skeleton')).toBeNull();
  });

  it('turns the skeleton into Thinking when a reasoning event arrives on an Off turn', () => {
    const { rerender } = render(
      <MessageBubble
        message={turn({ entries: [PREPARING], metadata: { reasoningRequested: false } })}
        isLatestTurn
      />,
    );
    expect(screen.getByTestId('response-skeleton')).toBeInTheDocument();

    rerender(
      <MessageBubble
        message={turn({ entries: [REASONING], metadata: { reasoningRequested: false } })}
        isLatestTurn
      />,
    );
    expect(screen.getByText('Thinking')).toBeInTheDocument();
    expect(screen.queryByTestId('response-skeleton')).toBeNull();

    rerender(
      <MessageBubble
        message={turn({
          entries: [PREPARING],
          metadata: {
            reasoningRequested: false,
            thinkingSegments: [
              {
                id: 'assistant-1-think-0',
                content: '',
                isStreaming: true,
                startedAt: new Date(STARTED).toISOString(),
                completedAt: null,
              },
            ],
          },
        })}
        isLatestTurn
      />,
    );
    expect(screen.getByText('Thinking')).toBeInTheDocument();
    expect(screen.queryByTestId('response-skeleton')).toBeNull();
  });

  it('gives way to the answer text without leaving the skeleton behind', async () => {
    const { rerender } = render(
      <MessageBubble
        message={turn({ entries: [PREPARING], metadata: { reasoningRequested: false } })}
        isLatestTurn
      />,
    );
    rerender(
      <MessageBubble
        message={turn({
          content: 'Sunlight scatters.',
          entries: [{ ...REASONING, summary: 'Writing response' }],
          metadata: { reasoningRequested: false },
        })}
        isLatestTurn
      />,
    );
    await screen.findByText((_, element) =>
      Boolean(
        element?.classList.contains('message-text') &&
        element.textContent?.includes('Sunlight scatters.'),
      ),
    );
    expect(screen.queryByTestId('response-skeleton')).toBeNull();
    expect(screen.queryByText('Thinking')).toBeNull();
  });
});

describe('the wait before an answer starts, with no activity row', () => {
  it('shows the skeleton in the answer slot when the turn did not ask for reasoning', () => {
    render(
      <MessageBubble message={turn({ metadata: { reasoningRequested: false } })} isLatestTurn />,
    );
    const skeleton = screen.getByTestId('response-skeleton');
    expect(skeleton.closest('.message-text')).not.toBeNull();
    expect(screen.queryByText(/Thinking/)).toBeNull();
  });

  it('shows the Thinking line when the turn asked for reasoning', () => {
    render(
      <MessageBubble message={turn({ metadata: { reasoningRequested: true } })} isLatestTurn />,
    );
    expect(screen.getByText('Thinking')).toHaveClass('chat-activity-shimmer');
    expect(screen.queryByTestId('response-skeleton')).toBeNull();
  });
});

describe('the wait of an image or video turn', () => {
  it.each(['image-generation', 'video-generation'])(
    'shows its own placeholder and neither the skeleton nor Thinking for %s',
    (toolType) => {
      render(
        <MessageBubble
          message={turn({
            entries: [PREPARING],
            metadata: { reasoningRequested: false, toolType, videoAspect: '16:9' },
          })}
          isLatestTurn
        />,
      );
      expect(screen.queryByTestId('response-skeleton')).toBeNull();
      expect(screen.queryByText(/Thinking/)).toBeNull();
    },
  );
});
