import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { applyAgentActivityEvent, type AgentActivityState } from '@agiworkforce/client-runtime';
import { AgentActivityTimeline } from '../AgentActivityTimeline';

afterEach(cleanup);

const T0 = Date.now() - 120_000;

function fold(
  events: ReadonlyArray<readonly [number, Record<string, unknown>]>,
): AgentActivityState {
  let activity: AgentActivityState | undefined;
  events.forEach(([atMs, event], sequence) => {
    activity = applyAgentActivityEvent(activity, {
      schemaVersion: 1,
      sessionId: 'session-1',
      turnId: 'turn-1',
      sequence,
      emittedAtMs: T0 + atMs,
      event,
    } as never);
  });
  return activity as AgentActivityState;
}

const START = [0, { type: 'lifecycle', phase: 'started' }] as const;
const THINK = [1_000, { type: 'reasoning-delta', delta: 'planning' }] as const;

function header(): string {
  return screen.getByRole('button', { name: /agent activity/i }).textContent ?? '';
}

function toolStart(id: string, name: string, category: string, summary: string, at: number) {
  return [
    at,
    { type: 'tool-execution-start', toolCallId: id, name, category, summary, input: {} },
  ] as const;
}

function toolEnd(id: string, name: string, at: number) {
  return [
    at,
    {
      type: 'tool-execution-end',
      toolCallId: id,
      name,
      output: null,
      isError: false,
      elapsedMs: 10,
    },
  ] as const;
}

describe('AgentActivityTimeline collapsed header while a tool step runs', () => {
  it.each([
    ['execute_code', 'code-execution', 'Running code'],
    ['render_pages', 'other', 'Checking document pages'],
    ['create_file', 'filesystem', 'Creating budget.xlsx'],
  ])('names the %s step, and Thinking again between steps', (name, category, summary) => {
    const running = fold([START, THINK, toolStart('c1', name, category, summary, 20_000)]);
    render(<AgentActivityTimeline activity={running} />);
    expect(header()).toContain(summary);
    expect(header()).not.toContain('Thinking');

    const between = fold([
      START,
      THINK,
      toolStart('c1', name, category, summary, 20_000),
      toolEnd('c1', name, 25_000),
    ]);
    cleanup();
    render(<AgentActivityTimeline activity={between} />);
    expect(header()).toContain('Thinking');
  });
});

describe('AgentActivityTimeline while the model drafts a tool call', () => {
  const draft = (at: number) =>
    [
      at,
      {
        type: 'progress-update',
        progressId: 'tool-draft:1',
        summary: 'Running code',
        status: 'running',
      },
    ] as const;

  it('names the step the model is preparing instead of Thinking', () => {
    render(<AgentActivityTimeline activity={fold([START, THINK, draft(20_000)])} />);
    expect(header()).toContain('Running code');
    expect(header()).not.toContain('Thinking');
  });

  it('drops the draft once the call starts, so the step is not counted or listed twice', () => {
    const activity = fold([
      START,
      THINK,
      draft(20_000),
      toolStart('c1', 'execute_code', 'code-execution', 'Running code', 60_000),
      toolEnd('c1', 'execute_code', 65_000),
      [66_000, { type: 'stop', reason: 'end-turn' }],
      [
        67_000,
        {
          type: 'task-state-changed',
          taskId: 't',
          state: 'ready_for_review',
          summary: 'done',
        },
      ],
    ]);
    expect(
      activity.entries.filter(
        (entry) => entry.kind === 'progress' && entry.progressId.startsWith('tool-draft:'),
      ),
    ).toHaveLength(0);
    expect(activity.entries.filter((entry) => entry.kind === 'tool')).toHaveLength(1);
  });
});
