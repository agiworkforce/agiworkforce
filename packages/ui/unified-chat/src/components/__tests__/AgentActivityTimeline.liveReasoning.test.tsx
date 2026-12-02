import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { applyAgentActivityEvent, type AgentActivityState } from '@agiworkforce/client-runtime';
import { cloudAgentRunNarrationProgressId } from '@agiworkforce/cloud-contracts';
import { AgentActivityTimeline, liveReasoningExcerpt } from '../AgentActivityTimeline';

afterEach(cleanup);

const TURN_ID = 'turn-1';

function replay(events: Array<Record<string, unknown>>, startedAtMs: number): AgentActivityState {
  let state: AgentActivityState | undefined;
  events.forEach((event, sequence) => {
    state = applyAgentActivityEvent(state, {
      schemaVersion: 1,
      sessionId: 'session-1',
      turnId: TURN_ID,
      sequence,
      emittedAtMs: startedAtMs + sequence,
      event,
    } as never);
  });
  return state!;
}

function headerLabel(): string {
  const label = screen
    .getByRole('button', { name: /agent activity/i })
    .querySelector('[data-activity-label]');
  return label?.textContent ?? '';
}

describe('reasoning while the model is still thinking', () => {
  it('shows the latest real thinking under the live row before any answer text', () => {
    const startedAtMs = Date.now();
    const activity = replay([{ type: 'reasoning-delta', delta: 'x' }], startedAtMs);
    render(
      <AgentActivityTimeline
        activity={activity}
        reasoning={[
          {
            id: 'r1',
            content: '**Laying out the board**\n\nThe snake moves on a 20 by 20 grid.',
            isStreaming: true,
            startedAtMs,
          },
        ]}
      />,
    );

    expect(headerLabel()).toBe('Thinking');
    expect(screen.getByTestId('activity-live-reasoning').textContent).toBe('Laying out the board');
  });

  it('keeps the live line to one line, never the thought itself', () => {
    const startedAtMs = Date.now();
    const activity = replay([{ type: 'reasoning-delta', delta: 'x' }], startedAtMs);
    render(
      <AgentActivityTimeline
        activity={activity}
        reasoning={[
          {
            id: 'r1',
            content:
              'The first run reuses 3 and adds 6-9. The third runs 10-13 plus a reused 1, so I will cite those numbers. Next I am pulling the facts toget',
            isStreaming: true,
            startedAtMs,
          },
        ]}
      />,
    );

    const line = screen.getByTestId('activity-live-reasoning');
    expect(line.textContent).toBe(
      'The third runs 10-13 plus a reused 1, so I will cite those numbers.',
    );
    expect(line.className).toContain('truncate');
  });

  it('folds to Thought for Ns and drops the live text once the answer starts', () => {
    const startedAtMs = Date.now() - 12_000;
    const activity = replay(
      [
        { type: 'reasoning-delta', delta: 'x' },
        { type: 'text-delta', delta: 'Here is the game.' },
      ],
      startedAtMs,
    );
    render(
      <AgentActivityTimeline
        activity={activity}
        answerStarted
        reasoning={[
          {
            id: 'r1',
            content: 'The snake moves on a 20 by 20 grid.',
            isStreaming: false,
            startedAtMs,
            durationSeconds: 12,
          },
        ]}
      />,
    );

    expect(headerLabel()).toBe('Thought for 12s');
    expect(screen.queryByTestId('activity-live-reasoning')).toBeNull();
  });
});

describe('liveReasoningExcerpt', () => {
  it('names the latest heading the model gave its thinking', () => {
    expect(
      liveReasoningExcerpt(
        '## Plan\n\nCheck **python.org** for `3.15`.\n\n**Comparing releases**\n\nThe',
      ),
    ).toBe('Comparing releases');
  });

  it('shows the latest finished sentence without markdown markers when there is no heading', () => {
    expect(liveReasoningExcerpt('Check **python.org** for `3.15`. Then the docs')).toBe(
      'Check python.org for 3.15.',
    );
  });

  it('cuts a long line at a word boundary', () => {
    const words = Array.from({ length: 80 }, (_, index) => `word${index}`).join(' ');
    const excerpt = liveReasoningExcerpt(words);
    expect(excerpt.startsWith('word0 word1')).toBe(true);
    expect(excerpt.endsWith('…')).toBe(true);
    expect(excerpt.length).toBeLessThanOrEqual(121);
    expect(words.startsWith(excerpt.slice(0, -1))).toBe(true);
  });

  it('returns nothing for empty reasoning', () => {
    expect(liveReasoningExcerpt(' \n\n ')).toBe('');
  });
});

describe('a planned step line during a search turn', () => {
  const narrationId = cloudAgentRunNarrationProgressId(TURN_ID, 1);
  const planned = "I'll check python.org for the latest stable release.";
  const events: Array<Record<string, unknown>> = [
    { type: 'reasoning-delta', delta: 'The user wants the latest Python.' },
    { type: 'progress-update', progressId: narrationId, summary: planned, status: 'running' },
    { type: 'progress-update', progressId: narrationId, summary: planned, status: 'completed' },
    {
      type: 'tool-execution-start',
      toolCallId: 'search-1',
      name: 'web_search',
      category: 'web-search',
      summary: 'Searching the web',
      input: { query: 'python latest release' },
    },
  ];

  it('stays on the row after the model hands off to the tool, until the tool starts', () => {
    render(<AgentActivityTimeline activity={replay(events.slice(0, 3), Date.now() - 2_000)} />);
    expect(headerLabel()).toBe(planned);
  });

  it('gives way to the running search once it starts', () => {
    render(<AgentActivityTimeline activity={replay(events, Date.now() - 2_000)} />);
    expect(headerLabel()).toMatch(/^Searching the web/);
  });
});
