import { describe, expect, it } from 'vitest';
import type { AgentEvent, AgentEventEnvelope } from '@agiworkforce/types/protocol';
import {
  applyAgentActivityEvent,
  finishAgentActivityLocally,
  hasUnavailableWebSearch,
  isLocalPlaceholderActivityEntry,
  startAgentActivityLocally,
} from '../agentActivity';
import type {
  AgentActivityEntry,
  AgentActivityState,
  AgentActivityToolEntry,
} from '../agentActivity';
import { AGENT_EVENT_SCHEMA_VERSION } from '@agiworkforce/types';

const UNAVAILABLE_PREFIX = 'Code execution is unavailable for this request';
const UNAVAILABLE_PADDING_LENGTH = 100_000;
const UNAVAILABLE_BUDGET_MS = 1_000;

function isToolEntry(entry: AgentActivityEntry | undefined): entry is AgentActivityToolEntry {
  return entry?.kind === 'tool';
}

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

describe('a declined tool call', () => {
  it('stays declined when the server ends it without an error', () => {
    const start = startAgentActivityLocally({
      sessionId: 'session-1',
      turnId: 'turn-1',
      summary: 'Starting',
      startedAtMs: 900,
    });
    let state = applyAgentActivityEvent(
      start,
      envelope(0, {
        type: 'approval-requested',
        approvalId: 'search-1',
        toolCallId: 'search-1',
        name: 'web_search',
        category: 'web-search',
        summary: 'Search the web',
        input: { query: 'headline' },
      }),
    );
    state = applyAgentActivityEvent(
      state,
      envelope(1, { type: 'approval-resolved', approvalId: 'search-1', decision: 'denied' }),
    );
    state = applyAgentActivityEvent(
      state,
      envelope(2, {
        type: 'tool-execution-end',
        toolCallId: 'search-1',
        name: 'web_search',
        output: 'The user denied permission to run this tool.',
        isError: false,
        elapsedMs: 0,
      }),
    );
    const entry = state.entries.find((candidate) => candidate.id === 'tool:search-1');
    expect(isToolEntry(entry) && entry.approval?.decision).toBe('denied');
    expect(isToolEntry(entry) && entry.status).toBe('failed');
    expect(isToolEntry(entry) && entry.summary).toBe('Search the web');
    expect(isToolEntry(entry) && entry.error).toBe('Tool use denied');
    expect(isToolEntry(entry) && entry.completedAtMs).toBe(1_200);

    state = applyAgentActivityEvent(state, envelope(3, { type: 'stop', reason: 'end-turn' }));
    expect(state.status).toBe('completed');
  });

  it('asks afresh when a decided call id is requested again for another tool', () => {
    let state = applyAgentActivityEvent(
      undefined,
      envelope(0, {
        type: 'approval-requested',
        approvalId: 'call-1',
        toolCallId: 'call-1',
        name: 'web_search',
        category: 'web-search',
        summary: 'Search the web',
        input: { query: 'headline' },
      }),
    );
    state = applyAgentActivityEvent(
      state,
      envelope(1, { type: 'approval-resolved', approvalId: 'call-1', decision: 'denied' }),
    );
    state = applyAgentActivityEvent(
      state,
      envelope(2, {
        type: 'tool-execution-end',
        toolCallId: 'call-1',
        name: 'web_search',
        output: 'The user denied permission to run this tool.',
        isError: false,
        elapsedMs: 0,
      }),
    );
    state = applyAgentActivityEvent(
      state,
      envelope(3, {
        type: 'source-list',
        toolCallId: 'call-1',
        query: 'headline',
        sources: [{ url: 'https://example.com/news', title: 'News' }],
      }),
    );
    state = applyAgentActivityEvent(
      state,
      envelope(4, {
        type: 'approval-requested',
        approvalId: 'call-1-again',
        toolCallId: 'call-1',
        name: 'run_command',
        category: 'shell',
        summary: 'Run a command',
        input: { command: 'ls' },
      }),
    );

    const tools = state.entries.filter(isToolEntry);
    expect(tools).toHaveLength(1);
    const [entry] = tools;
    expect(entry).toMatchObject({
      name: 'run_command',
      category: 'shell',
      summary: 'Run a command',
      input: { command: 'ls' },
      status: 'awaiting-approval',
      approval: { id: 'call-1-again' },
    });
    expect(entry?.approval?.decision).toBeUndefined();
    expect(entry).not.toHaveProperty('error');
    expect(entry).not.toHaveProperty('output');
    expect(entry).not.toHaveProperty('elapsedMs');
    expect(entry).not.toHaveProperty('completedAtMs');
    expect(entry).not.toHaveProperty('unavailable');
    expect(entry).not.toHaveProperty('sources');
    expect(entry).not.toHaveProperty('query');
    expect(entry?.startedAtMs).toBe(1_400);
    expect(state.status).toBe('awaiting-approval');
  });
});

