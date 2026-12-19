import { describe, expect, it } from 'vitest';
import type { AgentEvent, AgentEventEnvelope } from '@agiworkforce/types/protocol';
import { AGENT_EVENT_SCHEMA_VERSION } from '@agiworkforce/types';

import { applyAgentActivityEvent } from '../agentActivity';

function envelope(sequence: number, event: AgentEvent): AgentEventEnvelope {
  return {
    schemaVersion: AGENT_EVENT_SCHEMA_VERSION,
    sessionId: 'session-1',
    turnId: 'turn-1',
    sequence,
    emittedAtMs: 1_000 + sequence * 100,
    event,
  };
}

function loadSkill(summary: string) {
  const started = applyAgentActivityEvent(
    undefined,
    envelope(1, {
      type: 'tool-execution-start',
      toolCallId: 'skill-1',
      name: 'skill',
      category: 'skill',
      summary,
      input: { action: 'load', name: 'presentation-creation' },
    }),
  );
  return applyAgentActivityEvent(
    started,
    envelope(2, {
      type: 'tool-execution-end',
      toolCallId: 'skill-1',
      name: 'skill',
      output: { ok: true },
      isError: false,
    }),
  ).entries[0];
}

describe('a finished skill load', () => {
  it('keeps the title the event carried', () => {
    expect(loadSkill('Loading skill Presentation creation')).toMatchObject({
      summary: 'Loaded skill Presentation creation',
    });
  });

  it('falls back to the skill name when the event carries no title', () => {
    expect(loadSkill('Using a skill')).toMatchObject({
      summary: 'Loaded skill presentation-creation',
    });
  });
});

describe('a narration line the server held', () => {
  function narrate(status: 'running' | 'completed', index: number) {
    return envelope(index, {
      type: 'progress-update',
      progressId: `narration:turn-1:${index}`,
      summary: 'Checking the layout.',
      status,
    });
  }

  it('leaves the steps when the held text turns out to be the answer', () => {
    let state = applyAgentActivityEvent(undefined, narrate('running', 1));
    expect(state.entries).toHaveLength(1);
    state = applyAgentActivityEvent(state, envelope(2, { type: 'text-delta', delta: 'Done.' }));
    expect(state.entries.some((entry) => entry.id === 'progress:narration:turn-1:1')).toBe(false);
  });

  it('stays in the steps once it is finished', () => {
    let state = applyAgentActivityEvent(undefined, narrate('completed', 1));
    state = applyAgentActivityEvent(state, envelope(2, { type: 'text-delta', delta: 'Done.' }));
    expect(state.entries.some((entry) => entry.id === 'progress:narration:turn-1:1')).toBe(true);
  });
});

describe('a failed step label', () => {
  function failed(name: string) {
    const started = applyAgentActivityEvent(
      undefined,
      envelope(1, {
        type: 'tool-execution-start',
        toolCallId: 'call-1',
        name,
        category: 'other',
        summary: 'Checking document pages',
        input: {},
      }),
    );
    return applyAgentActivityEvent(
      started,
      envelope(2, {
        type: 'tool-execution-end',
        toolCallId: 'call-1',
        name,
        output: 'render failed: no such file',
        isError: true,
      }),
    ).entries[0];
  }

  it('uses the tool own failure sentence when it has one', () => {
    expect(failed('render_pages')).toMatchObject({
      status: 'failed',
      summary: 'Could not open the file to check',
    });
  });

  it('names any other tool in its failure', () => {
    expect(failed('some_unlabelled_tool')).toMatchObject({
      summary: 'Some Unlabelled Tool failed',
    });
  });
});
