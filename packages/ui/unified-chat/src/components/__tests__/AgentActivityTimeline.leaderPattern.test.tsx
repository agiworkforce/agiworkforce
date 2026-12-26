import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AgentActivityEntry, AgentActivityState } from '@agiworkforce/client-runtime';
import { AgentActivityTimeline } from '../AgentActivityTimeline';

afterEach(cleanup);

const SEARCH: AgentActivityEntry = {
  kind: 'tool',
  id: 'tool:search-1',
  toolCallId: 'search-1',
  name: 'web_search',
  category: 'web-search',
  summary: 'Searching the web',
  status: 'completed',
  input: { query: 'vector databases' },
  query: 'vector databases',
  startedAtMs: 1_100,
  completedAtMs: 2_000,
  elapsedMs: 900,
  sources: [
    { url: 'https://github.com/milvus-io/milvus', title: 'Milvus' },
    { url: 'https://qdrant.tech/', title: 'Qdrant' },
    { url: 'https://www.trychroma.com/', title: 'Chroma' },
    { url: 'https://weaviate.io/', title: 'Weaviate' },
  ],
};

const FETCH: AgentActivityEntry = {
  kind: 'tool',
  id: 'tool:fetch-1',
  toolCallId: 'fetch-1',
  name: 'web_fetch',
  category: 'web-fetch',
  summary: 'Fetching vdf.ai',
  status: 'completed',
  input: { url: 'https://vdf.ai/blog/qdrant-vs-milvus' },
  query: 'https://vdf.ai/blog/qdrant-vs-milvus',
  startedAtMs: 2_100,
  completedAtMs: 2_900,
  elapsedMs: 810,
};

function run(overrides: Partial<AgentActivityState> = {}): AgentActivityState {
  return {
    schemaVersion: 1,
    sessionId: 'session-1',
    turnId: 'turn-1',
    lastSequence: 6,
    status: 'completed',
    startedAtMs: 1_000,
    updatedAtMs: 17_000,
    completedAtMs: 17_000,
    entries: [SEARCH, FETCH],
    ...overrides,
  };
}

function summaryButton(): HTMLElement {
  return screen.getByRole('button', { name: /agent activity/i });
}

function summaryLabel(): HTMLElement {
  return summaryButton().querySelector('[data-activity-label]') as HTMLElement;
}

describe('the finished work row, collapsed', () => {
  it('reads "Worked for 16s" with the chevron right after it and nothing in front', () => {
    render(<AgentActivityTimeline activity={run()} />);

    const button = summaryButton();
    expect(summaryLabel().textContent).toBe('Worked for 16s');
    expect(button.firstElementChild).toBe(summaryLabel());
    const chevron = summaryLabel().nextElementSibling;
    expect(chevron?.hasAttribute('data-activity-chevron')).toBe(true);
    expect(chevron?.nextElementSibling).toBeNull();
    expect(chevron?.classList.contains('rotate-90')).toBe(false);
    expect(button.querySelectorAll('svg')).toHaveLength(1);
    expect(button.querySelector('[data-testid="source-favicon-stack"]')).toBeNull();
    expect(button.querySelector('img')).toBeNull();
    expect(button.className).toContain('inline-flex');
    expect(button.className).not.toMatch(/(^|\s)(flex-1|w-full)(\s|$)/);
    expect(button.className).toContain('focus-visible:ring-2');
    expect(button.className).toContain('pointer-coarse:min-h-11');
    expect(summaryLabel().classList.contains('chat-activity-shimmer')).toBe(false);
  });

  it('formats minutes and seconds', () => {
    render(<AgentActivityTimeline activity={run({ completedAtMs: 73_000 })} />);
    expect(summaryLabel().textContent).toBe('Worked for 1m 12s');
  });

  it('renders no row for a plain answer with no steps', () => {
    const { container } = render(
      <AgentActivityTimeline
        activity={run({ completedAtMs: 1_400, updatedAtMs: 1_400, entries: [] })}
      />,
    );
    expect(container.querySelector('section')).toBeNull();
  });
});

