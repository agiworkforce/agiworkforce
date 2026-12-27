import { describe, expect, it } from 'vitest';

import {
  RESEARCH_STOPPED_STEP_NOTE,
  approvedResearchSteps,
  completedResearchSteps,
  elapsedAtStop,
  messagesAfterCount,
  parseResearchPlanEvent,
  researchReplayConfirmation,
  researchTranscriptSummary,
  stoppedResearchSteps,
} from './research-plan';

const WIRE_STEP = {
  id: 'plan-1',
  type: 'search',
  description: 'query one',
  status: 'running',
};

describe('approvedResearchSteps', () => {
  it('runs a planned search that failed again on a retry, and nothing else that failed', () => {
    const step = (id: string, type: 'search' | 'read', status: 'pending' | 'failed') => ({
      id,
      type,
      description: id,
      status,
    });
    const owed = approvedResearchSteps([
      step('plan-1', 'search', 'failed'),
      step('plan-2', 'search', 'pending'),
      step('round-1', 'search', 'failed'),
      step('saved-files', 'read', 'failed'),
    ]);

    expect(owed.map(({ id }) => id)).toEqual(['plan-1', 'plan-2']);
  });
});

describe('parseResearchPlanEvent', () => {
  it('maps the snake_case wire payload onto ResearchStep', () => {
    expect(
      parseResearchPlanEvent({
        steps: [
          {
            ...WIRE_STEP,
            status: 'completed',
            started_at: '2026-08-05T10:00:00.000Z',
            completed_at: '2026-08-05T10:00:02.000Z',
            duration_ms: 2000,
            sources_consulted: 4,
          },
        ],
      }),
    ).toEqual([
      {
        id: 'plan-1',
        type: 'search',
        description: 'query one',
        status: 'completed',
        startedAt: '2026-08-05T10:00:00.000Z',
        completedAt: '2026-08-05T10:00:02.000Z',
        durationMs: 2000,
        sourcesConsulted: 4,
      },
    ]);
  });

  it('replaces the whole plan (last-write-wins) so a late joiner is consistent', () => {
    const first = parseResearchPlanEvent({ steps: [WIRE_STEP] });
    const second = parseResearchPlanEvent({
      steps: [
        { ...WIRE_STEP, status: 'completed' },
        { id: 'synthesize', type: 'synthesize', description: 'Write report', status: 'running' },
      ],
    });
    expect(first).toHaveLength(1);
    expect(second).toHaveLength(2);
    expect(second?.[0]?.status).toBe('completed');
  });

  it('drops malformed steps instead of rendering them', () => {
    expect(
      parseResearchPlanEvent({
        steps: [
          WIRE_STEP,
          { ...WIRE_STEP, id: 'plan-2', type: 'browse' },
          { ...WIRE_STEP, id: 'plan-3', status: 'queued' },
          { ...WIRE_STEP, id: '' },
          null,
          'plan-4',
        ],
      }),
    ).toEqual([{ id: 'plan-1', type: 'search', description: 'query one', status: 'running' }]);
  });

  it('drops duplicate ids so one step cannot render twice', () => {
    const steps = parseResearchPlanEvent({
      steps: [WIRE_STEP, { ...WIRE_STEP, description: 'shadow' }],
    });
    expect(steps).toHaveLength(1);
    expect(steps?.[0]?.description).toBe('query one');
  });

  it('ignores non-numeric timing fields rather than storing NaN', () => {
    const steps = parseResearchPlanEvent({
      steps: [{ ...WIRE_STEP, duration_ms: 'soon', sources_consulted: Number.NaN }],
    });
    expect(steps?.[0]).not.toHaveProperty('durationMs');
    expect(steps?.[0]).not.toHaveProperty('sourcesConsulted');
  });

  it('returns null for anything unusable so a bad event cannot erase a good plan', () => {
    expect(parseResearchPlanEvent(null)).toBeNull();
    expect(parseResearchPlanEvent('plan')).toBeNull();
    expect(parseResearchPlanEvent({})).toBeNull();
    expect(parseResearchPlanEvent({ steps: 'nope' })).toBeNull();
    expect(parseResearchPlanEvent({ steps: [] })).toBeNull();
    expect(parseResearchPlanEvent({ steps: [{ id: 'x' }] })).toBeNull();
  });

  it('bounds an oversized plan', () => {
    const steps = parseResearchPlanEvent({
      steps: Array.from({ length: 200 }, (_, i) => ({ ...WIRE_STEP, id: `plan-${i}` })),
    });
    expect(steps).toHaveLength(50);
  });
});

