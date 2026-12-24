import { describe, expect, it } from 'vitest';
import {
  CLOUD_CODE_AGENT_TURN_REQUEST_LIMIT_MS,
  type CloudCodeAgentStep,
  type CloudCodeAgentTurnRecord,
  type CloudCodeTerminalEntry,
} from '@agiworkforce/types';
import {
  buildCodeTranscript,
  isCloudCodeTurnLive,
  toCodeTurnRecord,
  type CodeTurnRecord,
} from '../cloud-code-transcript';

function entry(id: string, command: string, startedAt: string): CloudCodeTerminalEntry {
  return {
    id,
    sessionId: 'session-1',
    command,
    stdout: '',
    stderr: '',
    exitCode: 0,
    startedAt,
    completedAt: startedAt,
  };
}

function turn(id: string, at: string, overrides: Partial<CodeTurnRecord> = {}): CodeTurnRecord {
  return {
    id,
    turnId: id,
    at,
    goal: 'run the tests',
    mode: 'agent',
    stopReason: 'done',
    finalMessage: 'Done.',
    errorMessage: null,
    steps: [],
    retryable: false,
    ...overrides,
  };
}

function step(index: number, command: string, output: string): CloudCodeAgentStep {
  return { index, toolName: 'run_command', label: command, output, isError: false };
}

describe('buildCodeTranscript', () => {
  it('collapses consecutive commands into one group', () => {
    const items = buildCodeTranscript(
      [
        entry('a', 'pnpm install', '2026-09-05T10:00:00.000Z'),
        entry('b', 'pnpm test', '2026-09-05T10:00:01.000Z'),
        entry('c', 'pnpm lint', '2026-09-05T10:00:02.000Z'),
      ],
      [],
    );

    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ kind: 'commands' });
    expect(items[0]!.kind === 'commands' && items[0]!.entries.map((e) => e.command)).toEqual([
      'pnpm install',
      'pnpm test',
      'pnpm lint',
    ]);
  });

  it('keeps a turn between the commands that surround it in time', () => {
    const items = buildCodeTranscript(
      [
        entry('a', 'pnpm install', '2026-09-05T10:00:00.000Z'),
        entry('b', 'pnpm test', '2026-09-05T10:00:20.000Z'),
      ],
      [turn('t1', '2026-09-05T10:00:10.000Z')],
    );

    expect(items.map((item) => item.kind)).toEqual(['commands', 'task', 'reply', 'commands']);
  });

  it('shows a running turn as a task with no reply yet', () => {
    const items = buildCodeTranscript(
      [],
      [turn('t1', '2026-09-05T10:00:00.000Z', { stopReason: null, finalMessage: '' })],
    );

    expect(items.map((item) => item.kind)).toEqual(['task']);
  });

  it('appends the error message to the reply body', () => {
    const items = buildCodeTranscript(
      [],
      [
        turn('t1', '2026-09-05T10:00:00.000Z', {
          stopReason: 'error',
          finalMessage: 'Partial work.',
          errorMessage: 'The sandbox went away.',
        }),
      ],
    );

    const reply = items.find((item) => item.kind === 'reply');
    expect(reply?.kind === 'reply' && reply.text).toBe('Partial work.\n\nThe sandbox went away.');
    expect(reply?.kind === 'reply' && reply.stopReason).toBe('error');
  });

  it('places the steps a turn ran between its task and its reply', () => {
    const items = buildCodeTranscript(
      [],
      [
        turn('t1', '2026-09-05T10:00:00.000Z', {
          steps: [step(1, 'node -v', 'v22.11.0'), step(2, 'ls -a', 'README.md')],
        }),
      ],
    );

    expect(items.map((item) => item.kind)).toEqual(['task', 'steps', 'reply']);
    expect(items.find((item) => item.kind === 'steps')).toMatchObject({ turnId: 't1' });
    const steps = items.find((item) => item.kind === 'steps');
    expect(steps?.kind === 'steps' && steps.steps.map((entry) => entry.label)).toEqual([
      'node -v',
      'ls -a',
    ]);
  });

  it('offers a retry only on a turn marked retryable', () => {
    const items = buildCodeTranscript(
      [],
      [
        turn('t1', '2026-09-05T10:00:00.000Z', {
          stopReason: 'error',
          errorMessage: 'The sandbox went away.',
          retryable: true,
        }),
      ],
    );

    const reply = items.find((item) => item.kind === 'reply');
    expect(reply?.kind === 'reply' && reply.retryGoal).toBe('run the tests');
  });

  it('does not mutate the entry arrays it was handed', () => {
    const first = [entry('a', 'ls', '2026-09-05T10:00:00.000Z')];
    const items = buildCodeTranscript(
      [...first, entry('b', 'pwd', '2026-09-05T10:00:01.000Z')],
      [],
    );

    expect(items[0]!.kind === 'commands' && items[0]!.entries).toHaveLength(2);
    expect(first).toHaveLength(1);
  });
});

