import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { applyAgentActivityEvent, type AgentActivityState } from '@agiworkforce/client-runtime';
import { AgentActivityTimeline } from '../AgentActivityTimeline';

afterEach(cleanup);

const T0 = Date.now() - 120_000;

function fold(events: ReadonlyArray<readonly [number, Record<string, unknown>]>) {
  let activity: AgentActivityState | undefined;
  events.forEach(([atMs, event], sequence) => {
    activity = applyAgentActivityEvent(activity, {
      schemaVersion: 1,
      sessionId: 's',
      turnId: 't',
      sequence,
      emittedAtMs: T0 + atMs,
      event,
    } as never);
  });
  return activity as AgentActivityState;
}

function mapRun(isError: boolean) {
  return fold([
    [0, { type: 'lifecycle', phase: 'started' }],
    [
      1_000,
      {
        type: 'tool-execution-start',
        toolCallId: 'c1',
        name: 'search_maps',
        category: 'web-search',
        summary: 'Preparing map',
        input: {},
      },
    ],
    [
      2_000,
      {
        type: 'tool-execution-end',
        toolCallId: 'c1',
        name: 'search_maps',
        output: null,
        isError,
        elapsedMs: 10,
      },
    ],
    [3_000, { type: 'stop', reason: 'end-turn' }],
  ]);
}

describe('AgentActivityTimeline finished tool step', () => {
  it('shows a completed search_maps step in the past tense', () => {
    render(<AgentActivityTimeline activity={mapRun(false)} />);
    const text = document.body.textContent ?? '';
    expect(text).toContain('Prepared map');
    expect(text).not.toContain('Preparing map');
  });

  it('does not rewrite a failed step', () => {
    render(<AgentActivityTimeline activity={mapRun(true)} />);
    expect(document.body.textContent ?? '').not.toContain('Prepared map');
  });
});