describe('portable agent activity projection', () => {
  it('creates a local starting action that canonical provider activity replaces', () => {
    const starting = startAgentActivityLocally({
      sessionId: 'session-1',
      turnId: 'turn-1',
      summary: 'Starting the task',
      startedAtMs: 900,
    });
    expect(starting).toMatchObject({
      status: 'running',
      lastSequence: -1,
      entries: [expect.objectContaining({ summary: 'Starting the task', status: 'running' })],
    });

    const canonical = applyAgentActivityEvent(
      starting,
      envelope(0, {
        type: 'progress-update',
        progressId: 'planning',
        summary: 'Planning the workspace task',
        status: 'running',
      }),
    );
    expect(canonical.entries).toEqual([
      expect.objectContaining({ summary: 'Planning the workspace task', status: 'running' }),
    ]);
    expect(JSON.stringify(canonical)).not.toContain('Starting the task');
  });

  it('shows a queued call as waiting, then its command, its writes and the turn diff', () => {
    const start = startAgentActivityLocally({
      sessionId: 'session-1',
      turnId: 'turn-1',
      summary: 'Starting',
      startedAtMs: 900,
    });

    let state = applyAgentActivityEvent(
      start,
      envelope(0, {
        type: 'tool-execution-queued',
        toolCallId: 'call-1',
        name: 'run_command',
        category: 'shell',
        position: 1,
        queueDepth: 3,
      }),
    );
    const queued = state.entries.find((entry) => entry.id === 'tool:call-1');
    expect(isToolEntry(queued) && queued.status).toBe('pending');
    expect(isToolEntry(queued) && queued.queue).toEqual({ position: 1, depth: 3 });

    state = applyAgentActivityEvent(
      state,
      envelope(1, {
        type: 'command-started',
        toolCallId: 'call-1',
        command: 'pnpm build',
        cwd: '/repo',
      }),
    );
    state = applyAgentActivityEvent(
      state,
      envelope(2, {
        type: 'file-changed',
        toolCallId: 'call-1',
        path: 'dist/index.js',
        change: 'created',
      }),
    );
    const ran = state.entries.find((entry) => entry.id === 'tool:call-1');
    expect(isToolEntry(ran) && ran.command).toBe('pnpm build');
    expect(isToolEntry(ran) && ran.commandCwd).toBe('/repo');
    expect(isToolEntry(ran) && ran.files).toEqual([{ path: 'dist/index.js', change: 'created' }]);

    state = applyAgentActivityEvent(
      state,
      envelope(3, { type: 'turn-diff', unifiedDiff: '+one', paths: ['dist/index.js'] }),
    );
    expect(state.turnDiff).toEqual({ unifiedDiff: '+one', paths: ['dist/index.js'] });
  });

  it('leaves a command or a write with no step of its own to attach to alone', () => {
    const start = startAgentActivityLocally({
      sessionId: 'session-1',
      turnId: 'turn-1',
      summary: 'Starting',
      startedAtMs: 900,
    });
    const orphaned = applyAgentActivityEvent(
      start,
      envelope(0, { type: 'command-started', toolCallId: 'never-seen', command: 'rm -rf /' }),
    );
    expect(JSON.stringify(orphaned)).not.toContain('rm -rf /');
  });

  it('does not treat a retry placeholder as a suppressible local placeholder', () => {
    const retrying = startAgentActivityLocally({
      sessionId: 'session-1',
      turnId: 'turn-1',
      summary: 'Retrying',
      startedAtMs: 900,
      isRetry: true,
    });
    expect(isLocalPlaceholderActivityEntry(retrying.entries[0] as AgentActivityEntry)).toBe(false);

    const canonical = applyAgentActivityEvent(
      retrying,
      envelope(0, {
        type: 'progress-update',
        progressId: 'planning',
        summary: 'Planning the workspace task',
        status: 'running',
      }),
    );
    expect(canonical.entries).toEqual([
      expect.objectContaining({ summary: 'Planning the workspace task', status: 'running' }),
    ]);
    expect(JSON.stringify(canonical)).not.toContain('Retrying');
  });

  it('keeps a tool entry a local bridge appended before the first canonical event of the turn arrives', () => {
    const starting = startAgentActivityLocally({
      sessionId: 'session-1',
      turnId: 'turn-1',
      summary: 'Starting the task',
      startedAtMs: 900,
    });

    const bridged = {
      ...starting,
      entries: [
        ...starting.entries,
        {
          kind: 'tool',
          id: 'tool:native-web-search',
          toolCallId: 'native-web-search',
          name: 'web_search',
          category: 'web-search',
          summary: 'Reading 3 sources',
          status: 'running',
          startedAtMs: 950,
        } satisfies AgentActivityToolEntry,
      ],
    };

    const next = applyAgentActivityEvent(
      bridged,
      envelope(0, { type: 'text-delta', delta: 'Here is what I found. ' }),
    );

    const tool = next.entries.find((entry) => entry.id === 'tool:native-web-search');
    expect(isToolEntry(tool)).toBe(true);
    expect(tool).toMatchObject({ summary: 'Reading 3 sources', status: 'running' });
    expect(JSON.stringify(next)).not.toContain('Starting the task');
  });

  it('can complete a local starting action when a provider returns without activity events', () => {
    const starting = startAgentActivityLocally({
      sessionId: 'session-1',
      turnId: 'turn-1',
      summary: 'Starting the task',
      startedAtMs: 900,
    });
    const completed = finishAgentActivityLocally(starting, {
      status: 'completed',
      completedAtMs: 1_200,
    });

    expect(completed).toMatchObject({
      status: 'completed',
      stopReason: 'end-turn',
      completedAtMs: 1_200,
      entries: [
        expect.objectContaining({
          summary: 'Response ready',
          status: 'completed',
          completedAtMs: 1_200,
        }),
      ],
    });

    const cancelled = finishAgentActivityLocally(starting, {
      status: 'cancelled',
      completedAtMs: 1_300,
    });
    expect(cancelled.entries).toEqual([
      expect.objectContaining({ summary: 'Response cancelled', status: 'cancelled' }),
    ]);
  });

  it('projects canonical task states without inventing a surface-local enum', () => {
    let state = applyAgentActivityEvent(
      undefined,
      envelope(0, {
        type: 'task-state-changed',
        taskId: 'turn-1',
        state: 'running',
        summary: 'Agent started work.',
      }),
    );

    state = applyAgentActivityEvent(
      state,
      envelope(1, {
        type: 'task-state-changed',
        taskId: 'turn-1',
        previousState: 'running',
        state: 'awaiting_input',
        summary: 'Approval is required.',
      }),
    );

    expect(state.taskId).toBe('turn-1');
    expect(state.taskState).toBe('awaiting_input');
    expect(state.status).toBe('awaiting-approval');
  });

  it('projects a tool run, sources, approval, artifact, and compaction into one ordered state', () => {
    let state = applyAgentActivityEvent(
      undefined,
      envelope(0, { type: 'lifecycle', phase: 'started' }),
    );
    state = applyAgentActivityEvent(
      state,
      envelope(1, {
        type: 'progress-update',
        progressId: 'plan',
        summary: 'Planning the research pass',
        detail: 'Selecting official sources only',
        status: 'running',
      }),
    );
    state = applyAgentActivityEvent(
      state,
      envelope(2, {
        type: 'tool-execution-start',
        toolCallId: 'search-1',
        name: 'web_search',
        category: 'web-search',
        summary: 'Searching official sources',
        input: { query: 'official agent documentation' },
      }),
    );
    state = applyAgentActivityEvent(
      state,
      envelope(3, {
        type: 'source-list',
        toolCallId: 'search-1',
        query: 'official agent documentation',
        sources: [
          {
            url: 'https://example.com/docs',
            title: 'Official documentation',
            snippet: 'Primary source',
          },
        ],
      }),
    );
    state = applyAgentActivityEvent(
      state,
      envelope(4, {
        type: 'approval-requested',
        approvalId: 'approval-1',
        toolCallId: 'search-1',
        name: 'web_search',
        category: 'web-search',
        summary: 'Search official sources',
        input: { query: 'official agent documentation' },
        riskLevel: 'low',
      }),
    );
    state = applyAgentActivityEvent(
      state,
      envelope(5, {
        type: 'approval-resolved',
        approvalId: 'approval-1',
        decision: 'approved-for-session',
      }),
    );
    state = applyAgentActivityEvent(
      state,
      envelope(6, {
        type: 'tool-execution-end',
        toolCallId: 'search-1',
        name: 'web_search',
        output: { matches: 1 },
        isError: false,
        elapsedMs: 725,
      }),
    );
    state = applyAgentActivityEvent(
      state,
      envelope(7, {
        type: 'context-compacted',
        beforeTokens: 98_000,
        afterTokens: 31_000,
        summary: 'Kept the verified findings and open questions',
      }),
    );
    state = applyAgentActivityEvent(
      state,
      envelope(8, {
        type: 'artifact-produced',
        artifactId: 'report-1',
        name: 'research-report.html',
        mimeType: 'text/html',
        uri: '/api/files/report-1',
        sizeBytes: 2048,
      }),
    );
    state = applyAgentActivityEvent(state, envelope(9, { type: 'stop', reason: 'end-turn' }));

    expect(state).toMatchObject({
      schemaVersion: 1,
      sessionId: 'session-1',
      turnId: 'turn-1',
      lastSequence: 9,
      status: 'completed',
      startedAtMs: 1_000,
      completedAtMs: 1_900,
      stopReason: 'end-turn',
    });
    expect(state.entries).toHaveLength(4);
    expect(state.entries[0]).toMatchObject({
      kind: 'progress',
      id: 'progress:plan',
      summary: 'Planning the research pass',
      status: 'running',
    });
    expect(state.entries[1]).toMatchObject({
      kind: 'tool',
      id: 'tool:search-1',
      name: 'web_search',
      category: 'web-search',
      summary: 'Searching official sources',
      status: 'completed',
      elapsedMs: 725,
      approval: {
        id: 'approval-1',
        decision: 'approved-for-session',
        riskLevel: 'low',
      },
      query: 'official agent documentation',
      sources: [{ url: 'https://example.com/docs', title: 'Official documentation' }],
    });
    expect(state.entries[2]).toMatchObject({
      kind: 'context',
      summary: 'Kept the verified findings and open questions',
      beforeTokens: 98_000,
      afterTokens: 31_000,
    });
    expect(state.entries[3]).toMatchObject({
      kind: 'artifact',
      artifactId: 'report-1',
      name: 'research-report.html',
    });
  });

  it('ignores duplicate and out-of-order envelopes', () => {
    const first = applyAgentActivityEvent(
      undefined,
      envelope(2, {
        type: 'progress-update',
        progressId: 'p1',
        summary: 'First accepted summary',
        status: 'running',
      }),
    );

    const duplicate = applyAgentActivityEvent(
      first,
      envelope(2, {
        type: 'progress-update',
        progressId: 'p1',
        summary: 'Must be ignored',
        status: 'failed',
      }),
    );
    const older = applyAgentActivityEvent(
      duplicate,
      envelope(1, { type: 'error', message: 'Must also be ignored' }),
    );

    expect(older).toBe(first);
    expect(older.entries).toEqual([
      expect.objectContaining({ summary: 'First accepted summary', status: 'running' }),
    ]);
  });

  it('starts a fresh projection when the server starts another turn', () => {
    const previous = applyAgentActivityEvent(
      undefined,
      envelope(4, {
        type: 'progress-update',
        progressId: 'old',
        summary: 'Old turn',
        status: 'completed',
      }),
    );
    const next = applyAgentActivityEvent(previous, {
      ...envelope(0, { type: 'lifecycle', phase: 'started' }),
      turnId: 'turn-2',
      emittedAtMs: 5_000,
    });

    expect(next.turnId).toBe('turn-2');
    expect(next.status).toBe('running');
    expect(next.entries).toEqual([]);
    expect(next.startedAtMs).toBe(5_000);
  });

  it('names the skill a finished load step read', () => {
    let state = applyAgentActivityEvent(
      undefined,
      envelope(1, {
        type: 'tool-execution-start',
        toolCallId: 'skill-1',
        name: 'skill',
        category: 'skill',
        summary: 'Loading skill artifact-design',
        input: { action: 'load', name: 'artifact-design' },
      }),
    );
    state = applyAgentActivityEvent(
      state,
      envelope(2, {
        type: 'tool-execution-end',
        toolCallId: 'skill-1',
        name: 'skill',
        output: { ok: true },
        isError: false,
      }),
    );

    expect(state.entries[0]).toMatchObject({
      kind: 'tool',
      status: 'completed',
      summary: 'Loaded skill artifact-design',
    });
  });

  it('keeps the start summary for a skill step that only listed the catalog', () => {
    let state = applyAgentActivityEvent(
      undefined,
      envelope(1, {
        type: 'tool-execution-start',
        toolCallId: 'skill-2',
        name: 'skill',
        category: 'skill',
        summary: 'Reading skill',
        input: { action: 'list' },
      }),
    );
    state = applyAgentActivityEvent(
      state,
      envelope(2, {
        type: 'tool-execution-end',
        toolCallId: 'skill-2',
        name: 'skill',
        output: { ok: true },
        isError: false,
      }),
    );

    expect(state.entries[0]).toMatchObject({ status: 'completed', summary: 'Reading skill' });
  });

  it('closes the writing-response row when a tool call interrupts generation, in order', () => {
    let state = applyAgentActivityEvent(
      undefined,
      envelope(0, { type: 'text-delta', delta: 'Let me check that for you. ' }),
    );
    state = applyAgentActivityEvent(
      state,
      envelope(1, {
        type: 'tool-execution-start',
        toolCallId: 'search-1',
        name: 'web_search',
        category: 'web-search',
        summary: 'Searching official sources',
        input: { query: 'official agent documentation' },
      }),
    );
    state = applyAgentActivityEvent(
      state,
      envelope(2, {
        type: 'tool-execution-end',
        toolCallId: 'search-1',
        name: 'web_search',
        output: { matches: 1 },
        isError: false,
        elapsedMs: 50,
      }),
    );
    state = applyAgentActivityEvent(
      state,
      envelope(3, { type: 'text-delta', delta: 'Here is the answer.' }),
    );

    expect(state.entries).toHaveLength(3);
    expect(state.entries[0]).toMatchObject({
      kind: 'progress',
      summary: 'Writing response',
      status: 'completed',
      completedAtMs: 1_100,
    });
    expect(state.entries[1]).toMatchObject({
      kind: 'tool',
      id: 'tool:search-1',
      status: 'completed',
    });
    expect(state.entries[2]).toMatchObject({
      kind: 'progress',
      summary: 'Writing response',
      status: 'running',
    });
    expect(state.entries[0]!.id).not.toBe(state.entries[2]!.id);
  });

  it('records a terminal error without exposing reasoning or text deltas as activity rows', () => {
    let state = applyAgentActivityEvent(
      undefined,
      envelope(0, { type: 'reasoning-delta', delta: 'private scratchpad' }),
    );
    state = applyAgentActivityEvent(state, envelope(1, { type: 'text-delta', delta: 'answer' }));
    state = applyAgentActivityEvent(
      state,
      envelope(2, { type: 'error', message: 'Sandbox unavailable', retryable: true }),
    );

    expect(state.status).toBe('failed');
    expect(state.entries).toEqual([
      expect.objectContaining({
        kind: 'error',
        message: 'Sandbox unavailable',
        retryable: true,
      }),
    ]);
    expect(JSON.stringify(state)).not.toContain('private scratchpad');
  });

  it('honestly finalizes in-flight work when the local transport is cancelled or fails', () => {
    let running = applyAgentActivityEvent(
      undefined,
      envelope(0, {
        type: 'progress-update',
        progressId: 'research',
        summary: 'Researching official sources',
        status: 'running',
      }),
    );
    running = applyAgentActivityEvent(
      running,
      envelope(1, {
        type: 'tool-execution-start',
        toolCallId: 'search-1',
        name: 'web_search',
        category: 'web-search',
        summary: 'Searching official sources',
        input: { query: 'official sources' },
      }),
    );

    const cancelled = finishAgentActivityLocally(running, {
      status: 'cancelled',
      completedAtMs: 2_000,
    });
    expect(cancelled).toMatchObject({
      status: 'cancelled',
      stopReason: 'cancelled',
      completedAtMs: 2_000,
      updatedAtMs: 2_000,
    });
    expect(cancelled.entries).toEqual([
      expect.objectContaining({ kind: 'progress', status: 'cancelled', completedAtMs: 2_000 }),
      expect.objectContaining({ kind: 'tool', status: 'cancelled', completedAtMs: 2_000 }),
    ]);

    const failed = finishAgentActivityLocally(running, {
      status: 'failed',
      completedAtMs: 2_100,
      error: 'Connection lost',
    });
    expect(failed).toMatchObject({ status: 'failed', stopReason: 'error', completedAtMs: 2_100 });
    expect(failed.entries).toEqual([
      expect.objectContaining({ kind: 'progress', status: 'failed', completedAtMs: 2_100 }),
      expect.objectContaining({
        kind: 'tool',
        status: 'failed',
        error: 'Connection lost',
        completedAtMs: 2_100,
      }),
      expect.objectContaining({ kind: 'error', message: 'Connection lost' }),
    ]);
    expect(failed.lastSequence).toBe(running.lastSequence);
  });

  it('can fail a nominally completed projection when host protocol validation rejects it', () => {
    const completed = applyAgentActivityEvent(
      applyAgentActivityEvent(undefined, envelope(0, { type: 'lifecycle', phase: 'started' })),
      envelope(1, { type: 'stop', reason: 'end-turn' }),
    );

    const failed = finishAgentActivityLocally(completed, {
      status: 'failed',
      completedAtMs: 2_200,
      error: 'Completed without renderable output',
      overrideTerminal: true,
    });

    expect(failed).toMatchObject({
      status: 'failed',
      stopReason: 'error',
      completedAtMs: 2_200,
    });
    expect(failed.entries).toContainEqual(
      expect.objectContaining({
        kind: 'error',
        message: 'Completed without renderable output',
      }),
    );
  });
});

