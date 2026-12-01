import { describe, expect, it } from 'vitest';
import { AGENT_EVENT_SCHEMA_VERSION, type AgentEventEnvelope } from '@agiworkforce/types';

import {
  applyTurnEvidenceEvent,
  finishOpenTurnActivity,
  foldTurnEvidence,
  type TurnEvidence,
  type TurnEvidenceSource,
} from '../turn-evidence';

const SESSION_ID = '83bce97a-fef2-420f-b6b0-7d6431914f06';
const TURN_ID = 'agi.chat.web.send.29987584-14d9-4a5a-ace3-be525c59989d';
const CALL_ID = 'call_deed9e0dcab944f7af64cc7eb16c8165';
const NARRATION_ID = `narration:${TURN_ID}:1`;

function envelope(sequence: number, event: AgentEventEnvelope['event']): AgentEventEnvelope {
  return {
    schemaVersion: AGENT_EVENT_SCHEMA_VERSION,
    sessionId: SESSION_ID,
    turnId: TURN_ID,
    sequence,
    emittedAtMs: 1_795_800_212_868 + sequence * 10,
    event,
  };
}

const SOURCES = [
  {
    url: 'https://news.microsoft.com/source/exec/satya-nadella/',
    title: 'Satya Nadella',
    snippet: 'Satya Nadella is Chairman and Chief Executive Officer of Microsoft.',
    position: 1,
  },
  {
    url: 'https://blogs.microsoft.com/blog/2014/02/04/introducing-microsofts-new-ceo-satya-nadella/',
    title: 'Introducing Microsoft’s new CEO: Satya Nadella',
    snippet: 'Microsoft today named Satya Nadella its next Chief Executive Officer.',
    position: 2,
  },
  {
    url: 'https://www.sec.gov/Archives/edgar/data/789019/000119312514035080/d669538dex991.htm',
    title: 'MICROSOFT CORP – 8-K EX-99.1',
    snippet: 'Microsoft Board Names Satya Nadella as CEO',
    position: 3,
  },
];

// The shape run 0bbe1254 journalled for a detached GPT search turn, with the
// ledger numbers the source-list event now carries.
const SEARCH_TURN: AgentEventEnvelope[] = [
  envelope(0, {
    type: 'task-state-changed',
    taskId: TURN_ID,
    state: 'queued',
    summary: 'Task accepted by the agent engine.',
  }),
  envelope(1, {
    type: 'task-state-changed',
    taskId: TURN_ID,
    state: 'running',
    previousState: 'queued',
    summary: 'Agent started working.',
  }),
  envelope(2, { type: 'lifecycle', phase: 'started' }),
  envelope(3, {
    type: 'progress-update',
    progressId: NARRATION_ID,
    status: 'running',
    summary: 'I’ll check',
  }),
  envelope(4, {
    type: 'progress-update',
    progressId: NARRATION_ID,
    status: 'completed',
    summary: 'I’ll check Microsoft’s leadership page.',
  }),
  envelope(18, {
    type: 'tool-execution-start',
    toolCallId: CALL_ID,
    name: 'web_search',
    category: 'web-search',
    summary: 'Searching the web',
    input: { query: 'Microsoft CEO', max_results: 4 },
  }),
  envelope(19, {
    type: 'tool-execution-end',
    toolCallId: CALL_ID,
    name: 'web_search',
    output: 'Search results for "Microsoft CEO"',
    isError: false,
    elapsedMs: 412,
  }),
  envelope(20, {
    type: 'source-list',
    toolCallId: CALL_ID,
    query: 'Microsoft CEO',
    sources: SOURCES,
  }),
  envelope(21, { type: 'text-delta', delta: 'Satya Nadella is the CEO. [1]' }),
  envelope(22, { type: 'text-delta', delta: ' He took office in 2014. [3]' }),
  envelope(128, {
    type: 'task-state-changed',
    taskId: TURN_ID,
    state: 'ready_for_review',
    previousState: 'running',
    summary: 'Agent work finished and is ready for review.',
  }),
  envelope(129, { type: 'stop', reason: 'end-turn' }),
];

