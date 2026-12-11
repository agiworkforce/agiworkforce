import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
type ScanModule0 = typeof import('@agiworkforce/unified-chat');

vi.mock('@/lib/client/csrf', async (importOriginal) => ({
  ...(await importOriginal()),
  addCsrfHeaders: vi.fn(async (base?: Record<string, string>) => base ?? {}),
}));

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

vi.mock('@agiworkforce/unified-chat', async (importOriginal) => {
  const actual = await importOriginal<ScanModule0>();
  return {
    ...actual,
    MarkdownRenderer: ({ content }: { content: string }) => <div>{content}</div>,
  };
});

import { MessageBubble } from '../MessageBubble';

const STARTED = Date.parse('2026-11-26T10:00:00.000Z');

function assistantTurn(entries: unknown[], isStreaming: boolean) {
  return {
    id: 'assistant-1',
    role: 'assistant' as const,
    content: '',
    isStreaming,
    timestamp: new Date(STARTED),
    sessionId: 'conv-1',
    metadata: {
      reasoningRequested: true,
      agentActivity: {
        schemaVersion: 1,
        sessionId: 'conv-1',
        turnId: 'turn-1',
        lastSequence: 0,
        status: 'running',
        startedAtMs: STARTED,
        updatedAtMs: STARTED,
        entries,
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

const SEARCH = {
  kind: 'tool',
  id: 'tool-1',
  toolCallId: 'tool-1',
  category: 'web-search',
  summary: 'Searching the web',
  status: 'running',
  startedAtMs: STARTED,
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({ ok: true, status: 200, json: async () => ({}) })),
  );
});

describe('the activity row of an answer that has only just started', () => {
  it('holds the space the status row takes, so the answer does not move when it appears', () => {
    const { rerender } = render(
      <MessageBubble message={assistantTurn([PREPARING], true) as never} isLatestTurn />,
    );

    const reserve = screen.getByTestId('activity-row-reserve');
    expect(reserve).toHaveAttribute('aria-hidden', 'true');
    expect(screen.queryByRole('region', { name: 'Agent activity' })).toBeNull();

    rerender(
      <MessageBubble message={assistantTurn([PREPARING, SEARCH], true) as never} isLatestTurn />,
    );

    expect(screen.queryByTestId('activity-row-reserve')).toBeNull();
    expect(screen.getByRole('region', { name: 'Agent activity' })).toBeInTheDocument();
  });

  it('holds nothing for a settled answer', () => {
    render(
      <MessageBubble message={assistantTurn([PREPARING], false) as never} isLatestTurn={false} />,
    );

    expect(screen.queryByTestId('activity-row-reserve')).toBeNull();
  });
});