describe('run outcome versus stop reason', () => {
  function runWith(toolResults: readonly boolean[]): ReturnType<typeof applyAgentActivityEvent> {
    let state = startAgentActivityLocally({
      sessionId: 'session-1',
      turnId: 'turn-1',
      summary: 'Starting the task',
      startedAtMs: 900,
    });
    let sequence = 0;
    toolResults.forEach((succeeded, index) => {
      const toolCallId = `tool-${index}`;
      state = applyAgentActivityEvent(
        state,
        envelope((sequence += 1), {
          type: 'tool-execution-start',
          toolCallId,
          name: 'code_execution',
          category: 'code-execution',
          summary: index === 0 ? 'Create Folder' : 'Listing files',
          input: {},
        }),
      );
      state = applyAgentActivityEvent(
        state,
        envelope((sequence += 1), {
          type: 'tool-execution-end',
          toolCallId,
          name: 'code_execution',
          output: succeeded ? { ok: true } : { error: 'Code execution is unavailable' },
          isError: !succeeded,
          elapsedMs: 12,
        }),
      );
    });
    // The loop ends normally regardless of what the tools did.
    return applyAgentActivityEvent(
      state,
      envelope((sequence += 1), { type: 'stop', reason: 'end-turn' }),
    );
  }

  it('does not call a run complete when every tool failed', () => {
    // The audit's case: Create Folder and Listing files both errored, then the
    // turn reported "Done / Agent activity completed" with no deliverable.
    expect(runWith([false, false]).status).toBe('failed');
  });

  it('reports a mixed run as partial rather than complete', () => {
    expect(runWith([true, false]).status).toBe('partial');
  });

  it('still reports a clean run as complete', () => {
    expect(runWith([true, true]).status).toBe('completed');
  });

  it('leaves a cancelled run cancelled even if some work succeeded', () => {
    let state = startAgentActivityLocally({
      sessionId: 'session-1',
      turnId: 'turn-1',
      summary: 'Starting the task',
      startedAtMs: 900,
    });
    state = applyAgentActivityEvent(state, envelope(1, { type: 'stop', reason: 'cancelled' }));
    expect(state.status).toBe('cancelled');
  });
});

