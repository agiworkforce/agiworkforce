import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';

vi.mock('@/lib/client/csrf', async (importOriginal) => ({
  ...(await importOriginal()),
  addCsrfHeaders: vi.fn(async (base?: Record<string, string>) => base ?? {}),
}));

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { MessageBubble } from '../MessageBubble';

const STARTED = Date.now();
const LABEL = 'Thinking';
const LABEL_DWELL_MS = 1_100;

function generation(summary: 'Reasoning' | 'Writing response') {
  return {
    kind: 'progress',
    id: 'progress:generation:1',
    progressId: 'generation',
    summary,
    status: 'running',
    startedAtMs: STARTED,
  };
}

function plainTurn(
  content: string,
  summary: 'Reasoning' | 'Writing response' | null,
  reasoning?: string,
) {
  return {
    id: 'assistant-1',
    role: 'assistant' as const,
    content,
    isStreaming: true,
    timestamp: new Date(STARTED),
    sessionId: 'conv-1',
    metadata: {
      reasoningRequested: true,
      ...(reasoning
        ? { thinkingContent: reasoning, isThinkingStreaming: summary === 'Reasoning' && !content }
        : {}),
      agentActivity: {
        schemaVersion: 1,
        sessionId: 'conv-1',
        turnId: 'turn-1',
        lastSequence: 3,
        status: 'running',
        startedAtMs: STARTED,
        updatedAtMs: STARTED,
        entries: summary === null ? [PREPARING] : [generation(summary)],
      },
    },
  };
}

const PREPARING = {
  kind: 'progress',
  id: 'progress:preparing',
  progressId: 'preparing',
  summary: 'Preparing',
  status: 'running',
  startedAtMs: STARTED,
};

function proseContaining(text: string) {
  return (_: string, element: Element | null) =>
    Boolean(element?.classList.contains('message-text') && element.textContent?.includes(text));
}

function aboveProse(): string {
  const prose = screen.getByText(proseContaining('Red, yellow'));
  const bubble = prose?.parentElement?.parentElement;
  if (!prose || !bubble) return '';
  const parts: string[] = [];
  for (const child of Array.from(bubble.children)) {
    if (child.contains(prose)) break;
    parts.push(child.outerHTML);
  }
  return parts.join('');
}

function labelCount(): number {
  return screen.queryAllByText(LABEL).length;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({ ok: true, status: 200, json: async () => ({}) })),
  );
});

afterEach(() => {
  vi.useRealTimers();
});

