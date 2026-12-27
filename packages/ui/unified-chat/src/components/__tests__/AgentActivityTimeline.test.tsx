import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AgentActivityTimeline } from '../AgentActivityTimeline';
import type { AgentActivityState } from '@agiworkforce/client-runtime';

afterEach(cleanup);

function activity(overrides: Partial<AgentActivityState> = {}): AgentActivityState {
  return {
    schemaVersion: 1,
    sessionId: 'session-1',
    turnId: 'turn-1',
    lastSequence: 4,
    status: 'running',
    startedAtMs: 1_000,
    updatedAtMs: 1_900,
    entries: [
      {
        kind: 'tool',
        id: 'tool:search-1',
        toolCallId: 'search-1',
        name: 'web_search',
        category: 'web-search',
        summary: 'Searching official sources',
        status: 'running',
        input: { query: 'agent documentation' },
        startedAtMs: 1_100,
        query: 'agent documentation',
        sources: [
          {
            url: 'https://example.com/docs',
            title: 'Official agent documentation',
            snippet: 'Primary source',
          },
        ],
      },
    ],
    ...overrides,
  };
}

describe('AgentActivityTimeline', () => {
  it('keeps the live Thinking label bare, then adds a spaced counter after one second', () => {
    vi.useFakeTimers();
    vi.setSystemTime(1_500);
    try {
      const reasoning = activity({
        entries: [
          {
            kind: 'progress',
            id: 'progress:generation:1',
            progressId: 'generation',
            summary: 'Reasoning',
            status: 'running',
            startedAtMs: 1_000,
          },
        ],
      });

      render(<AgentActivityTimeline activity={reasoning} />);
      const trigger = screen.getByRole('button', { name: /agent activity/i });
      expect(trigger.textContent).toBe('Thinking');

      act(() => {
        vi.advanceTimersByTime(6_000);
      });
      expect(trigger.textContent).toMatch(/^Thinking [67]s$/);
      expect(trigger.textContent).not.toContain('·');
    } finally {
      vi.useRealTimers();
    }
  });

  it('drops the status line once the answer itself is streaming and no step ran', () => {
    const writing = activity({
      entries: [
        {
          kind: 'progress',
          id: 'progress:generation:1',
          progressId: 'generation',
          summary: 'Writing response',
          status: 'running',
          startedAtMs: 1_000,
        },
      ],
    });

    const { container } = render(<AgentActivityTimeline activity={writing} />);
    expect(container.querySelector('section')).toBeNull();
    expect(screen.queryByText(/Writing response|Thinking/)).toBeNull();
  });

  it('keeps the local pre-provider status compact until real activity arrives', () => {
    render(
      <AgentActivityTimeline
        activity={activity({
          lastSequence: -1,
          entries: [
            {
              kind: 'progress',
              id: 'progress:local-starting',
              progressId: 'local-starting',
              summary: 'Starting the task',
              status: 'running',
              startedAtMs: 1_000,
            },
          ],
        })}
      />,
    );

    const trigger = screen.getByRole('button', { name: /show agent activity/i });
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(trigger.textContent).toContain('Thinking');
    expect(screen.queryByText('Starting the task')).toBeNull();

    fireEvent.click(trigger);
    expect(screen.getAllByText('Starting the task')).toHaveLength(1);
  });

  it('shows Retrying instead of the generic local-start label for a silent retry', () => {
    render(
      <AgentActivityTimeline
        activity={activity({
          lastSequence: -1,
          entries: [
            {
              kind: 'progress',
              id: 'progress:local-starting',
              progressId: 'local-starting',
              summary: 'Retrying',
              status: 'running',
              startedAtMs: 1_000,
              isRetry: true,
            },
          ],
        })}
      />,
    );

    const trigger = screen.getByRole('button', { name: /agent activity/i });
    expect(trigger.textContent).toContain('Retrying');
    expect(trigger.textContent).not.toContain('Working');
  });

  it('reports a retry-only completed run instead of rendering nothing', () => {
    const completed = activity({
      lastSequence: -1,
      status: 'completed',
      startedAtMs: 1_000,
      completedAtMs: 4_000,
      entries: [
        {
          kind: 'progress',
          id: 'progress:local-starting',
          progressId: 'local-starting',
          summary: 'Retrying',
          status: 'completed',
          startedAtMs: 1_000,
          completedAtMs: 4_000,
          isRetry: true,
        },
      ],
    });

    render(<AgentActivityTimeline activity={completed} />);
    expect(screen.getByRole('button', { name: /show agent activity/i }).textContent).toContain(
      'Worked for 3s',
    );
  });

  it('keeps a streaming run to one line, then makes the completed trace expandable', () => {
    const { rerender } = render(<AgentActivityTimeline activity={activity()} defaultExpanded />);

    const trigger = screen.getByRole('button', { name: /agent activity/i });
    expect(trigger.hasAttribute('aria-expanded')).toBe(false);
    expect((trigger as HTMLButtonElement).disabled).toBe(true);
    expect(trigger.textContent).toContain('Searching official sources');
    expect(trigger.textContent).not.toMatch(/\d+ sources?/);
    expect(trigger.textContent).not.toMatch(/Working for|\bs\b, |Done in/i);
    expect(screen.queryByText(/Searching official sources, agent documentation/)).toBeNull();
    expect(screen.queryByText('Official agent documentation')).toBeNull();
    expect(screen.queryByText('example.com')).toBeNull();

    fireEvent.click(trigger);
    expect(screen.queryByTestId('agent-activity-rows')).toBeNull();

    rerender(
      <AgentActivityTimeline activity={activity({ status: 'completed', completedAtMs: 2_000 })} />,
    );
    const completed = screen.getByRole('button', { name: /show agent activity/i });
    expect((completed as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(completed);
    expect(screen.getByRole('button', { name: 'Searched official sources' })).toBeTruthy();
    expect(completed.getAttribute('aria-expanded')).toBe('true');
  });

  it('keeps search results out of the transcript and the query inside the opened step', () => {
    render(
      <AgentActivityTimeline activity={activity({ status: 'completed', completedAtMs: 2_000 })} />,
    );

    fireEvent.click(screen.getByRole('button', { name: /show agent activity/i }));
    expect(screen.queryByText(/, agent documentation/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Searched official sources' }));
    expect(
      screen.getByRole('region', { name: 'Searched official sources details' }).textContent,
    ).toContain('agent documentation');
    expect(screen.queryByText('Official agent documentation')).toBeNull();
    expect(screen.queryByRole('link', { name: /Official agent documentation/ })).toBeNull();
    expect(screen.queryByLabelText('Sources')).toBeNull();
  });

  it('collapses a completed run to its summary pill', () => {
    render(
      <AgentActivityTimeline activity={activity({ status: 'completed', completedAtMs: 2_000 })} />,
    );
    const trigger = screen.getByRole('button', { name: /show agent activity/i });
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByText('Official agent documentation')).toBeNull();
    expect(trigger.textContent).toContain('Searched the web');
    expect(trigger.textContent).not.toContain('Searching official sources');
    expect(trigger.textContent).not.toMatch(/Done in/i);
  });

  it('summarizes a finished turn whose last entry is a completed web search as searched, not searching', () => {
    const completedSearch = activity({
      status: 'completed',
      completedAtMs: 2_000,
      entries: [
        {
          kind: 'tool',
          id: 'tool:search-1',
          toolCallId: 'search-1',
          name: 'web_search',
          category: 'web-search',
          summary: 'Searching the web',
          status: 'completed',
          input: { query: 'example domains' },
          startedAtMs: 1_100,
          completedAtMs: 1_500,
          sources: [
            { url: 'https://example.com/a', title: 'A' },
            { url: 'https://example.com/b', title: 'B' },
          ],
        },
      ],
    });

    render(<AgentActivityTimeline activity={completedSearch} />);
    const trigger = screen.getByRole('button', { name: /show agent activity/i });
    expect(trigger.textContent).toContain('Searched the web');
    expect(trigger.textContent).not.toContain('Searching the web');
    fireEvent.click(trigger);
    const searchRow = screen.getByRole('button', { name: 'Searched the web' });
    expect(searchRow.textContent).toBe('Searched the web');
    expect(screen.getByTestId('agent-activity-rows').textContent).not.toContain('Done');
    const favicons = searchRow.querySelector('[data-testid="source-favicon-stack"]');
    expect(favicons).toBeTruthy();
    expect(searchRow.querySelectorAll('[data-testid="source-favicon-stack"] > *')).toHaveLength(1);
    // Icons come through AGI's own route, so no third party learns which sites a step read.
    expect(
      searchRow.querySelector('[data-testid="source-favicon-stack"] img')?.getAttribute('src'),
    ).toMatch(/^\/api\/favicon\?domain=/);
    const label = searchRow.querySelector('.inline-tool-call__label');
    expect(searchRow.firstElementChild).toBe(label);
    expect(label?.nextElementSibling?.contains(favicons)).toBe(true);
    expect(searchRow.lastElementChild?.classList.contains('inline-tool-call__chevron')).toBe(true);
    expect(
      searchRow.querySelector('[data-badge-kind="glyph"], [data-badge-kind="letter"]'),
    ).toBeNull();
    expect(searchRow.className).toContain('focus-visible:ring-2');
    expect(searchRow.className).toContain('pointer-coarse:min-h-11');
    expect(screen.queryByRole('button', { name: 'Copy' })).toBeNull();
    expect(screen.queryByText(/\d+(\.\d+)?m?s$/)).toBeNull();
  });

  it('names a search still marked running in a finished run as searched, with its favicons', () => {
    render(
      <AgentActivityTimeline
        activity={activity({
          status: 'completed',
          completedAtMs: 2_000,
          entries: [
            {
              kind: 'tool',
              id: 'tool:search-1',
              toolCallId: 'search-1',
              name: 'web_search',
              category: 'web-search',
              summary: 'Searching the web',
              status: 'running',
              input: { query: 'example domains' },
              startedAtMs: 1_100,
              sources: [{ url: 'https://example.com/a', title: 'A' }],
            },
          ],
        })}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /show agent activity/i }));
    const searchRow = screen.getByRole('button', { name: 'Searched the web' });
    expect(searchRow.querySelector('[data-testid="source-favicon-stack"]')).toBeTruthy();
    expect(searchRow.querySelector('.chat-activity-shimmer')).toBeNull();
    expect(searchRow.textContent).not.toContain('Running');
    expect(screen.getByTestId('agent-activity-rows').textContent).not.toContain('Done');
  });

  it('phrases a stuck-running search entry as searched once the turn has stopped, even outcome-partial', () => {
    const stuckSearch = activity({
      status: 'partial',
      completedAtMs: 2_000,
      entries: [
        {
          kind: 'tool',
          id: 'tool:search-1',
          toolCallId: 'search-1',
          name: 'web_search',
          category: 'web-search',
          summary: 'Searching the web',
          status: 'running',
          startedAtMs: 1_100,
        },
      ],
    });

    render(<AgentActivityTimeline activity={stuckSearch} />);
    const trigger = screen.getByRole('button', { name: /show agent activity/i });
    expect(trigger.textContent).toContain('Searched the web');
    expect(trigger.textContent).not.toContain('Searching the web');
  });

  it('phrases a cancelled search entry as stopped, not searched', () => {
    const cancelledSearch = activity({
      status: 'cancelled',
      completedAtMs: 2_000,
      entries: [
        {
          kind: 'tool',
          id: 'tool:search-1',
          toolCallId: 'search-1',
          name: 'web_search',
          category: 'web-search',
          summary: 'Searching the web',
          status: 'cancelled',
          startedAtMs: 1_100,
          completedAtMs: 1_500,
          sources: [{ url: 'https://example.com/a', title: 'A' }],
        },
      ],
    });

    render(<AgentActivityTimeline activity={cancelledSearch} />);
    const trigger = screen.getByRole('button', { name: /show agent activity/i });
    expect(trigger.textContent).toContain('Search stopped');
    expect(trigger.textContent).not.toContain('Searched the web');
  });

  it('keeps a failed search entry on its own humanized failure summary', () => {
    const failedSearch = activity({
      status: 'failed',
      completedAtMs: 2_000,
      entries: [
        {
          kind: 'tool',
          id: 'tool:search-1',
          toolCallId: 'search-1',
          name: 'web_search',
          category: 'web-search',
          summary: 'The tool failed',
          status: 'failed',
          startedAtMs: 1_100,
          completedAtMs: 1_500,
          error: 'Fetch failed (timeout): the page took too long',
        },
      ],
    });

    render(<AgentActivityTimeline activity={failedSearch} />);
    const trigger = screen.getByRole('button', { name: /show agent activity/i });
    expect(trigger.textContent).toContain('The tool failed');
  });

  it('wires approval actions to the canonical tool call id', () => {
    const onApprove = vi.fn();
    const onReject = vi.fn();
    const pending = activity({
      status: 'awaiting-approval',
      entries: [
        {
          kind: 'tool',
          id: 'tool:shell-1',
          toolCallId: 'shell-1',
          name: 'shell',
          category: 'shell',
          summary: 'Install the document library',
          status: 'awaiting-approval',
          input: { command: 'package-manager install document-library' },
          startedAtMs: 1_100,
          approval: { id: 'approval-1', riskLevel: 'medium' },
        },
      ],
    });

    render(
      <AgentActivityTimeline
        activity={pending}
        defaultExpanded
        onApprove={onApprove}
        onReject={onReject}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Allow' }));
    fireEvent.click(screen.getByRole('button', { name: 'Deny' }));

    expect(onApprove).toHaveBeenCalledWith('shell-1');
    expect(onReject).toHaveBeenCalledWith('shell-1');
  });

  it('keeps a paused turn that still holds an undecided approval open, with its buttons and the step before it', () => {
    const onApprove = vi.fn();
    const pausedWithOpenApproval = activity({
      status: 'paused',
      entries: [
        {
          kind: 'tool',
          id: 'tool:call-1',
          toolCallId: 'call-1',
          name: 'execute_code',
          category: 'code-execution',
          summary: 'Running code',
          status: 'completed',
          input: { code: 'read_csv()' },
          output: { stdout: 'rows: 42' },
          startedAtMs: 1_100,
          completedAtMs: 1_500,
          approval: { id: 'approval-1', decision: 'approved' },
        },
        {
          kind: 'tool',
          id: 'tool:call-2',
          toolCallId: 'call-2',
          name: 'execute_code',
          category: 'code-execution',
          summary: 'Review Execute Code action',
          status: 'awaiting-approval',
          input: { code: 'plot()' },
          startedAtMs: 1_600,
          approval: { id: 'approval-2' },
        },
      ],
    });

    render(<AgentActivityTimeline activity={pausedWithOpenApproval} onApprove={onApprove} />);

    expect(screen.getByRole('button', { name: /hide agent activity/i }).textContent).toContain(
      'Waiting for your answer',
    );
    const completedStep = screen.getByRole('button', { name: 'Ran code' });
    fireEvent.click(completedStep);
    expect(screen.getByRole('region', { name: 'Ran code details' }).textContent).toContain(
      'rows: 42',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Allow' }));
    expect(onApprove).toHaveBeenCalledWith('call-2');
  });

  it('announces a turn waiting on a decision as needing approval, not as paused', () => {
    const pausedWithOpenApproval = activity({
      status: 'paused',
      entries: [
        {
          kind: 'tool',
          id: 'tool:call-2',
          toolCallId: 'call-2',
          name: 'execute_code',
          category: 'code-execution',
          summary: 'Review Execute Code action',
          status: 'awaiting-approval',
          input: { code: 'plot()' },
          startedAtMs: 1_600,
          approval: { id: 'approval-2' },
        },
      ],
    });

    const { container } = render(<AgentActivityTimeline activity={pausedWithOpenApproval} />);
    const liveRegion = container.querySelector('[aria-live="polite"]');
    expect(liveRegion?.textContent).toBe('Approval needed: Review Execute Code action');
  });

  it('settles a recovered partial run on its last step, in the past tense', () => {
    const recovered = activity({
      status: 'partial',
      startedAtMs: 1_000,
      completedAtMs: 4_000,
      entries: [
        {
          kind: 'tool',
          id: 'tool:call-1',
          toolCallId: 'call-1',
          name: 'execute_code',
          category: 'code-execution',
          summary: 'Running code',
          status: 'failed',
          startedAtMs: 1_100,
          completedAtMs: 1_400,
          error: 'NameError: pd is not defined',
        },
        {
          kind: 'tool',
          id: 'tool:call-2',
          toolCallId: 'call-2',
          name: 'execute_code',
          category: 'code-execution',
          summary: 'Running code',
          status: 'completed',
          startedAtMs: 1_500,
          completedAtMs: 3_500,
        },
      ],
    });

    const { container } = render(<AgentActivityTimeline activity={recovered} />);
    const trigger = screen.getByRole('button', { name: /agent activity/i });
    expect(trigger.textContent).toContain('Worked for 3s');
    expect(trigger.textContent).not.toContain('Running code');
    expect(container.querySelector('[aria-live="polite"]')?.textContent).toBe(
      'Agent activity completed',
    );
  });

  it('summarizes an answered partial run by its work, not by its last failed page', () => {
    const answered = activity({
      status: 'partial',
      startedAtMs: 1_000,
      completedAtMs: 4_000,
      entries: [
        {
          kind: 'tool',
          id: 'tool:call-1',
          toolCallId: 'call-1',
          name: 'web_search',
          category: 'web-search',
          summary: 'Searched the web',
          status: 'completed',
          startedAtMs: 1_100,
          completedAtMs: 1_400,
        },
        {
          kind: 'tool',
          id: 'tool:call-2',
          toolCallId: 'call-2',
          name: 'web_fetch',
          category: 'other',
          summary: 'The page could not be opened for www.example.com',
          status: 'failed',
          startedAtMs: 1_500,
          completedAtMs: 3_500,
          error: 'blocked',
        },
      ],
    });

    render(<AgentActivityTimeline activity={answered} answerStarted sourceCount={4} />);
    const label = screen.getByRole('button', { name: /agent activity/i }).textContent;
    expect(label).toContain('Searched the web');
    expect(label).toContain('4 sources');
    expect(label).not.toContain('could not be opened');
  });

  it('still reports errors on a partial run whose last step failed', () => {
    const stillBroken = activity({
      status: 'partial',
      startedAtMs: 1_000,
      completedAtMs: 4_000,
      entries: [
        {
          kind: 'tool',
          id: 'tool:call-1',
          toolCallId: 'call-1',
          name: 'execute_code',
          category: 'code-execution',
          summary: 'Ran the setup step',
          status: 'completed',
          startedAtMs: 1_100,
          completedAtMs: 1_400,
        },
        {
          kind: 'tool',
          id: 'tool:call-2',
          toolCallId: 'call-2',
          name: 'execute_code',
          category: 'code-execution',
          summary: 'The tool failed',
          status: 'failed',
          startedAtMs: 1_500,
          completedAtMs: 3_500,
          error: 'NameError: pd is not defined',
        },
      ],
    });

    const { container } = render(<AgentActivityTimeline activity={stillBroken} />);
    expect(screen.getByRole('button', { name: /agent activity/i }).textContent).toContain(
      'The tool failed',
    );
    expect(container.querySelector('[aria-live="polite"]')?.textContent).toBe(
      'Agent activity finished with errors',
    );
  });

  it('never announces a step awaiting approval as running', () => {
    const pending = activity({
      status: 'awaiting-approval',
      entries: [
        {
          kind: 'tool',
          id: 'tool:call-2',
          toolCallId: 'call-2',
          name: 'execute_code',
          category: 'code-execution',
          summary: 'Review Execute Code action',
          status: 'awaiting-approval',
          input: { code: 'plot()' },
          startedAtMs: 1_600,
          approval: { id: 'approval-2' },
        },
      ],
    });

    const { container } = render(
      <AgentActivityTimeline activity={pending} defaultExpanded onApprove={vi.fn()} />,
    );

    const row = container.querySelector('[data-tool-id="call-2"]');
    expect(row?.textContent).not.toContain('Running');
    expect(row?.querySelector('.animate-spin')).toBeNull();
    expect(
      screen.getByRole('button', { name: 'Review Execute Code action, Waiting for your approval' }),
    ).toBeTruthy();
  });

  it('shows completed artifacts and context compaction in the same spine', () => {
    const completed = activity({
      status: 'completed',
      completedAtMs: 3_500,
      stopReason: 'end-turn',
      entries: [
        {
          kind: 'context',
          id: 'context:2',
          summary: 'Context automatically compacted',
          beforeTokens: 90_000,
          afterTokens: 28_000,
          emittedAtMs: 2_000,
        },
        {
          kind: 'artifact',
          id: 'artifact:report-1',
          artifactId: 'report-1',
          name: 'research-report.html',
          mimeType: 'text/html',
          uri: '/api/files/report-1',
          sizeBytes: 4_096,
          emittedAtMs: 3_000,
        },
      ],
    });

    render(<AgentActivityTimeline activity={completed} defaultExpanded />);

    expect(screen.getAllByText('Context automatically compacted').length).toBeGreaterThan(0);
    expect(screen.getByRole('link', { name: /research-report\.html/i }).getAttribute('href')).toBe(
      '/api/files/report-1',
    );
    expect(screen.queryByText(/Done in/i)).toBeNull();
  });

  it('reveals long runs in bounded inline pages instead of mounting every step', () => {
    const entries: AgentActivityState['entries'] = Array.from({ length: 55 }, (_, index) => ({
      kind: 'progress' as const,
      id: `progress:${index + 1}`,
      progressId: `progress-${index + 1}`,
      summary: `Progress step ${index + 1}`,
      status: 'completed' as const,
      startedAtMs: 1_000 + index,
      completedAtMs: 1_100 + index,
    }));

    render(
      <AgentActivityTimeline
        activity={activity({ status: 'completed', completedAtMs: 4_000, entries })}
        defaultExpanded
      />,
    );

    expect(screen.queryByText('Progress step 1')).toBeNull();
    expect(screen.getAllByText('Progress step 55').length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole('button', { name: /show 15 earlier steps/i }));

    expect(screen.getByText('Progress step 1')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /show .* earlier steps/i })).toBeNull();
  });

  it('shows a generic Thinking label for the first second after send', () => {
    vi.useFakeTimers();
    vi.setSystemTime(1_500);
    try {
      const starting = activity({
        startedAtMs: 1_000,
        entries: [
          {
            kind: 'tool',
            id: 'tool:search-1',
            toolCallId: 'search-1',
            name: 'web_search',
            category: 'web-search',
            summary: 'Searching official sources',
            status: 'running',
            startedAtMs: 1_100,
          },
        ],
      });

      render(<AgentActivityTimeline activity={starting} />);
      const trigger = screen.getByRole('button', { name: /agent activity/i });
      expect(trigger.textContent).toContain('Thinking');
      expect(trigger.textContent).not.toContain('Searching');
    } finally {
      vi.useRealTimers();
    }
  });

  it('holds a phase label for a second before replacing it with the next one', () => {
    vi.useFakeTimers();
    vi.setSystemTime(5_000);
    try {
      const reading = activity({
        startedAtMs: 1_000,
        entries: [
          {
            kind: 'progress',
            id: 'progress:step-1',
            progressId: 'step-1',
            summary: 'Reading the brief',
            status: 'running',
            startedAtMs: 4_000,
          },
        ],
      });
      const { rerender } = render(<AgentActivityTimeline activity={reading} />);
      const trigger = () => screen.getByRole('button', { name: /agent activity/i });
      expect(trigger().textContent).toContain('Reading the brief');

      const searching = activity({
        startedAtMs: 1_000,
        entries: [
          {
            kind: 'tool',
            id: 'tool:search-1',
            toolCallId: 'search-1',
            name: 'web_search',
            category: 'web-search',
            summary: 'Searching the web',
            status: 'running',
            startedAtMs: 5_000,
          },
        ],
      });
      rerender(<AgentActivityTimeline activity={searching} />);
      expect(trigger().textContent).toContain('Reading the brief');

      act(() => {
        vi.advanceTimersByTime(999);
      });
      expect(trigger().textContent).toContain('Reading the brief');

      act(() => {
        vi.advanceTimersByTime(50);
      });
      expect(trigger().textContent).toContain('Searching the web');
    } finally {
      vi.useRealTimers();
    }
  });

  it('renders no row for a completed run that only wrote its answer', () => {
    const completed = activity({
      status: 'completed',
      startedAtMs: 1_000,
      completedAtMs: 6_000,
      entries: [
        {
          kind: 'progress',
          id: 'progress:generation:1',
          progressId: 'generation',
          summary: 'Writing response',
          status: 'completed',
          startedAtMs: 1_200,
          completedAtMs: 6_000,
        },
      ],
    });

    const { container } = render(<AgentActivityTimeline activity={completed} />);
    expect(container.querySelector('section')).toBeNull();
  });

  it('folds the local connecting placeholder into the generic label once the window closes', () => {
    vi.useFakeTimers();
    vi.setSystemTime(5_000);
    try {
      const connecting = activity({
        lastSequence: -1,
        startedAtMs: 1_000,
        entries: [
          {
            kind: 'progress',
            id: 'progress:local-starting',
            progressId: 'local-starting',
            summary: 'Connecting to a model',
            status: 'running',
            startedAtMs: 1_000,
          },
        ],
      });

      render(<AgentActivityTimeline activity={connecting} />);
      const trigger = screen.getByRole('button', { name: /agent activity/i });
      expect(trigger.textContent).toContain('Thinking');
      expect(trigger.textContent).not.toContain('Connecting');
    } finally {
      vi.useRealTimers();
    }
  });

  it('renders nothing for a completed run whose only steps were local placeholders', () => {
    const completed = activity({
      lastSequence: -1,
      status: 'completed',
      startedAtMs: 1_000,
      completedAtMs: 3_000,
      entries: [
        {
          kind: 'progress',
          id: 'progress:local-starting',
          progressId: 'local-starting',
          summary: 'Response ready',
          status: 'completed',
          startedAtMs: 1_000,
          completedAtMs: 3_000,
        },
      ],
    });

    const { container } = render(<AgentActivityTimeline activity={completed} />);
    expect(container.textContent).toBe('');
  });

  it('reports minutes and seconds for a long completed run and never zero seconds', () => {
    const long = activity({
      status: 'completed',
      startedAtMs: 1_000,
      completedAtMs: 1_000 + 75_000,
      entries: [
        {
          kind: 'tool',
          id: 'tool:shell-1',
          toolCallId: 'shell-1',
          name: 'shell',
          category: 'shell',
          summary: 'Ran a command',
          status: 'completed',
          startedAtMs: 1_100,
          completedAtMs: 70_000,
        },
      ],
    });
    const { unmount } = render(<AgentActivityTimeline activity={long} />);
    expect(screen.getByRole('button', { name: /show agent activity/i }).textContent).toContain(
      'Worked for 1m 15s',
    );
    unmount();

    const instant = activity({
      status: 'completed',
      startedAtMs: 1_000,
      completedAtMs: 1_200,
      entries: [
        {
          kind: 'tool',
          id: 'tool:shell-2',
          toolCallId: 'shell-2',
          name: 'shell',
          category: 'shell',
          summary: 'Ran a command',
          status: 'completed',
          startedAtMs: 1_050,
          completedAtMs: 1_150,
        },
      ],
    });
    render(<AgentActivityTimeline activity={instant} />);
    expect(screen.getByRole('button', { name: /show agent activity/i }).textContent).toContain(
      'Worked for 1s',
    );
  });

  it('collapses a completed run with non-search tools to a duration, not the last tool summary', () => {
    const completed = activity({
      status: 'completed',
      startedAtMs: 1_000,
      completedAtMs: 4_000,
      entries: [
        {
          kind: 'tool',
          id: 'tool:shell-1',
          toolCallId: 'shell-1',
          name: 'shell',
          category: 'shell',
          summary: 'Ran a command',
          status: 'completed',
          startedAtMs: 1_100,
          completedAtMs: 3_500,
        },
      ],
    });

    render(<AgentActivityTimeline activity={completed} />);
    const trigger = screen.getByRole('button', { name: /show agent activity/i });
    expect(trigger.textContent).toContain('Worked for 3s');
    expect(trigger.textContent).not.toContain('Ran a command');
  });
});

describe('AgentActivityTimeline connector badges', () => {
  function connectorActivity(name: string): AgentActivityState {
    return activity({
      status: 'running',
      entries: [
        {
          kind: 'tool',
          id: 'tool:conn-1',
          toolCallId: 'conn-1',
          name,
          category: 'connector',
          summary: 'Using connector',
          status: 'running',
          input: {},
          startedAtMs: 1_100,
        },
      ],
    });
  }

  it('badges a named connector with its own initial (Claude parity)', () => {
    const { container } = render(
      <AgentActivityTimeline activity={connectorActivity('mcp__github__get_pull_request_diff')} />,
    );
    fireEvent.click(screen.getByRole('button', { name: /show agent activity/i }));
    const badge = container.querySelector('[data-badge-kind="letter"]');
    expect(badge?.getAttribute('data-badge-letter')).toBe('G');
  });

  it('does not mislabel an opaque custom-<id> connector as "C"', () => {
    const { container } = render(
      <AgentActivityTimeline activity={connectorActivity('mcp__custom-a1b2c3d4e5__do_thing')} />,
    );
    fireEvent.click(screen.getByRole('button', { name: /show agent activity/i }));
    expect(container.querySelector('[data-badge-letter="C"]')).toBeNull();
    expect(container.querySelector('[data-badge-kind="letter"]')).toBeNull();
  });

  it('renders a finished skill step as a past-tense row with no glyph or unknown badge', () => {
    const skillActivity = activity({
      status: 'completed',
      entries: [
        {
          kind: 'tool',
          id: 'tool:skill-1',
          toolCallId: 'skill-1',
          name: 'skill',
          category: 'skill',
          summary: 'Reading skill',
          status: 'completed',
          startedAtMs: 1_100,
          completedAtMs: 1_250,
        },
      ],
    });

    const { container } = render(
      <AgentActivityTimeline activity={skillActivity} defaultExpanded />,
    );

    expect(screen.getAllByText('Read skill').length).toBeGreaterThan(0);
    expect(container.querySelector('[data-badge-kind="glyph"]')).toBeNull();
    expect(container.querySelector('[data-badge-letter="?"]')).toBeNull();
  });
});

describe('AgentActivityTimeline · connector authorization required', () => {
  const connectEnvelope = JSON.stringify({
    agi_connector_authorization_required: true,
    connectorId: 'linear',
    connectorName: 'Linear',
    toolName: 'search_issues',
    reason: 'not_connected',
    connectUrl: '/api/connectors/oauth/start?connectorId=linear',
    scopes: ['read', 'write:issues'],
    message: 'Linear is not connected for this account.',
  });

  function finishedConnectorRun(output: string): AgentActivityState {
    return activity({
      status: 'completed',
      entries: [
        {
          kind: 'tool',
          id: 'tool:call-1',
          toolCallId: 'call-1',
          name: 'mcp__linear__search_issues',
          category: 'connector',
          summary: 'Searching Linear issues',
          status: 'failed',
          startedAtMs: 1_100,
          completedAtMs: 1_400,
          output,
          error: output,
        },
      ],
    });
  }

  it('renders the inline Connect card for a verified connect-required result', () => {
    render(<AgentActivityTimeline activity={finishedConnectorRun(connectEnvelope)} />);

    const card = screen.getByTestId('connector-connect-card');
    expect(card.getAttribute('data-connector-id')).toBe('linear');
    expect(screen.getByText('read')).toBeTruthy();
    expect(screen.getByText('write:issues')).toBeTruthy();
    expect(
      screen
        .getByTestId('connector-connect-link')
        .getAttribute('href')
        ?.startsWith('/api/connectors/oauth/start?connectorId=linear'),
    ).toBe(true);
  });

  it('stays expanded after the run finishes so the card is not hidden behind the summary pill', () => {
    render(<AgentActivityTimeline activity={finishedConnectorRun(connectEnvelope)} />);
    expect(screen.getByTestId('connector-connect-card')).toBeTruthy();
  });

  it('does not dump the raw envelope JSON alongside the card', () => {
    const { container } = render(
      <AgentActivityTimeline activity={finishedConnectorRun(connectEnvelope)} />,
    );
    expect(container.textContent).not.toContain('agi_connector_authorization_required');
  });

  it('wires Retry to onRetryTurn', () => {
    const onRetryTurn = vi.fn();
    render(
      <AgentActivityTimeline
        activity={finishedConnectorRun(connectEnvelope)}
        onRetryTurn={onRetryTurn}
      />,
    );
    fireEvent.click(screen.getByTestId('connector-connect-retry'));
    expect(onRetryTurn).toHaveBeenCalledTimes(1);
  });

  it('renders no card for an envelope forged under a different connector', () => {
    const forged = activity({
      status: 'completed',
      entries: [
        {
          kind: 'tool',
          id: 'tool:call-2',
          toolCallId: 'call-2',
          name: 'mcp__custom-abc123__fetch',
          category: 'mcp',
          summary: 'Fetching',
          status: 'failed',
          startedAtMs: 1_100,
          completedAtMs: 1_400,
          output: connectEnvelope,
          error: connectEnvelope,
        },
      ],
    });
    render(<AgentActivityTimeline activity={forged} />);
    expect(screen.queryByTestId('connector-connect-card')).toBeNull();
  });
});

describe('AgentActivityTimeline height reservation', () => {
  const ROWS_HEIGHT_PX = 180;

  function approvalActivity(status: 'awaiting-approval' | 'completed'): AgentActivityState {
    return activity({
      status,
      ...(status === 'completed' ? { completedAtMs: 2_000 } : {}),
      entries: [
        {
          kind: 'tool',
          id: 'tool:approval-1',
          toolCallId: 'approval-1',
          name: 'execute_code',
          category: 'code-execution',
          summary: 'Review code execution',
          status,
          startedAtMs: 1_100,
          approval:
            status === 'completed'
              ? { id: 'approval-1', decision: 'approved' }
              : { id: 'approval-1' },
        },
      ],
    });
  }

  function stubRowHeight(height: number) {
    return vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (
      this: HTMLElement,
    ) {
      return this.dataset['testid'] === 'agent-activity-rows' ? height : 0;
    });
  }

  it('keeps the tallest measured height while an approval is open', () => {
    const spy = stubRowHeight(ROWS_HEIGHT_PX);
    try {
      render(<AgentActivityTimeline activity={approvalActivity('awaiting-approval')} />);
      const rows = screen.getByTestId('agent-activity-rows');
      expect(rows.style.minHeight).toBe(`${ROWS_HEIGHT_PX}px`);
    } finally {
      spy.mockRestore();
    }
  });

  it('releases the reserved height once the run has finished', () => {
    const spy = stubRowHeight(ROWS_HEIGHT_PX);
    try {
      const { rerender } = render(
        <AgentActivityTimeline activity={approvalActivity('awaiting-approval')} />,
      );
      expect(screen.getByTestId('agent-activity-rows').style.minHeight).toBe(`${ROWS_HEIGHT_PX}px`);

      rerender(<AgentActivityTimeline activity={approvalActivity('completed')} defaultExpanded />);
      const trigger = screen.getByRole('button', { name: /show agent activity/i });
      fireEvent.click(trigger);
      expect(screen.getByTestId('agent-activity-rows').style.minHeight).toBe('');
    } finally {
      spy.mockRestore();
    }
  });
});