describe('tool failure summaries', () => {
  it('replaces a raw exception with a generic summary but keeps the raw text on error', () => {
    let state = applyAgentActivityEvent(
      undefined,
      envelope(0, {
        type: 'tool-execution-start',
        toolCallId: 'call-1',
        name: 'search_docs',
        category: 'connector',
        summary: 'Using Docs connector',
        input: {},
      }),
    );
    state = applyAgentActivityEvent(
      state,
      envelope(1, {
        type: 'tool-execution-end',
        toolCallId: 'call-1',
        name: 'search_docs',
        output: "TypeError: Cannot read properties of undefined (reading 'access_token')",
        isError: true,
        elapsedMs: 10,
      }),
    );

    const entry = state.entries[0];
    expect(entry).toMatchObject({
      kind: 'tool',
      status: 'failed',
      summary: 'Search Docs failed',
      error: "TypeError: Cannot read properties of undefined (reading 'access_token')",
    });
    expect(isToolEntry(entry)).toBe(true);
    expect(JSON.stringify(isToolEntry(entry) ? entry.summary : undefined)).not.toContain(
      'access_token',
    );
  });
});

describe('unavailable tool notices', () => {
  it('identifies only a refused web search in saved activity', () => {
    expect(
      hasUnavailableWebSearch({
        entries: [{ kind: 'tool', category: 'web-search', unavailable: true }],
      }),
    ).toBe(true);
    expect(
      hasUnavailableWebSearch({
        entries: [{ kind: 'tool', category: 'web-search', status: 'failed' }],
      }),
    ).toBe(false);
    expect(hasUnavailableWebSearch({ entries: [null, { unavailable: true }] })).toBe(false);
  });
  function endWithError(output: string, webSearch = false) {
    let state = applyAgentActivityEvent(
      undefined,
      envelope(0, {
        type: 'tool-execution-start',
        toolCallId: 'call-unavailable',
        name: webSearch ? 'web_search' : 'execute_code',
        category: webSearch ? 'web-search' : 'code-execution',
        summary: webSearch ? 'Searching the web' : 'Running code',
        input: {},
      }),
    );
    state = applyAgentActivityEvent(
      state,
      envelope(1, {
        type: 'tool-execution-end',
        toolCallId: 'call-unavailable',
        name: webSearch ? 'web_search' : 'execute_code',
        output,
        isError: true,
        elapsedMs: 5,
      }),
    );
    const entry = state.entries.find(isToolEntry);
    if (!entry) throw new Error('no tool entry');
    return entry;
  }

  it('reads the cause the harness named back into the notice', () => {
    const entry = endWithError(
      'Code execution is unavailable for this request: no sandbox was available for this ' +
        'account right now. Do not call an execution tool again on this turn; answer without ' +
        'running code and tell the user why.',
    );
    expect(entry.unavailable).toBe(true);
    expect(entry.summary).toBe(
      'Code execution was not available: no sandbox was available for this account right now.',
    );
  });

  it('falls back to the generic notice when no cause is named', () => {
    const entry = endWithError('Code execution is unavailable for this request.');
    expect(entry.unavailable).toBe(true);
    expect(entry.summary).toContain('Code execution was not available for this request');
  });

  it('names the account setting when cloud code execution is turned off', () => {
    const entry = endWithError(
      'Cloud code execution is turned off for this account. Tell the user it is off.',
    );
    expect(entry.unavailable).toBe(true);
    expect(entry.summary).toBe(
      'Code execution was not available: it is turned off for this account.',
    );
  });

  it('names the tool that was not offered', () => {
    const entry = endWithError('Tool write_file is not available.');
    expect(entry.unavailable).toBe(true);
    expect(entry.summary).toBe('write_file was not available for this request.');
  });

  it('shows the exhausted search allowance instead of claiming a search ran', () => {
    const entry = endWithError(
      'Web search is unavailable on this account right now: it has used its 20 included searches in the last 30 days. No further searches will run.',
      true,
    );
    expect(entry).toMatchObject({
      status: 'failed',
      unavailable: true,
      summary: 'Web search unavailable: 20 included searches used in the last 30 days.',
    });
  });

  it('shows a search-credit refusal without claiming a search ran', () => {
    const entry = endWithError(
      'Web search is unavailable on this account right now: this search is charged and the account has no credits left for it. No further searches will run.',
      true,
    );
    expect(entry).toMatchObject({
      status: 'failed',
      unavailable: true,
      summary: 'Web search unavailable: no search credits remain on this account.',
    });
  });

  it('shows a declined optional search as not needed, never as a failed tool', () => {
    const entry = endWithError(
      'This request can be answered from the conversation. Write or render the requested output without web search. No web search was performed.',
      true,
    );
    expect(entry).toMatchObject({
      unavailable: true,
      summary: 'Web search was not needed for this request.',
    });
  });

  it('leaves a genuine tool failure styled as a failure', () => {
    const entry = endWithError('TypeError: x is not a function');
    expect(entry.unavailable).toBe(false);
  });

  it('returns promptly on a long run of spaces that used to backtrack', () => {
    const padding = ' '.repeat(UNAVAILABLE_PADDING_LENGTH);
    const started = Date.now();
    const unterminated = endWithError(`${UNAVAILABLE_PREFIX}:${padding}!`);
    const terminated = endWithError(`${UNAVAILABLE_PREFIX}:${padding}no sandbox was free.`);
    expect(Date.now() - started).toBeLessThan(UNAVAILABLE_BUDGET_MS);
    expect(unterminated.unavailable).toBe(false);
    expect(terminated.unavailable).toBe(true);
    expect(terminated.summary).toBe('Code execution was not available: no sandbox was free.');
  });
});

