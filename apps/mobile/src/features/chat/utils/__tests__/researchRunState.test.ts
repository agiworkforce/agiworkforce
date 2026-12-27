import { approvedResearchSteps } from '@agiworkforce/types';
import type { StreamDelta } from '@/services/streaming';
import {
  completedResearchSteps,
  reduceResearchDelta,
  researchCountsSummary,
  researchResumePayload,
  settleResearchRun,
  readResearchRunState,
  type ResearchRunState,
} from '../researchRunState';

const NOW = '2026-09-13T00:00:00.000Z';

function reduce(deltas: StreamDelta[]): ResearchRunState | undefined {
  let state: ResearchRunState | undefined;
  for (const delta of deltas) {
    const next = reduceResearchDelta(state, delta, NOW);
    if (next) state = next;
  }
  return state;
}

describe('reduceResearchDelta', () => {
  it('ignores a delta with no research fields', () => {
    expect(reduceResearchDelta(undefined, { content: 'hello' } as StreamDelta, NOW)).toBeNull();
  });

  it('builds a paused plan from the plan and status events', () => {
    const state = reduce([
      {
        x_research_plan: {
          steps: [
            { id: 's1', type: 'search', description: 'Find the spec', status: 'pending' },
            { id: 's2', type: 'search', description: 'Find benchmarks', status: 'pending' },
          ],
        },
      } as StreamDelta,
      {
        x_research_status: {
          phase: 'awaiting_approval',
          label: 'Review the plan',
          max_iterations: 6,
          max_searches: 12,
        },
      } as StreamDelta,
    ]);

    expect(state?.phase).toBe('awaiting_approval');
    expect(state?.label).toBe('Review the plan');
    expect(state?.steps).toHaveLength(2);
    expect(state?.startedAt).toBe(NOW);
    expect(approvedResearchSteps(state?.steps)).toHaveLength(2);
  });

  it('keeps the snippet the gateway sends in encrypted_content for a resume', () => {
    const state = reduce([
      { x_research_status: { phase: 'searching' } } as StreamDelta,
      {
        x_search_results: {
          content: [
            {
              type: 'web_search_result',
              url: 'https://a.example',
              title: 'A',
              encrypted_content: 'What the page says',
            },
          ],
        },
      } as StreamDelta,
    ]);

    expect(state?.sourcesForRetry).toEqual([
      { url: 'https://a.example', title: 'A', snippet: 'What the page says' },
    ]);
  });

  it('never keeps the provider opaque encrypted_content token as a snippet', () => {
    const token = `EqoBCiQIBhgCIkA3NzQ1ZjU4YyhYmNkLTQ5ZTEtOGE4NiZWJhNzBkOWU5Nzk3EgxkMTJlZmNiZmU0NTYaDG1haW4${'Qx7Zk2'.repeat(12)}`;
    const state = reduce([
      { x_research_status: { phase: 'searching' } } as StreamDelta,
      {
        x_search_results: {
          content: [
            {
              type: 'web_search_result',
              url: 'https://a.example',
              title: 'A',
              encrypted_content: token,
            },
            {
              type: 'web_search_result',
              url: 'https://b.example',
              title: 'B',
              encrypted_content: token,
              snippet: 'Readable summary of page B',
            },
          ],
        },
      } as StreamDelta,
    ]);

    expect(state?.sourcesForRetry).toEqual([
      { url: 'https://a.example', title: 'A' },
      { url: 'https://b.example', title: 'B', snippet: 'Readable summary of page B' },
    ]);
  });

  it('tracks progress counts and accumulates deduped sources', () => {
    const state = reduce([
      { x_research_status: { phase: 'searching', iteration: 2, max_iterations: 6 } } as StreamDelta,
      {
        x_search_results: {
          content: [
            { type: 'web_search_result', url: 'https://a.example', title: 'A' },
            { type: 'web_search_result', url: 'https://b.example', title: 'B' },
            { type: 'other', url: 'https://c.example' },
          ],
        },
      } as StreamDelta,
      {
        x_search_results: {
          content: [
            { type: 'web_search_result', url: 'https://a.example', title: 'A' },
            { type: 'web_search_result', url: 'https://d.example', title: 'D' },
          ],
        },
      } as StreamDelta,
      {
        x_research_status: {
          phase: 'searching',
          searches: 4,
          max_searches: 12,
          sources: 3,
          elapsed_ms: 21_000,
        },
      } as StreamDelta,
    ]);

    expect(state?.phase).toBe('searching');
    expect(state?.sourcesForRetry?.map((source) => source.url)).toEqual([
      'https://a.example',
      'https://b.example',
      'https://d.example',
    ]);
    expect(researchCountsSummary(state!)).toEqual([
      'round 2 of 6',
      '4 of 12 searches',
      '3 sources',
    ]);
  });

  it('reaches the report phase and stops counting against the budget', () => {
    const state = reduce([
      { x_research_status: { phase: 'synthesizing' } } as StreamDelta,
      {
        x_research_status: {
          phase: 'complete',
          label: 'Research complete',
          searches: 5,
          max_searches: 12,
          sources: 9,
          elapsed_ms: 64_000,
        },
      } as StreamDelta,
    ]);

    expect(state?.phase).toBe('complete');
    expect(researchCountsSummary(state!)).toEqual(['5 searches', '9 sources']);
  });

  it('records the failure label as the run error', () => {
    const state = reduce([
      { x_research_status: { phase: 'searching' } } as StreamDelta,
      {
        x_research_status: { phase: 'error', label: 'Research provider unavailable' },
      } as StreamDelta,
    ]);

    expect(state?.phase).toBe('error');
    expect(state?.error).toBe('Research provider unavailable');
  });

  it('replaces the plan on each plan snapshot rather than appending', () => {
    const state = reduce([
      {
        x_research_plan: {
          steps: [{ id: 's1', type: 'search', description: 'One', status: 'pending' }],
        },
      } as StreamDelta,
      {
        x_research_plan: {
          steps: [
            { id: 's1', type: 'search', description: 'One', status: 'completed' },
            { id: 's2', type: 'search', description: 'Two', status: 'running' },
            {
              id: 's3',
              type: 'search',
              description: 'Three',
              status: 'dropped',
              note: 'Budget spent',
            },
          ],
        },
      } as StreamDelta,
    ]);

    expect(state?.steps).toHaveLength(3);
    expect(completedResearchSteps(state?.steps).map((step) => step.id)).toEqual(['s1']);
    expect(state?.steps?.[2]?.note).toBe('Budget spent');
  });
});