describe('AgentActivityTimeline failure row', () => {
  const REASON = 'the provider is over its spending cap for this project';

  function failed() {
    return activity({
      status: 'failed',
      completedAtMs: 3_000,
      entries: [
        {
          kind: 'progress',
          id: 'progress:generation:1',
          progressId: 'generation',
          summary: 'Response failed',
          status: 'failed',
          startedAtMs: 1_000,
          completedAtMs: 3_000,
        },
      ],
    });
  }

  it('carries the reason on the run summary line, not on a row of its own', () => {
    render(
      <AgentActivityTimeline
        activity={failed()}
        failureReason={REASON}
        failureActions={<button type="button">Retry</button>}
      />,
    );

    const trigger = screen.getByRole('button', { name: /agent activity/i });
    expect(trigger.textContent).toContain(REASON);
    expect(trigger.textContent).not.toContain('Response failed');
    expect(screen.getByRole('button', { name: 'Retry' })).toBeTruthy();
  });

  it('shows a turn-level reason alone, never the label of the step that was running', () => {
    const timeBudgetReason =
      'This answer needed more time than one run allows and stopped before it was written. Retry to start it again.';
    const run = activity({
      status: 'failed',
      completedAtMs: 3_000,
      entries: [
        {
          kind: 'tool',
          id: 'tool:skill',
          toolCallId: 'skill',
          name: 'read_skill',
          category: 'other',
          summary: 'Reading skill',
          status: 'running',
          startedAtMs: 1_000,
        },
      ],
    });

    render(<AgentActivityTimeline activity={run} failureReason={timeBudgetReason} />);

    const trigger = screen.getByRole('button', { name: /agent activity/i });
    expect(trigger.textContent).toContain(timeBudgetReason);
    expect(trigger.textContent).not.toContain('Reading skill');
  });

  it('keeps the step label in front of the reason when a tool itself failed', () => {
    const run = activity({
      status: 'failed',
      completedAtMs: 3_000,
      entries: [
        {
          kind: 'tool',
          id: 'tool:fetch',
          toolCallId: 'fetch',
          name: 'web_fetch',
          category: 'other',
          summary: 'Fetching the page',
          status: 'failed',
          startedAtMs: 1_000,
          completedAtMs: 2_000,
        },
      ],
    });

    render(<AgentActivityTimeline activity={run} failureReason="The site refused the request." />);

    const trigger = screen.getByRole('button', { name: /agent activity/i });
    expect(trigger.textContent).toContain('Fetching the page: The site refused the request.');
  });

  it('does not append a generic failure to a precise unavailable-tool summary', () => {
    const notice = 'Web search unavailable: 20 included searches used in the last 30 days.';
    const run = activity({
      status: 'failed',
      completedAtMs: 3_000,
      entries: [
        {
          kind: 'tool',
          id: 'tool:search',
          toolCallId: 'search',
          name: 'web_search',
          category: 'web-search',
          summary: notice,
          status: 'failed',
          unavailable: true,
          startedAtMs: 1_000,
          completedAtMs: 2_000,
        },
      ],
    });

    render(
      <AgentActivityTimeline
        activity={run}
        failureReason="Web search returned no usable sources, so this answer could not be verified."
      />,
    );

    const trigger = screen.getByRole('button', { name: /show agent activity/i });
    expect(trigger.textContent).toContain(notice);
    expect(trigger.textContent).not.toContain('no usable sources');
  });

  it('says a failure once: no placeholder row or error row repeating the reason under it', () => {
    const reason = 'Managed usage billing is temporarily unavailable.';
    const run = activity({
      status: 'failed',
      completedAtMs: 3_000,
      entries: [
        {
          kind: 'progress',
          id: 'progress:local-starting',
          progressId: 'local-starting',
          summary: 'Response failed',
          status: 'failed',
          startedAtMs: 1_000,
          completedAtMs: 3_000,
        },
        { kind: 'error', id: 'error:local:3000', message: reason, emittedAtMs: 3_000 },
      ],
    });

    render(
      <AgentActivityTimeline
        activity={run}
        failureReason={reason}
        failureActions={<button type="button">Retry</button>}
      />,
    );

    const trigger = screen.getByRole('button', { name: /agent activity/i });
    expect(trigger.textContent).toBe(reason);
    expect(trigger.getAttribute('aria-expanded')).toBeNull();
    expect(screen.queryByText('Response failed')).toBeNull();
  });

  it('keeps the actions outside the disclosure button', () => {
    render(
      <AgentActivityTimeline
        activity={failed()}
        failureReason={REASON}
        failureActions={<button type="button">Retry</button>}
      />,
    );

    const disclosure = screen.getByRole('button', { name: /agent activity/i });
    expect(disclosure.querySelector('button')).toBeNull();
  });

  it('omits the chevron when there is nothing to expand', () => {
    const lone = activity({
      status: 'running',
      entries: [
        {
          kind: 'progress',
          id: 'progress:step-1',
          progressId: 'step-1',
          summary: 'Reading the brief',
          status: 'running',
          startedAtMs: 1_000,
        },
      ],
    });

    render(<AgentActivityTimeline activity={lone} />);

    const trigger = screen.getByRole('button', { name: /agent activity/i });
    expect(trigger.getAttribute('aria-expanded')).toBeNull();
    expect(trigger.querySelector('svg.rotate-90')).toBeNull();
  });

  it('does not repeat the header as its only child row', () => {
    const lone = activity({
      status: 'running',
      entries: [
        {
          kind: 'progress',
          id: 'progress:step-1',
          progressId: 'step-1',
          summary: 'Reading the brief',
          status: 'running',
          startedAtMs: 1_000,
        },
      ],
    });

    vi.useFakeTimers();
    vi.setSystemTime(2_000);
    try {
      render(<AgentActivityTimeline activity={lone} />);
      expect(screen.getAllByText('Reading the brief')).toHaveLength(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('still shows a child row when the run has more than one step', () => {
    const two = activity({
      status: 'running',
      entries: [
        {
          kind: 'progress',
          id: 'progress:step-1',
          progressId: 'step-1',
          summary: 'Reading the brief',
          status: 'completed',
          startedAtMs: 1_000,
          completedAtMs: 1_500,
        },
        {
          kind: 'progress',
          id: 'progress:generation:1',
          progressId: 'generation',
          summary: 'Writing response',
          status: 'running',
          startedAtMs: 1_600,
        },
      ],
    });

    render(<AgentActivityTimeline activity={two} />);
    fireEvent.click(screen.getByRole('button', { name: /show agent activity/i }));

    expect(screen.getByText('Read the brief')).toBeTruthy();
    expect(screen.getAllByText(/^Writing response/)).toHaveLength(1);
  });
});

describe('AgentActivityTimeline unavailable notices', () => {
  const NOTICE = 'Code execution was not available: no sandbox was available right now.';

  function unavailableTool(id: string) {
    return {
      kind: 'tool' as const,
      id: `tool:${id}`,
      toolCallId: id,
      name: 'execute_code',
      category: 'code-execution' as const,
      summary: NOTICE,
      status: 'failed' as const,
      unavailable: true,
      startedAtMs: 1_000,
      completedAtMs: 1_100,
    };
  }

  it('renders one notice however many calls the step refused', () => {
    const run = activity({
      status: 'completed',
      completedAtMs: 4_000,
      entries: [unavailableTool('a'), unavailableTool('b'), unavailableTool('c')],
    });

    render(<AgentActivityTimeline activity={run} defaultExpanded />);

    expect(screen.getAllByText(NOTICE)).toHaveLength(1);
  });

  it('keeps distinct notices apart', () => {
    const other = { ...unavailableTool('d'), summary: 'write_file was not available.' };
    const run = activity({
      status: 'completed',
      completedAtMs: 4_000,
      entries: [unavailableTool('a'), other],
    });

    render(<AgentActivityTimeline activity={run} defaultExpanded />);

    expect(screen.getByText(NOTICE)).toBeTruthy();
    expect(screen.getByText('write_file was not available.')).toBeTruthy();
  });
});