describe('completedResearchSteps', () => {
  it('keeps only completed search steps (the queries a retry must not redo)', () => {
    expect(
      completedResearchSteps([
        { id: 'a', type: 'search', description: 'done', status: 'completed' },
        { id: 'b', type: 'search', description: 'pending', status: 'pending' },
        { id: 'c', type: 'search', description: 'failed', status: 'failed' },
        { id: 'd', type: 'synthesize', description: 'report', status: 'completed' },
      ]),
    ).toEqual([{ id: 'a', type: 'search', description: 'done', status: 'completed' }]);
  });

  it('handles an absent plan', () => {
    expect(completedResearchSteps(undefined)).toEqual([]);
  });
});

describe('replaying research from an older card', () => {
  const messages = [{ id: 'u1' }, { id: 'a1' }, { id: 'u2' }, { id: 'a2' }];

  it('counts the messages a replay would remove', () => {
    expect(messagesAfterCount(messages, 'a2')).toBe(0);
    expect(messagesAfterCount(messages, 'a1')).toBe(2);
    expect(messagesAfterCount(messages, 'missing')).toBe(0);
  });

  it('asks first and names what is lost only when later messages exist', () => {
    expect(researchReplayConfirmation(messages, 'a2')).toBeNull();
    expect(researchReplayConfirmation(messages, 'a1')?.description).toBe(
      'This removes the 2 messages after it in this chat. They cannot be recovered.',
    );
    expect(researchReplayConfirmation(messages.slice(0, 3), 'a1')?.description).toBe(
      'This removes the message after it in this chat. It cannot be recovered.',
    );
  });
});

describe('a stopped run', () => {
  it('marks steps that never finished as stopped and keeps finished ones', () => {
    const steps = stoppedResearchSteps(
      [
        { id: 'a', type: 'search', description: 'done', status: 'completed' },
        { id: 'b', type: 'search', description: 'live', status: 'running' },
        { id: 'c', type: 'search', description: 'queued', status: 'pending' },
      ],
      RESEARCH_STOPPED_STEP_NOTE,
    );
    expect(steps?.map((step) => step.status)).toEqual(['completed', 'dropped', 'dropped']);
    expect(steps?.[1]?.note).toBe(RESEARCH_STOPPED_STEP_NOTE);
  });

  it('still owes its planned searches when resumed, one being tried again included', () => {
    const steps = stoppedResearchSteps(
      [
        { id: 'plan-1', type: 'search', description: 'done', status: 'completed' },
        {
          id: 'plan-2',
          type: 'search',
          description: 'again',
          status: 'running',
          note: 'The search failed, so this was not researched',
        },
        { id: 'plan-3', type: 'search', description: 'queued', status: 'pending' },
      ],
      RESEARCH_STOPPED_STEP_NOTE,
    );
    expect(approvedResearchSteps(steps).map((step) => step.id)).toEqual(['plan-2', 'plan-3']);
  });

  it('keeps the time the run had been going', () => {
    const startedAt = '2026-11-27T00:00:00.000Z';
    expect(elapsedAtStop({ startedAt, elapsedMs: 5_000 }, Date.parse(startedAt) + 25_000)).toBe(
      25_000,
    );
    expect(elapsedAtStop({ elapsedMs: 7_000 }, Date.now())).toBe(7_000);
  });
});

describe('the one-line summary a finished report leaves in the transcript', () => {
  it('takes the first paragraph, without headings, citation markers or emphasis', () => {
    const report =
      '# Reducing food waste\n\n## Executive summary\n\nThe strongest evidence for **preventing waste** supports practical tools [6][10]. Other approaches rely on self-reports [2].\n\n## Details';
    expect(researchTranscriptSummary(report)).toBe(
      'The strongest evidence for preventing waste supports practical tools. Other approaches rely on self-reports.',
    );
  });

  it('ends a long paragraph at a sentence', () => {
    const long = `${'A sentence that keeps going. '.repeat(20)}`;
    const summary = researchTranscriptSummary(long);
    expect(summary.length).toBeLessThanOrEqual(280);
    expect(summary.endsWith('.')).toBe(true);
  });
});