describe('the finished work row, expanded', () => {
  it('puts the opening sentence first, then quiet past-tense rows with favicons and no durations', () => {
    const { container } = render(
      <AgentActivityTimeline
        activity={run()}
        notes={["I'll compare adoption signals and check each project's latest release."]}
      />,
    );
    fireEvent.click(summaryButton());

    expect(summaryButton().getAttribute('aria-expanded')).toBe('true');
    expect(summaryLabel().nextElementSibling?.classList.contains('rotate-90')).toBe(true);

    const rows = screen.getByTestId('agent-activity-rows');
    expect(rows.firstElementChild?.getAttribute('data-testid')).toBe('activity-note');
    expect(rows.firstElementChild?.className).toContain('text-foreground');
    expect(rows.className).not.toMatch(/border|ps-|ms-/);

    const search = screen.getByRole('button', { name: 'Searched the web' });
    const stack = search.querySelector('[data-testid="source-favicon-stack"]');
    expect(stack?.querySelectorAll('img')).toHaveLength(3);
    const words = search.querySelector('.inline-tool-call__label');
    expect(search.firstElementChild).toBe(words);
    expect(words?.nextElementSibling?.contains(stack ?? null)).toBe(true);

    const read = screen.getByRole('button', { name: 'Read vdf.ai' });
    expect(read.querySelector('img')?.getAttribute('src')).toContain('vdf.ai');
    expect(read.querySelector('[data-badge-kind="letter"]')).toBeNull();
    expect(
      container.querySelector('[data-badge-kind="letter"], [data-badge-kind="glyph"]'),
    ).toBeNull();

    expect(rows.textContent).not.toMatch(/\d+ms|\d+\.\d+s/);
    expect(rows.lastElementChild?.textContent).toBe('Read vdf.ai');
    expect(rows.textContent).not.toContain('https://vdf.ai');
    expect(screen.queryByRole('button', { name: 'Copy' })).toBeNull();

    fireEvent.click(read);
    expect(screen.getByRole('region', { name: 'Read vdf.ai details' }).textContent).toContain(
      'https://vdf.ai/blog/qdrant-vs-milvus',
    );
  });

  it('falls back to a neutral globe, never a letter, when a favicon fails', () => {
    render(<AgentActivityTimeline activity={run({ entries: [FETCH] })} defaultExpanded />);
    const read = screen.getByRole('button', { name: 'Read vdf.ai' });
    const img = read.querySelector('img') as HTMLImageElement;
    fireEvent.error(img);
    expect(read.querySelector('img')).toBeNull();
    expect(read.querySelector('[data-favicon-fallback]')).not.toBeNull();
    expect(read.textContent).toBe('Read vdf.ai');
  });

  it('opens a code step to a code card with its language and copy control', () => {
    render(
      <AgentActivityTimeline
        defaultExpanded
        activity={run({
          entries: [
            {
              kind: 'tool',
              id: 'tool:code-1',
              toolCallId: 'code-1',
              name: 'execute_code',
              category: 'code-execution',
              summary: 'Analyzing',
              status: 'completed',
              input: { language: 'python', code: 'print(1)' },
              startedAtMs: 1_100,
              completedAtMs: 2_000,
            },
            SEARCH,
          ],
        })}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Analyzed' }));
    const details = screen.getByRole('region', { name: 'Analyzed details' });
    expect(details.querySelector('.code-block-lang-label')?.textContent).toBe('Python');
    expect(details.textContent).not.toContain('Request');
    expect(screen.getByRole('button', { name: 'Copy code' })).toBeTruthy();
    expect(details.className).not.toMatch(/border|bg-/);
  });
});

describe('the running status line', () => {
  it('starts as Thinking, then the live step replaces it in the same slot with a sweep', () => {
    vi.useFakeTimers();
    vi.setSystemTime(1_200);
    try {
      const fetching = run({
        status: 'running',
        completedAtMs: undefined,
        entries: [{ ...FETCH, status: 'running', completedAtMs: undefined }],
      });
      const { container } = render(<AgentActivityTimeline activity={fetching} />);
      expect(summaryLabel().textContent).toBe('Thinking');
      expect(summaryButton().firstElementChild?.hasAttribute('data-running-ring')).toBe(true);
      expect(summaryButton().children[1]).toBe(summaryLabel());

      act(() => {
        vi.advanceTimersByTime(1_000);
      });
      act(() => {
        vi.advanceTimersByTime(500);
      });
      expect(summaryLabel().textContent).toMatch(/^Reading vdf\.ai( \ds)?$/);
      expect(summaryLabel().classList.contains('chat-activity-shimmer')).toBe(true);
      expect(summaryButton().querySelector('img')).toBeNull();
      expect(summaryButton().querySelectorAll('svg')).toHaveLength(1);
      expect(summaryLabel().nextElementSibling?.hasAttribute('data-activity-chevron')).toBe(true);
      expect(container.querySelectorAll('[data-activity-label]')).toHaveLength(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps the chevron right after a running label that can expand, and honours reduced motion', () => {
    render(
      <AgentActivityTimeline
        activity={run({
          status: 'running',
          completedAtMs: undefined,
          entries: [SEARCH, { ...FETCH, status: 'running', completedAtMs: undefined }],
        })}
      />,
    );
    const chevron = summaryLabel().nextElementSibling;
    expect(chevron?.hasAttribute('data-activity-chevron')).toBe(true);
    expect(chevron?.getAttribute('class')).toContain('motion-reduce:transition-none');
    expect(summaryLabel().classList.contains('chat-activity-shimmer')).toBe(true);
  });

  it('keeps Worked for until the turn ends: while the answer streams it says it is writing, with the time beside it', () => {
    vi.useFakeTimers();
    vi.setSystemTime(13_000);
    try {
      render(
        <AgentActivityTimeline
          activity={run({
            status: 'running',
            completedAtMs: undefined,
            entries: [
              FETCH,
              {
                kind: 'progress',
                id: 'progress:generation:1',
                progressId: 'generation',
                summary: 'Writing response',
                status: 'running',
                startedAtMs: 3_000,
              },
            ],
          })}
        />,
      );
      expect(summaryLabel().textContent).toBe('Writing response 10s');
      expect(summaryLabel().classList.contains('chat-activity-shimmer')).toBe(false);
      act(() => {
        vi.advanceTimersByTime(2_000);
      });
      expect(summaryLabel().textContent).toBe('Writing response 12s');
      const live = document.querySelector('[aria-live="polite"]');
      expect(live?.textContent).toBe('Agent working: writing the answer');
      act(() => {
        vi.advanceTimersByTime(3_000);
      });
      expect(live?.textContent).toBe('Agent working: writing the answer');
      fireEvent.click(summaryButton());
      expect(screen.getAllByText(/^Writing response/)).toHaveLength(1);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('stopped and failed runs', () => {
  it('says a stopped run stopped in words', () => {
    render(<AgentActivityTimeline activity={run({ status: 'cancelled', entries: [FETCH] })} />);
    expect(summaryLabel().textContent).toBe('Stopped, Read vdf.ai');
    expect(summaryLabel().className).not.toContain('text-danger-text');
  });

  it('colours only a failed run with the danger token', () => {
    render(
      <AgentActivityTimeline
        activity={run({
          status: 'failed',
          entries: [{ ...FETCH, status: 'failed', error: 'timeout' }],
        })}
        failureReason="The page did not load."
      />,
    );
    expect(summaryLabel().className).toContain('text-danger-text');
    expect(summaryLabel().textContent).toContain('The page did not load.');
    expect(summaryButton().firstElementChild).toBe(summaryLabel());
  });
});

describe('reasoning folded into the one work row', () => {
  it('reads "Thought for 16s" as the only line when the turn ran no steps', () => {
    const { container } = render(
      <AgentActivityTimeline
        activity={run({ entries: [] })}
        reasoning={[
          {
            id: 'r1',
            content: 'Weighing the three options.',
            isStreaming: false,
            startedAtMs: 1_000,
            durationSeconds: 16,
          },
        ]}
      />,
    );
    expect(container.querySelectorAll('section')).toHaveLength(1);
    expect(summaryLabel().textContent).toBe('Thought for 16s');
    fireEvent.click(summaryButton());
    const reasoningRow = screen.getByRole('button', { name: 'Thought for 16s' });
    expect(screen.queryByText('Weighing the three options.')).toBeNull();
    fireEvent.click(reasoningRow);
    expect(screen.getByText('Weighing the three options.')).toBeTruthy();
  });

  it('keeps "Worked for" when steps ran and places each thought before the step that followed it', () => {
    render(
      <AgentActivityTimeline
        activity={run()}
        reasoning={[
          {
            id: 'r1',
            content: 'Plan the search.',
            isStreaming: false,
            startedAtMs: 1_000,
            durationSeconds: 3,
          },
          {
            id: 'r2',
            content: 'Pick a page.',
            isStreaming: false,
            startedAtMs: 2_050,
            durationSeconds: 2,
          },
        ]}
      />,
    );
    expect(summaryLabel().textContent).toBe('Worked for 16s');
    fireEvent.click(summaryButton());
    const rows = screen.getByTestId('agent-activity-rows');
    const order = Array.from(rows.children, (child) => child.textContent);
    expect(order).toEqual(['Thought for 3s', 'Searched the web', 'Thought for 2s', 'Read vdf.ai']);
  });

  it('renders nothing for reasoning that arrived empty', () => {
    const { container } = render(
      <AgentActivityTimeline
        activity={run({ entries: [] })}
        reasoning={[{ id: 'r1', content: '  ', isStreaming: false, startedAtMs: 1_000 }]}
      />,
    );
    expect(container.querySelector('section')).toBeNull();
  });
});

describe('the sources row', () => {
  it('reads "Found N sources" and keeps the query for its opened state', () => {
    render(
      <AgentActivityTimeline
        defaultExpanded
        activity={run({
          entries: [
            FETCH,
            {
              kind: 'sources',
              id: 'sources:1',
              toolCallId: 'search-1',
              query: 'vector databases',
              sources: [
                { url: 'https://qdrant.tech/', title: 'Qdrant' },
                { url: 'https://weaviate.io/', title: 'Weaviate' },
              ],
              emittedAtMs: 2_000,
            },
          ],
        })}
      />,
    );
    const row = screen.getByRole('button', { name: 'Found 2 results' });
    expect(screen.queryByText(/vector databases/)).toBeNull();
    fireEvent.click(row);
    expect(row.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByText('vector databases')).toBeTruthy();
  });
});

describe('the live label sequence', () => {
  it('never says Working between steps, holds each label a second and counts once a second has passed', () => {
    vi.useFakeTimers();
    vi.setSystemTime(1_000);
    try {
      const searching = run({
        status: 'running',
        startedAtMs: 1_000,
        completedAtMs: undefined,
        entries: [{ ...SEARCH, status: 'running', completedAtMs: undefined, startedAtMs: 1_000 }],
      });
      const { rerender } = render(<AgentActivityTimeline activity={searching} />);
      expect(summaryLabel().textContent).toBe('Thinking');
      act(() => {
        vi.advanceTimersByTime(1_100);
      });
      expect(summaryLabel().textContent).toMatch(/^Searching the web( \ds)?$/);

      const between = run({
        status: 'running',
        startedAtMs: 1_000,
        completedAtMs: undefined,
        entries: [SEARCH],
      });
      rerender(<AgentActivityTimeline activity={between} />);
      expect(summaryLabel().textContent).toMatch(/^Searching the web( \ds)?$/);
      act(() => {
        vi.advanceTimersByTime(1_000);
      });
      expect(summaryLabel().textContent).toMatch(/^Searching the web( \ds)?$/);
      act(() => {
        vi.advanceTimersByTime(500);
      });
      expect(summaryLabel().textContent).toMatch(/^Thinking( \ds)?$/);
      expect(summaryButton().textContent).not.toMatch(/Working/);

      const reading = run({
        status: 'running',
        startedAtMs: 1_000,
        completedAtMs: undefined,
        entries: [
          SEARCH,
          { ...FETCH, status: 'running', completedAtMs: undefined, startedAtMs: 3_100 },
        ],
      });
      rerender(<AgentActivityTimeline activity={reading} />);
      act(() => {
        vi.advanceTimersByTime(1_000);
      });
      expect(summaryLabel().textContent).toMatch(/^Reading vdf\.ai( 1s)?$/);
      act(() => {
        vi.advanceTimersByTime(5_000);
      });
      expect(summaryLabel().textContent).toBe('Reading vdf.ai 6s');
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('cited sources', () => {
  it('leads the search row with the cited sites and prints no retrieved count', () => {
    render(
      <AgentActivityTimeline
        activity={run({ entries: [SEARCH] })}
        sourceCount={1}
        citedSourceUrls={['https://weaviate.io/']}
        defaultExpanded
      />,
    );
    expect(summaryLabel().textContent).toBe('Searched the web, 1 source');
    const row = screen.getByRole('button', { name: 'Searched the web' });
    const favicons = Array.from(row.querySelectorAll('img'), (img) => img.getAttribute('src'));
    expect(favicons[0]).toContain('weaviate.io');
    expect(document.body.textContent).not.toMatch(/4 sources/);
  });
});