describe('canonical task endings in activity', () => {
  it.each([
    ['archived', 'completed'],
    ['ready_for_review', 'completed'],
    ['partial', 'partial'],
    ['timed_out', 'failed'],
    ['failed', 'failed'],
    ['cancelled', 'cancelled'],
  ] as const)('preserves %s as %s through a normal stop', (state, expected) => {
    let activity = applyAgentActivityEvent(
      undefined,
      envelope(0, { type: 'task-state-changed', taskId: 'task-1', state }),
    );
    expect(activity?.status).toBe(expected);
    activity = applyAgentActivityEvent(activity, envelope(1, { type: 'stop', reason: 'end-turn' }));
    expect(activity?.status).toBe(expected);
  });

  it.each(['error', 'cancelled'] as const)(
    'keeps an explicit %s stop authoritative after a completed state',
    (reason) => {
      let activity = applyAgentActivityEvent(
        undefined,
        envelope(0, { type: 'task-state-changed', taskId: 'task-1', state: 'ready_for_review' }),
      );
      activity = applyAgentActivityEvent(activity, envelope(1, { type: 'stop', reason }));
      expect(activity?.status).toBe(reason === 'error' ? 'failed' : 'cancelled');
    },
  );
});

it.each(['ready_for_review', 'archived'] as const)(
  'does not hide a genuine failed tool behind %s',
  (state) => {
    let activity = applyAgentActivityEvent(
      undefined,
      envelope(0, {
        type: 'tool-execution-start',
        toolCallId: 'failed-1',
        name: 'browser_fill_form',
        category: 'computer-use',
        summary: 'Fill email',
        input: null,
      }),
    );
    activity = applyAgentActivityEvent(
      activity,
      envelope(1, {
        type: 'tool-execution-end',
        toolCallId: 'failed-1',
        name: 'browser_fill_form',
        isError: true,
        output: 'The action was refused.',
      }),
    );
    activity = applyAgentActivityEvent(
      activity,
      envelope(2, { type: 'task-state-changed', taskId: 'task-1', state }),
    );
    expect(activity?.status).toBe('failed');
    activity = applyAgentActivityEvent(activity, envelope(3, { type: 'stop', reason: 'end-turn' }));
    expect(activity?.status).toBe('failed');
  },
);

