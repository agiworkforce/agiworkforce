import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { AgentActivityTimeline } from '../AgentActivityTimeline';
import type { AgentActivityState } from '@agiworkforce/client-runtime';

afterEach(cleanup);

function betweenSteps(startedAtMs: number): AgentActivityState {
  return {
    schemaVersion: 1,
    sessionId: 'session-1',
    turnId: 'turn-1',
    lastSequence: 4,
    status: 'running',
    startedAtMs,
    updatedAtMs: startedAtMs + 1_000,
    entries: [
      {
        kind: 'tool',
        id: 'tool:code-1',
        toolCallId: 'code-1',
        name: 'execute_code',
        category: 'code-execution',
        summary: 'Ran code',
        status: 'completed',
        startedAtMs: startedAtMs + 100,
        completedAtMs: startedAtMs + 900,
      },
    ],
  } as AgentActivityState;
}

describe('AgentActivityTimeline wait counter', () => {
  it('counts the time on the bare Thinking line while the model thinks between steps', () => {
    render(<AgentActivityTimeline activity={betweenSteps(Date.now() - 95_000)} />);
    const trigger = screen.getByRole('button', { name: /agent activity/i });
    expect(trigger.textContent).toMatch(/Thinking\s+1m \d+s/);
  });

  it('shows no counter in the first seconds', () => {
    render(<AgentActivityTimeline activity={betweenSteps(Date.now() - 1_000)} />);
    const trigger = screen.getByRole('button', { name: /agent activity/i });
    expect(trigger.textContent).not.toMatch(/\d+s/);
  });

  it('times Writing response from when writing began, not from when thinking began', () => {
    const startedAtMs = Date.now() - 60_000;
    const activity = {
      ...betweenSteps(startedAtMs),
      entries: [
        ...betweenSteps(startedAtMs).entries,
        {
          kind: 'progress',
          id: 'progress:generation:9',
          progressId: 'generation',
          summary: 'Writing response',
          status: 'running',
          startedAtMs: Date.now() - 8_000,
        },
      ],
    } as AgentActivityState;
    render(<AgentActivityTimeline activity={activity} />);
    const trigger = screen.getByRole('button', { name: /agent activity/i });
    expect(trigger.textContent).toMatch(/Writing response\s+[78]s/);
  });
});