describe('settleResearchRun', () => {
  it('marks a live run interrupted when the user stops it', () => {
    const settled = settleResearchRun({ phase: 'searching' }, 'interrupted');
    expect(settled?.phase).toBe('interrupted');
    expect(settled?.label).toBe('Research stopped');
  });

  it('marks a live run failed with the visible error', () => {
    const settled = settleResearchRun({ phase: 'synthesizing' }, 'error', 'Network died');
    expect(settled?.phase).toBe('error');
    expect(settled?.error).toBe('Network died');
  });

  it('leaves an already terminal run alone', () => {
    expect(settleResearchRun({ phase: 'complete' }, 'error', 'x')).toBeNull();
    expect(settleResearchRun({ phase: 'interrupted' }, 'error', 'x')).toBeNull();
    expect(settleResearchRun(undefined, 'interrupted')).toBeNull();
  });
});

describe('researchResumePayload', () => {
  it('carries gathered sources, completed steps, and the steps still owed', () => {
    const research: ResearchRunState = {
      phase: 'interrupted',
      sourcesForRetry: [{ url: 'https://a.example', title: 'A' }],
      steps: [
        { id: 's1', type: 'search', description: 'One', status: 'completed' },
        { id: 's2', type: 'search', description: 'Two', status: 'pending' },
        { id: 's3', type: 'synthesize', description: 'Write', status: 'pending' },
      ],
    };
    const payload = researchResumePayload(research);
    expect(payload.sources).toHaveLength(1);
    expect(payload.steps.map((step) => step.id)).toEqual(['s1']);
    expect(payload.approvedSteps.map((step) => step.id)).toEqual(['s2']);
    expect(payload.deliverable).toBeUndefined();
  });

  it('sends every planned search a failed run did not finish', () => {
    const search = (id: string, status: 'failed' | 'dropped' | 'completed', note?: string) => ({
      id,
      type: 'search' as const,
      description: id,
      status,
      ...(note ? { note } : {}),
    });
    const payload = researchResumePayload({
      phase: 'error',
      steps: [
        search('plan-1', 'completed'),
        search('plan-2', 'failed', 'The search could not run, so this was not researched'),
        search('plan-3', 'dropped', 'not searched: the usage left would not cover more searches'),
        search('plan-4', 'dropped', 'outside the question'),
      ],
    });
    expect(payload.steps.map((step) => step.id)).toEqual(['plan-1']);
    expect(payload.approvedSteps.map(({ id, status }) => [id, status])).toEqual([
      ['plan-2', 'pending'],
      ['plan-3', 'pending'],
    ]);
  });

  it('carries the approved deliverable so a retry keeps the chosen depth and format', () => {
    const deliverable = {
      depth: 'executive-summary' as const,
      format: 'bullet-brief' as const,
      minSources: 5,
      stopWhenNoNewSources: false,
      saveToLibrary: true,
    };
    const payload = researchResumePayload({ phase: 'interrupted', deliverable });
    expect(payload.deliverable).toEqual(deliverable);
  });
});