describe('the waiting label of a plain streaming answer', () => {
  it('shows once until text is on screen and never comes back after it', async () => {
    const { rerender } = render(
      <MessageBubble message={plainTurn('', 'Reasoning') as never} isLatestTurn />,
    );
    expect(labelCount()).toBe(1);

    rerender(<MessageBubble message={plainTurn('', 'Writing response') as never} isLatestTurn />);
    expect(labelCount()).toBe(1);

    rerender(
      <MessageBubble
        message={plainTurn('Red, yellow and', 'Writing response') as never}
        isLatestTurn
      />,
    );
    await screen.findByText(proseContaining('Red, yellow and'));
    expect(labelCount()).toBe(0);

    rerender(
      <MessageBubble message={plainTurn('Red, yellow and', 'Reasoning') as never} isLatestTurn />,
    );
    expect(labelCount()).toBe(0);

    rerender(
      <MessageBubble
        message={plainTurn('Red, yellow and blue mix ', 'Writing response') as never}
        isLatestTurn
      />,
    );
    expect(labelCount()).toBe(0);
    expect(screen.queryByRole('region', { name: 'Agent activity' })).toBeNull();
  });

  it('keeps the label away from text when the turn carries reasoning', async () => {
    const reasoning = 'Mixing primaries in paint.';
    const { rerender } = render(
      <MessageBubble message={plainTurn('', 'Reasoning', reasoning) as never} isLatestTurn />,
    );
    rerender(
      <MessageBubble
        message={plainTurn('Red, yellow and', 'Writing response', reasoning) as never}
        isLatestTurn
      />,
    );
    await screen.findByText(proseContaining('Red, yellow and'));
    expect(labelCount()).toBe(0);
    rerender(
      <MessageBubble
        message={plainTurn('Red, yellow and', 'Reasoning', reasoning) as never}
        isLatestTurn
      />,
    );
    expect(labelCount()).toBe(0);
  });

  it('changes nothing above the text once it is on screen', async () => {
    const { rerender } = render(
      <MessageBubble
        message={plainTurn('Red, yellow and', 'Writing response') as never}
        isLatestTurn
      />,
    );
    await screen.findByText(proseContaining('Red, yellow and'));
    const first = aboveProse();
    rerender(<MessageBubble message={plainTurn('Red, yellow and', null) as never} isLatestTurn />);
    expect(aboveProse()).toBe(first);
    rerender(
      <MessageBubble message={plainTurn('Red, yellow and', 'Reasoning') as never} isLatestTurn />,
    );
    expect(aboveProse()).toBe(first);
    expect(labelCount()).toBe(0);
  });

  it('keeps one live label through a reasoning turn and never says Thinking after text', async () => {
    const order = [
      reasoningTurn({ content: '', summary: 'Reasoning', thinking: true }),
      reasoningTurn({ content: 'Red, yellow and', summary: 'Writing response', thinking: false }),
      reasoningTurn({ content: 'Red, yellow and', summary: 'Reasoning', thinking: true }),
      reasoningTurn({
        content: 'Red, yellow and blue. ',
        summary: 'Writing response',
        thinking: false,
      }),
      reasoningTurn({ content: 'Red, yellow and blue. ', summary: null, thinking: false }),
      reasoningTurn({
        content: 'Red, yellow and blue.',
        summary: null,
        thinking: false,
        done: true,
      }),
    ];
    const { rerender } = render(<MessageBubble message={order[0] as never} isLatestTurn />);
    expect(liveLabels()).toEqual([LABEL]);
    for (const [index, turn] of order.slice(1).entries()) {
      rerender(<MessageBubble message={turn as never} isLatestTurn />);
      if (index === 0) {
        await screen.findByText(proseContaining('Red, yellow and'));
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
      }
      act(() => {
        vi.advanceTimersByTime(LABEL_DWELL_MS);
      });
      const labels = liveLabels();
      expect(labels.length, `step ${index + 1}: ${labels.join(' | ')}`).toBeLessThanOrEqual(1);
      expect(labels, `step ${index + 1}`).not.toContain(LABEL);
    }
    expect(liveLabels()).toEqual(['Thought for 6s']);
  });

  it('swaps to the finished label at the end without a frame holding both', async () => {
    const live = reasoningTurn({
      content: 'Red, yellow and blue. ',
      summary: 'Writing response',
      thinking: false,
    });
    const { rerender } = render(<MessageBubble message={live as never} isLatestTurn />);
    await screen.findByText(proseContaining('Red, yellow and'));
    const ending = [
      reasoningTurn({ content: 'Red, yellow and blue. ', summary: null, thinking: false }),
      reasoningTurn({
        content: 'Red, yellow and blue.',
        summary: null,
        thinking: false,
        done: true,
      }),
    ];
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    for (const turn of ending) {
      rerender(<MessageBubble message={turn as never} isLatestTurn />);
      const labels = liveLabels();
      expect(
        labels.includes(LABEL) && labels.some((label) => label.startsWith('Thought for')),
      ).toBe(false);
    }
  });
});

function reasoningTurn({
  content,
  summary,
  thinking,
  done = false,
}: {
  content: string;
  summary: 'Reasoning' | 'Writing response' | null;
  thinking: boolean;
  done?: boolean;
}) {
  return {
    id: 'assistant-1',
    role: 'assistant' as const,
    content,
    isStreaming: !done,
    timestamp: new Date(STARTED),
    sessionId: 'conv-1',
    metadata: {
      thinkingContent: 'Mixing primaries in paint.',
      isThinkingStreaming: thinking,
      thinkingStartedAt: new Date(STARTED).toISOString(),
      ...(thinking ? {} : { thinkingCompletedAt: new Date(STARTED + 6_000).toISOString() }),
      ...(thinking ? {} : { thinkingDurationSeconds: 6 }),
      agentActivity: {
        schemaVersion: 1,
        sessionId: 'conv-1',
        turnId: 'turn-1',
        lastSequence: 3,
        status: done ? 'completed' : 'running',
        startedAtMs: STARTED,
        updatedAtMs: STARTED,
        ...(done ? { completedAtMs: STARTED + 9_000 } : {}),
        entries: summary === null ? [] : [generation(summary)],
      },
    },
  };
}

function liveLabels(): string[] {
  return Array.from(document.body.querySelectorAll('*'))
    .map((element) =>
      Array.from(element.childNodes)
        .filter((node) => node.nodeType === Node.TEXT_NODE)
        .map((node) => node.textContent ?? '')
        .join('')
        .trim(),
    )
    .filter((text) => text === LABEL || text.startsWith('Thought for'));
}
