import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import type { AgentActivityState } from '@agiworkforce/client-runtime';

import { VoiceActivityAffordance } from './VoiceActivityAffordance';

function activity(overrides: Partial<AgentActivityState>): AgentActivityState {
  return {
    schemaVersion: 1,
    sessionId: 's1',
    turnId: 't1',
    lastSequence: 1,
    status: 'running',
    startedAtMs: 1_000,
    updatedAtMs: 1_000,
    entries: [],
    ...overrides,
  } as AgentActivityState;
}

const label = () => screen.getByTestId('voice-activity-affordance').textContent;

afterEach(cleanup);

describe('the voice activity line under a reply', () => {
  it('says Thinking while the reply is still thinking, not that it stopped', () => {
    render(<VoiceActivityAffordance activity={activity({ status: 'running' })} onOpen={vi.fn()} />);

    expect(label()).toBe('Thinking');
  });

  it('says Thought for Ns once the run finished', () => {
    render(
      <VoiceActivityAffordance
        activity={activity({ status: 'completed', completedAtMs: 4_000 })}
        onOpen={vi.fn()}
      />,
    );

    expect(label()).toBe('Thought for 3s');
  });

  it('says Stopped thinking only for a run the person stopped', () => {
    render(
      <VoiceActivityAffordance activity={activity({ status: 'cancelled' })} onOpen={vi.fn()} />,
    );

    expect(label()).toBe('Stopped thinking');
  });
});