it('does not turn a real failed tool into success during local settlement', () => {
  let activity = applyAgentActivityEvent(
    undefined,
    envelope(0, {
      type: 'tool-execution-start',
      toolCallId: 'failed-local',
      name: 'browser_fill_form',
      category: 'computer-use',
      summary: 'Fill field',
      input: null,
    }),
  );
  activity = applyAgentActivityEvent(
    activity,
    envelope(1, {
      type: 'tool-execution-end',
      toolCallId: 'failed-local',
      name: 'browser_fill_form',
      isError: true,
      output: 'The page refused the value.',
    }),
  );
  const settled = finishAgentActivityLocally(activity!, {
    status: 'completed',
    completedAtMs: 2000,
  });
  expect(settled.status).toBe('failed');
  expect(settled.stopReason).toBe('end-turn');
});

it('preserves an existing partial outcome and closes unfinished partial work without claiming step completion', () => {
  const pending = startAgentActivityLocally({
    sessionId: 'local-1',
    turnId: 'turn-1',
    summary: 'Working',
    startedAtMs: 1000,
  });
  const partial = finishAgentActivityLocally(pending, { status: 'partial', completedAtMs: 2000 });
  expect(partial.status).toBe('partial');
  expect(partial.stopReason).toBe('end-turn');
  expect(partial.entries[0]).toMatchObject({ kind: 'progress', status: 'cancelled' });
  expect(finishAgentActivityLocally(partial, { status: 'completed', completedAtMs: 3000 })).toBe(
    partial,
  );
});