describe('isCloudCodeTurnLive', () => {
  const now = Date.parse('2026-11-26T10:00:00.000Z');
  const ago = (ms: number) => new Date(now - ms).toISOString();

  it('follows an unfinished turn that changed moments ago', () => {
    expect(isCloudCodeTurnLive({ stopReason: null, updatedAt: ago(5_000) }, now)).toBe(true);
  });

  it('stops following an unfinished turn past the route ceiling, which no run outlives', () => {
    expect(
      isCloudCodeTurnLive(
        { stopReason: null, updatedAt: ago(CLOUD_CODE_AGENT_TURN_REQUEST_LIMIT_MS) },
        now,
      ),
    ).toBe(false);
  });

  it('never follows a turn that has a stop reason', () => {
    for (const stopReason of ['done', 'cancelled', 'error', 'awaiting_approval'] as const) {
      expect(isCloudCodeTurnLive({ stopReason, updatedAt: ago(1_000) }, now)).toBe(false);
    }
  });

  it('follows a turn an approval resumed long after it was created', () => {
    const resumed = { stopReason: null, createdAt: ago(15 * 60_000), updatedAt: ago(10_000) };
    expect(isCloudCodeTurnLive(resumed, now)).toBe(true);
  });

  it('takes a record without an update time at its word', () => {
    expect(isCloudCodeTurnLive({ stopReason: null }, now)).toBe(true);
  });
});

describe('how long a stored turn took', () => {
  const stored: CloudCodeAgentTurnRecord = {
    turnId: 'turn-1',
    goal: 'run the tests',
    mode: 'agent',
    stopReason: 'done',
    stepsUsed: 1,
    inputTokens: 0,
    outputTokens: 0,
    cancelRequestedAt: null,
    finalMessage: 'Done.',
    errorMessage: null,
    createdAt: '2026-12-24T10:00:00.000Z',
    updatedAt: '2026-12-24T10:02:14.000Z',
    steps: [step(0, 'pnpm test', 'ok')],
  };
  const stepsOf = (record: CloudCodeAgentTurnRecord) =>
    buildCodeTranscript([], [toCodeTurnRecord(record)]).find((item) => item.kind === 'steps');

  it('carries the start and the end the server recorded', () => {
    expect(stepsOf(stored)).toMatchObject({
      startedAt: stored.createdAt,
      endedAt: stored.updatedAt,
    });
  });

  it('ends a stopped turn when the reader stopped it', () => {
    const stopped = { ...stored, stopReason: 'cancelled' as const };
    expect(stepsOf({ ...stopped, cancelRequestedAt: '2026-12-24T10:01:00.000Z' })).toMatchObject({
      endedAt: '2026-12-24T10:01:00.000Z',
    });
  });

  it.each([
    ['is still running', { stopReason: null }],
    ['was closed by a later sweep', { stopReason: 'timeout' as const }],
    ['came from a server that sends no update time', { updatedAt: undefined }],
  ])('gives no end for a turn that %s', (_name, change) => {
    const { updatedAt, ...rest } = { ...stored, ...change };
    const item = stepsOf(updatedAt === undefined ? rest : { ...rest, updatedAt });
    expect(item).toBeDefined();
    expect(item).not.toHaveProperty('endedAt');
  });
});
