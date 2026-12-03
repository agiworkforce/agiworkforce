import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

vi.mock('@/lib/client/csrf', async (importOriginal) => ({
  ...(await importOriginal()),
  addCsrfHeaders: vi.fn(async (base?: Record<string, string>) => base ?? {}),
}));

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { MessageBubble } from '../MessageBubble';

const STARTED = Date.parse('2026-11-26T10:00:00.000Z');
const RESULTS = ['a', 'b', 'c', 'd'].map((key) => ({
  url: `https://example.com/${key}`,
  title: `Source ${key}`,
  snippet: '',
}));

function searchedAnswer(research: boolean) {
  return {
    id: 'assistant-1',
    role: 'assistant' as const,
    content: 'Pilot lines reached 2 GWh [1].',
    isStreaming: false,
    timestamp: new Date(STARTED),
    sessionId: 'conv-1',
    metadata: {
      searchResults: RESULTS,
      ...(research
        ? { research: { phase: 'complete', sources: RESULTS.length, elapsedMs: 9_000, steps: [] } }
        : {}),
      agentActivity: {
        schemaVersion: 1,
        sessionId: 'conv-1',
        turnId: 'turn-1',
        lastSequence: 3,
        status: 'completed',
        startedAtMs: STARTED,
        updatedAtMs: STARTED + 9_000,
        completedAtMs: STARTED + 9_000,
        entries: [
          {
            kind: 'tool',
            id: 'tool:search-1',
            toolCallId: 'search-1',
            name: 'web_search',
            category: 'web-search',
            summary: 'Searching the web',
            status: 'completed',
            startedAtMs: STARTED,
            completedAtMs: STARTED + 2_000,
            sources: RESULTS,
          },
        ],
      },
    },
  };
}

function searchedRowLabel(): string {
  return (
    screen
      .getAllByRole('button', { name: /agent activity/i })
      .map((button) => button.textContent ?? '')
      .find((text) => text.startsWith('Searched the web')) ?? ''
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({ ok: true, status: 200, json: async () => ({}) })),
  );
});

describe('the searched-the-web row source count', () => {
  it('counts every gathered source on a research answer in its research row, with no second row', () => {
    render(<MessageBubble message={searchedAnswer(true) as never} isLatestTurn />);
    expect(screen.queryByRole('button', { name: /agent activity/i })).toBeNull();
    expect(screen.getByTestId('research-activity-facts')).toHaveTextContent(
      `${RESULTS.length} sources`,
    );
    expect(
      screen.getByRole('button', { name: `View ${RESULTS.length} sources` }),
    ).toBeInTheDocument();
  });

  it('counts only the cited sources on a plain searched answer', () => {
    render(<MessageBubble message={searchedAnswer(false) as never} isLatestTurn />);
    expect(searchedRowLabel()).toBe('Searched the web · 1 source');
  });
});
