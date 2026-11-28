import { describe, expect, it } from 'vitest';
import { CLOUD_CODE_AGENT_TURN_REQUEST_LIMIT_MS } from '@agiworkforce/types';
import { CloudCodeSessionDetailSchema, CloudCodeSharedSessionSchema } from '../cloud-code-sessions';
import { isCloudCodeTurnLive } from '../cloud-code-transcript';

const SESSION = {
  id: '11111111-1111-4111-8111-111111111111',
  title: 'Workspace',
  repositoryUrl: null,
  networkAccess: 'none',
  state: 'ready',
  workspacePath: '/home/user',
  lastError: null,
  createdAt: '2026-09-07T12:00:00.000Z',
  updatedAt: '2026-09-07T12:00:00.000Z',
  closedAt: null,
};

describe('CloudCodeSessionDetailSchema', () => {
  it('reads a detail from a server that predates the truncation flag as complete', () => {
    const detail = CloudCodeSessionDetailSchema.parse({ session: SESSION, terminalEntries: [] });

    expect(detail.turnsTruncated).toBe(false);
  });

  it('carries the flag that says older turns were left out of the window', () => {
    const detail = CloudCodeSessionDetailSchema.parse({
      session: SESSION,
      terminalEntries: [],
      turns: [],
      turnsTruncated: true,
    });

    expect(detail.turnsTruncated).toBe(true);
  });
});

describe('a session read dates its unfinished turns', () => {
  const now = Date.parse('2026-11-26T10:00:00.000Z');

  function unfinishedTurn(updatedAt: string) {
    return {
      turnId: '22222222-2222-4222-8222-222222222222',
      goal: 'run the tests',
      mode: 'agent',
      stopReason: null,
      stepsUsed: 2,
      cancelRequestedAt: null,
      finalMessage: '',
      errorMessage: null,
      createdAt: '2026-11-26T09:00:00.000Z',
      updatedAt,
      steps: [],
    };
  }

  function readTurn(updatedAt: string) {
    const detail = CloudCodeSessionDetailSchema.parse({
      session: SESSION,
      terminalEntries: [],
      turns: [unfinishedTurn(updatedAt)],
    });
    return detail.turns[0]!;
  }

  it('keeps when each turn last changed', () => {
    expect(readTurn('2026-11-26T09:59:50.000Z').updatedAt).toBe('2026-11-26T09:59:50.000Z');
  });

  it('stops showing a stranded turn as working once it is older than the cap', () => {
    const fresh = readTurn(new Date(now - 10_000).toISOString());
    const stranded = readTurn(new Date(now - CLOUD_CODE_AGENT_TURN_REQUEST_LIMIT_MS).toISOString());

    expect(isCloudCodeTurnLive(fresh, now)).toBe(true);
    expect(isCloudCodeTurnLive(stranded, now)).toBe(false);
  });

  it('keeps the update time on a shared session read too', () => {
    const shared = CloudCodeSharedSessionSchema.parse({
      visibility: 'public',
      ownerName: null,
      title: 'Workspace',
      repositoryUrl: null,
      workingBranch: null,
      baseBranch: null,
      pullRequestUrl: null,
      pullRequestNumber: null,
      createdAt: '2026-11-26T09:00:00.000Z',
      updatedAt: '2026-11-26T09:00:00.000Z',
      terminalEntries: [],
      turns: [unfinishedTurn('2026-11-26T09:59:50.000Z')],
    });

    expect(shared.turns[0]?.updatedAt).toBe('2026-11-26T09:59:50.000Z');
  });
});

describe('CloudCodeSharedSessionSchema', () => {
  const SHARED = {
    visibility: 'public',
    ownerName: null,
    title: 'Workspace',
    repositoryUrl: null,
    workingBranch: null,
    baseBranch: null,
    pullRequestUrl: null,
    pullRequestNumber: null,
    createdAt: '2026-09-07T12:00:00.000Z',
    updatedAt: '2026-09-07T12:00:00.000Z',
    terminalEntries: [],
    turns: [],
  };

  it('reads a share from a server that predates the truncation flag as complete', () => {
    expect(CloudCodeSharedSessionSchema.parse(SHARED).turnsTruncated).toBe(false);
  });

  it('carries the flag that says older turns were left out of the window', () => {
    expect(
      CloudCodeSharedSessionSchema.parse({ ...SHARED, turnsTruncated: true }).turnsTruncated,
    ).toBe(true);
  });
});