describe('generation progress phases', () => {
  it('restarts the phase clock when the model moves from reasoning to writing', () => {
    const envelope = (sequence: number, emittedAtMs: number, event: Record<string, unknown>) =>
      ({
        schemaVersion: 1,
        sessionId: 's',
        turnId: 't',
        sequence,
        emittedAtMs,
        event,
      }) as never;
    let state = applyAgentActivityEvent(
      undefined,
      envelope(0, 1_000, { type: 'reasoning-delta', delta: 'a' }),
    );
    state = applyAgentActivityEvent(state, envelope(1, 11_000, { type: 'text-delta', delta: 'b' }));
    const generation = state.entries.filter(
      (entry) => entry.kind === 'progress' && entry.progressId === 'generation',
    );
    expect(generation).toHaveLength(1);
    expect(generation[0]).toMatchObject({ summary: 'Writing response', startedAtMs: 11_000 });
  });
});

describe('a web search step the turn budget refused', () => {
  const BUDGET_REFUSAL =
    'Search budget reached: this turn has already run its 8 allowed web searches. ' +
    'No further searches will run. Answer now using the results you already have, ' +
    'and say plainly which parts you could not confirm.';

  function searchStep(output: string) {
    let state = applyAgentActivityEvent(
      undefined,
      envelope(1, {
        type: 'tool-execution-start',
        toolCallId: 'search-9',
        name: 'web_search',
        category: 'web-search',
        summary: 'Searching the web',
        input: { query: 'ninth query' },
      }),
    );
    state = applyAgentActivityEvent(
      state,
      envelope(2, {
        type: 'tool-execution-end',
        toolCallId: 'search-9',
        name: 'web_search',
        output,
        isError: false,
      }),
    );
    return state.entries[0];
  }

  it('says it was skipped because of the search limit, on one line, instead of Searched the web', () => {
    const entry = searchStep(BUDGET_REFUSAL);

    expect(entry).toMatchObject({ kind: 'tool', status: 'completed' });
    expect(isToolEntry(entry) ? entry.summary : undefined).toBe('Skipped, search limit reached');
  });

  it('keeps the start summary for a search that ran', () => {
    const entry = searchStep('3 results');

    expect(isToolEntry(entry) ? entry.summary : undefined).toBe('Searching the web');
  });
});