describe('the Deep Research run id', () => {
  const RUN_ID = '11111111-1111-4111-8111-111111111111';

  it('keeps the id the plan event carried and sends it back on a resume', () => {
    const state = reduce([
      {
        x_research_plan: {
          run_id: RUN_ID,
          steps: [{ id: 's1', type: 'search', description: 'One', status: 'pending' }],
        },
      } as StreamDelta,
    ]);

    expect(state?.runId).toBe(RUN_ID);
    expect(researchResumePayload(state!).runId).toBe(RUN_ID);
  });

  it('takes the newest id when a continuation hands out a fresh one', () => {
    const state = reduce([
      { x_research_plan: { run_id: RUN_ID } } as StreamDelta,
      { x_research_plan: { run_id: 'fresh-run-id' } } as StreamDelta,
    ]);

    expect(state?.runId).toBe('fresh-run-id');
  });

  it('sends no id for a run that never had one', () => {
    expect(researchResumePayload({ phase: 'interrupted' }).runId).toBeUndefined();
  });
});

describe('research deliverable continuity', () => {
  const plan = {
    steps: [{ id: 's1', type: 'search', description: 'One', status: 'pending' }],
    run: {
      files: false,
      allow_domains: [],
      deny_domains: [],
      connectors: [],
      deliverable: {
        depth: 'executive-summary',
        format: 'bullet-brief',
        minSources: 3,
        stopWhenNoNewSources: false,
        saveToLibrary: true,
      },
    },
  };

  it('captures the deliverable the server echoes on the plan event', () => {
    const state = reduce([
      { x_research_status: { phase: 'awaiting_approval' } } as StreamDelta,
      { x_research_plan: plan } as StreamDelta,
    ]);
    expect(state?.deliverable).toEqual({
      depth: 'executive-summary',
      format: 'bullet-brief',
      minSources: 3,
      stopWhenNoNewSources: false,
      saveToLibrary: true,
    });
  });

  it('keeps the deliverable through an interruption into the resume payload', () => {
    const running = reduce([
      { x_research_plan: plan } as StreamDelta,
      { x_research_status: { phase: 'searching' } } as StreamDelta,
    ]);
    const settled = settleResearchRun(running, 'interrupted');
    expect(settled).not.toBeNull();
    const payload = researchResumePayload(settled as ResearchRunState);
    expect(payload.deliverable).toMatchObject({
      depth: 'executive-summary',
      format: 'bullet-brief',
    });
    expect(payload.approvedSteps.map((step) => step.id)).toEqual(['s1']);
  });

  it('recovers the deliverable from a hydrated message that persisted only runConfig', () => {
    const hydrated = readResearchRunState({
      phase: 'interrupted',
      runConfig: {
        sources: { files: false, allowDomains: [], denyDomains: [], connectors: [] },
        deliverable: { depth: 'executive-summary', format: 'prose-with-tables' },
      },
    });
    expect(hydrated?.deliverable).toMatchObject({
      depth: 'executive-summary',
      format: 'prose-with-tables',
      minSources: 0,
    });
  });

  it('leaves the deliverable absent when no run configuration was recorded', () => {
    expect(readResearchRunState({ phase: 'interrupted' })?.deliverable).toBeUndefined();
    expect(
      readResearchRunState({ phase: 'interrupted', runConfig: 'nope' })?.deliverable,
    ).toBeUndefined();
  });
});

