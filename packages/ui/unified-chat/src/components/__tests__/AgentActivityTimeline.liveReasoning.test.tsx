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
    expect(screen.getByTestId('activity-live-reasoning').textContent).toBe(
      'The snake moves on a 20 by 20 grid.',
    );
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
  it('keeps the newest paragraph as written, without markdown markers', () => {
    expect(liveReasoningExcerpt('## Plan\n\nCheck **python.org** for `3.15`.')).toBe(
      'Check python.org for 3.15.',
    );
  });

  it('shows the end of a long paragraph from a word boundary', () => {
    const words = Array.from({ length: 80 }, (_, index) => `word${index}`).join(' ');
    const excerpt = liveReasoningExcerpt(words);
    expect(excerpt.startsWith('…word')).toBe(true);
    expect(excerpt.endsWith('word79')).toBe(true);
    expect(words.endsWith(excerpt.slice(1))).toBe(true);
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