describe('a turn read live and the same turn read back from storage', () => {
  // Stored turns keep agent events but not the text and reasoning deltas, so the outcome must not
  // depend on the writing marker those deltas create live.
  function turn(withDeltas: boolean) {
    const events: AgentEvent[] = [
      ...(withDeltas ? [{ type: 'reasoning-delta', delta: 'Planning' } as AgentEvent] : []),
      {
        type: 'progress-update',
        progressId: 'tool-draft:1',
        status: 'running',
        summary: 'Running code',
      },
      ...(withDeltas ? [{ type: 'text-delta', delta: 'Here is the table.' } as AgentEvent] : []),
      {
        type: 'tool-execution-start',
        toolCallId: 'call-1',
        name: 'execute_code',
        category: 'code-execution',
        summary: 'Running code',
        input: {},
      },
      {
        type: 'tool-execution-end',
        toolCallId: 'call-1',
        name: 'execute_code',
        output: 'Tool "execute_code" was not run because its arguments were rejected.',
        isError: true,
        elapsedMs: 5,
      },
      ...(withDeltas ? [{ type: 'text-delta', delta: ' Done.' } as AgentEvent] : []),
      { type: 'stop', reason: 'end-turn' },
    ];
    let state = startAgentActivityLocally({
      sessionId: 'session-1',
      turnId: 'turn-1',
      summary: 'Starting',
      startedAtMs: 900,
    });
    events.forEach((event, index) => {
      state = applyAgentActivityEvent(state, envelope(index + 1, event));
    });
    return state;
  }

  it('gets the same outcome with or without the writing deltas', () => {
    expect(turn(true).status).toBe(turn(false).status);
    expect(turn(false).status).toBe('failed');
  });

  it('names the tool in a failed step instead of a bare failure', () => {
    const step = turn(false).entries.find(isToolEntry);
    expect(step?.summary).toBe('Run code failed');
  });
});

describe('a tool the model drafted that never ran', () => {
  const draft: AgentEvent = {
    type: 'progress-update',
    progressId: 'tool-draft:1',
    status: 'running',
    summary: 'Running Save Memory',
  };

  function entriesAfter(...events: AgentEvent[]) {
    return [draft, ...events]
      .reduce<AgentActivityState | undefined>(
        (state, event, index) => applyAgentActivityEvent(state, envelope(index + 1, event)),
        undefined,
      )!
      .entries.map((entry) => entry.id);
  }

  it('leaves no running step behind when the person refuses it', () => {
    expect(
      entriesAfter(
        {
          type: 'approval-requested',
          approvalId: 'approval-1',
          toolCallId: 'call-1',
          name: 'save_memory',
          category: 'other',
          summary: 'Save a memory',
          input: {},
        },
        { type: 'approval-resolved', approvalId: 'approval-1', decision: 'denied' },
        {
          type: 'tool-execution-end',
          toolCallId: 'call-1',
          name: 'save_memory',
          output: 'The user denied permission to run this tool.',
          isError: false,
          elapsedMs: 1,
        },
      ),
    ).toEqual(['tool:call-1']);
  });

  it('leaves no running step behind when a rule refuses it before it starts', () => {
    expect(
      entriesAfter({
        type: 'tool-execution-end',
        toolCallId: 'call-1',
        name: 'save_memory',
        output: 'Tool "save_memory" is blocked.',
        isError: true,
        elapsedMs: 1,
      }),
    ).toEqual(['tool:call-1']);
  });

  it('gives way to the step waiting on another device', () => {
    expect(
      entriesAfter({
        type: 'device-step-requested',
        toolCallId: 'call-1',
        toolName: 'write_file',
        deviceId: 'device-1',
        deviceName: 'Studio',
        summary: 'Write a file',
        input: {},
        expiresAtMs: 10_000,
      } as AgentEvent),
    ).toEqual(['tool:call-1']);
  });
});