describe('turn evidence', () => {
  it('folds a search turn into the numbered pages it read and the steps it took', () => {
    const evidence = foldTurnEvidence(SEARCH_TURN);

    expect(evidence.searchResults).toEqual(SOURCES);
    expect(evidence.agentActivity).toMatchObject({
      sessionId: SESSION_ID,
      turnId: TURN_ID,
      status: 'completed',
      stopReason: 'end-turn',
      lastSequence: 129,
    });
    const search = evidence.agentActivity?.entries.find((entry) => entry.kind === 'tool');
    expect(search).toMatchObject({
      kind: 'tool',
      toolCallId: CALL_ID,
      name: 'web_search',
      category: 'web-search',
      summary: 'Searching the web',
      status: 'completed',
    });
    expect(search && 'sources' in search ? search.sources : undefined).toHaveLength(3);
  });

  it('reaches the same evidence from a saved prefix plus the replayed rest as from the whole run', () => {
    const cut = SEARCH_TURN.findIndex((entry) => entry.sequence === 19);
    const saved = JSON.parse(
      JSON.stringify(foldTurnEvidence(SEARCH_TURN.slice(0, cut))),
    ) as TurnEvidence<TurnEvidenceSource>;

    let resumed: TurnEvidence<TurnEvidenceSource> = saved;
    for (const entry of SEARCH_TURN.slice(cut)) resumed = applyTurnEvidenceEvent(resumed, entry);

    expect(resumed).toEqual(foldTurnEvidence(SEARCH_TURN));
  });

  it('keeps the number a page was first given and returns the same list for an event that adds none', () => {
    const first = applyTurnEvidenceEvent(
      { agentActivity: undefined, searchResults: [] },
      envelope(20, { type: 'source-list', sources: SOURCES.slice(0, 2) }),
    );
    const repeated = applyTurnEvidenceEvent(
      first,
      envelope(21, { type: 'source-list', sources: [{ ...SOURCES[1]!, position: 9 }] }),
    );
    expect(repeated.searchResults).toBe(first.searchResults);

    const unrelated = applyTurnEvidenceEvent(
      repeated,
      envelope(22, { type: 'text-delta', delta: 'x' }),
    );
    expect(unrelated.searchResults).toBe(first.searchResults);
  });

  it('keeps an unnumbered list in arrival order, as a journal written before numbers were sent', () => {
    const evidence = foldTurnEvidence([
      envelope(2, { type: 'lifecycle', phase: 'started' }),
      envelope(20, {
        type: 'source-list',
        sources: SOURCES.map(({ position: _position, ...source }) => source),
      }),
    ]);
    expect(evidence.searchResults.map((source) => source.url)).toEqual(
      SOURCES.map((source) => source.url),
    );
    expect(evidence.searchResults.every((source) => source.position === undefined)).toBe(true);
  });

  it('names a workflow step failure in words a person can act on, once', () => {
    const evidence = foldTurnEvidence([
      envelope(2, { type: 'lifecycle', phase: 'started' }),
      envelope(3, {
        type: 'error',
        message: 'Error: Step "execute" failed after 3 retries: provider timed out',
      }),
      envelope(4, { type: 'error', message: 'provider timed out' }),
    ]);
    const errors = evidence.agentActivity?.entries.filter((entry) => entry.kind === 'error') ?? [];
    expect(errors).toHaveLength(1);
    expect(errors[0] && 'message' in errors[0] ? errors[0].message : '').not.toMatch(/Step "/);
  });

  it('reads a long step failure message without slowing down', () => {
    const messages = [
      `Error: Step "execute" failed after 3 retries:${' '.repeat(200_000)}`,
      `Error: Step "execute" failed after 3 retries:${' \t'.repeat(100_000)}provider timed out`,
      `Error:${' '.repeat(200_000)}Step "execute" failed after 3 retries`,
    ];
    for (const message of messages) {
      const started = performance.now();
      const evidence = foldTurnEvidence([
        envelope(2, { type: 'lifecycle', phase: 'started' }),
        envelope(3, { type: 'error', message }),
      ]);
      expect(performance.now() - started).toBeLessThan(1000);
      expect(evidence.agentActivity?.entries.some((entry) => entry.kind === 'error')).toBe(true);
    }
  });

  it('closes the steps of a turn whose stream ended without a terminal event', () => {
    const open = foldTurnEvidence(SEARCH_TURN.slice(0, 7)).agentActivity!;
    expect(open.status).toBe('running');

    const closed = finishOpenTurnActivity(open, {
      status: 'completed',
      completedAtMs: open.updatedAtMs,
    });
    expect(closed.status).toBe('completed');
    expect(
      closed.entries.every((entry) => !('status' in entry) || entry.status !== 'running'),
    ).toBe(true);

    const finished = foldTurnEvidence(SEARCH_TURN).agentActivity!;
    expect(finishOpenTurnActivity(finished, { status: 'failed', completedAtMs: 0 })).toBe(finished);
  });
});