describe('readResearchRunState', () => {
  it('accepts a stored run and rejects anything without a known phase', () => {
    expect(readResearchRunState({ phase: 'complete' })?.phase).toBe('complete');
    expect(readResearchRunState({ phase: 'nonsense' })).toBeUndefined();
    expect(readResearchRunState(null)).toBeUndefined();
    expect(readResearchRunState([{ phase: 'complete' }])).toBeUndefined();
  });

  it('keeps only a well formed run configuration and plan questions from a stored run', () => {
    const stored = {
      phase: 'awaiting_approval',
      questions: ['Which region?', 7, '   '],
      runConfig: {
        sources: { files: 'yes', allowDomains: ['iea.org', 3], denyDomains: 'x', connectors: [] },
        deliverable: { depth: 'executive-summary', format: 'bullet-brief' },
      },
    };
    const state = readResearchRunState(stored);
    expect(state?.questions).toEqual(['Which region?']);
    expect(state?.runConfig?.sources).toEqual({
      files: false,
      allowDomains: ['iea.org'],
      denyDomains: [],
      connectors: [],
    });
    expect(state?.runConfig?.deliverable).toMatchObject({ depth: 'executive-summary' });
    expect(readResearchRunState(stored)).toBe(state);
    expect(
      readResearchRunState({ phase: 'paused', runConfig: { sources: {} }, questions: 'Why?' }),
    ).toEqual({ phase: 'paused' });
  });
});

describe('plan questions and run configuration', () => {
  it('reads the questions and the run configuration the plan event carries', () => {
    const state = reduce([
      {
        x_research_plan: {
          steps: [{ id: 's1', type: 'search', description: 'One', status: 'pending' }],
          questions: ['Which region?', '', 'Home or utility scale?'],
          run: {
            files: true,
            allow_domains: ['iea.org'],
            deny_domains: ['example-blog.com'],
            connectors: ['gmail'],
            deliverable: { depth: 'full-report', format: 'bullet-brief' },
          },
        },
      } as StreamDelta,
    ]);
    expect(state?.questions).toEqual(['Which region?', 'Home or utility scale?']);
    expect(state?.runConfig?.sources).toEqual({
      files: true,
      allowDomains: ['iea.org'],
      denyDomains: ['example-blog.com'],
      connectors: ['gmail'],
    });
    expect(state?.deliverable).toEqual(state?.runConfig?.deliverable);
  });

  it('keeps the questions when a later plan event updates the steps', () => {
    const state = reduce([
      {
        x_research_plan: {
          steps: [{ id: 's1', type: 'search', description: 'One', status: 'pending' }],
          questions: ['Which region?'],
        },
      } as StreamDelta,
      {
        x_research_plan: {
          steps: [{ id: 's1', type: 'search', description: 'One', status: 'running' }],
        },
      } as StreamDelta,
    ]);
    expect(state?.questions).toEqual(['Which region?']);
    expect(state?.steps?.[0]?.status).toBe('running');
  });
});
