import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { AgentActivityTimeline } from '../AgentActivityTimeline';
import type { AgentActivityState } from '@agiworkforce/client-runtime';

afterEach(cleanup);

function run(
  status: AgentActivityState['status'],
  toolStatus: 'running' | 'completed',
): AgentActivityState {
  return {
    schemaVersion: 1,
    sessionId: 'session-1',
    turnId: 'turn-1',
    lastSequence: 2,
    status,
    startedAtMs: 1_000,
    updatedAtMs: 1_900,
    entries: [
      {
        kind: 'tool',
        id: 'tool:file-1',
        toolCallId: 'file-1',
        name: 'create_file',
        category: 'filesystem',
        summary: 'Creating fruit-prices.csv',
        status: toolStatus,
        startedAtMs: 1_100,
      },
    ],
  } as AgentActivityState;
}

function label(): HTMLElement {
  const trigger = screen.getByRole('button', { name: /agent activity/i });
  return trigger.querySelector('span.truncate, span[data-activity-live]') as HTMLElement;
}

// Design revision 3, R3-5: a live step sweeps; a settled one is still text.
describe('AgentActivityTimeline activity shimmer', () => {
  it('sweeps the label while the step runs', () => {
    render(<AgentActivityTimeline activity={run('running', 'running')} />);
    expect(label().classList.contains('chat-activity-shimmer')).toBe(true);
    expect(label().hasAttribute('data-activity-live')).toBe(true);
  });

  it('stops once the run has finished', () => {
    render(<AgentActivityTimeline activity={run('completed', 'completed')} />);
    const trigger = screen.queryByRole('button', { name: /agent activity/i });
    if (trigger) expect(trigger.querySelector('.chat-activity-shimmer')).toBeNull();
  });
});
