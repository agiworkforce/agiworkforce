import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import {
  COUNCIL_LIMITS,
  COUNCIL_MESSAGE_METADATA_KEY,
  COUNCIL_STARTERS,
  CouncilActionSchema,
  CouncilConfigSchema,
  CouncilEstimateReplySchema,
  CouncilOverviewReplySchema,
  CouncilRunReplySchema,
  keepsEarlierAnswer,
  readCouncilMessageReference,
  type CouncilConfig,
  type CouncilSeat,
} from '../council';

const base = (): CouncilConfig => structuredClone(COUNCIL_STARTERS[0]!.config);

function problems(change: (config: CouncilConfig) => void): string[] {
  const config = base();
  change(config);
  const parsed = CouncilConfigSchema.safeParse(config);
  return parsed.success ? [] : parsed.error.issues.map((issue) => issue.message);
}

const seat = (over: Partial<CouncilSeat>): CouncilSeat => ({
  id: 'extra',
  function: 'responder',
  role: 'responder',
  model: null,
  ...over,
});

describe('a council configuration', () => {
  it('accepts every ready-made council, and names no model in any of them', () => {
    for (const starter of COUNCIL_STARTERS) {
      expect(CouncilConfigSchema.safeParse(starter.config).success).toBe(true);
      expect(starter.config.seats.every((entry) => entry.model === null)).toBe(true);
    }
  });

  it.each<[string, (config: CouncilConfig) => void, RegExp]>([
    [
      'two leads',
      (config) => config.seats.push(seat({ function: 'architect', role: 'architect' })),
      /one lead/u,
    ],
    [
      'nobody to decide',
      (config) => {
        config.seats = config.seats.filter((entry) => entry.function !== 'adjudicator');
      },
      /one final decision maker/u,
    ],
    [
      'one answer, which nothing could disagree with',
      (config) => {
        let kept = 0;
        config.seats = config.seats.filter(
          (entry) => entry.function !== 'responder' || (kept += 1) === 1,
        );
      },
      /at least 2 independent responders/u,
    ],
    [
      'more answers than allowed',
      (config) => {
        for (let index = 0; index < COUNCIL_LIMITS.maxResponders; index += 1) {
          config.seats.push(seat({ id: `extra-${index}` }));
        }
        config.limits.maxAgents = COUNCIL_LIMITS.maxAgents;
      },
      /at most 8 independent responders/u,
    ],
    [
      'nobody to criticize',
      (config) => {
        config.seats = config.seats.filter((entry) => entry.function !== 'reviewer');
      },
      /at least one reviewer/u,
    ],
    [
      'two seats with one id',
      (config) => config.seats.push({ ...config.seats[1]! }),
      /its own id/u,
    ],
    [
      'a custom role without a name',
      (config) => config.seats.push(seat({ function: 'specialist', role: 'custom' })),
      /Name this role/u,
    ],
    [
      'fewer agents allowed than seats',
      (config) => (config.limits.maxAgents = 4),
      /agent limit is lower/u,
    ],
  ])('refuses %s', (_name, change, reason) => {
    expect(problems(change).join(' ')).toMatch(reason);
  });

  it('refuses fields it does not know, so nothing is taken from a request in silence', () => {
    expect(CouncilConfigSchema.safeParse({ ...base(), spendMicrousd: 1 }).success).toBe(false);
    const config = base() as unknown as { seats: Array<Record<string, unknown>> };
    config.seats[0]!['permissions'] = ['everything'];
    expect(CouncilConfigSchema.safeParse(config).success).toBe(false);
  });

  it('holds every bound on time, rounds, agents and money', () => {
    for (const change of [
      (config: CouncilConfig) => (config.limits.reviewRounds = COUNCIL_LIMITS.maxReviewRounds + 1),
      (config: CouncilConfig) => (config.limits.maxMinutes = COUNCIL_LIMITS.maxMinutes + 1),
      (config: CouncilConfig) => (config.limits.maxParallel = 0),
      (config: CouncilConfig) => (config.limits.maxAgents = COUNCIL_LIMITS.maxAgents + 1),
      (config: CouncilConfig) => (config.limits.spend = { unit: 'credits', value: 0 }),
      (config: CouncilConfig) => (config.limits.spend = { unit: 'plan_percent', value: 101 }),
    ]) {
      expect(problems(change).length).toBeGreaterThan(0);
    }
  });
});

it('accepts only actions a person can take, with exactly what each needs', () => {
  const valid = (value: unknown) => CouncilActionSchema.safeParse(value).success;
  expect(valid({ action: 'pause' })).toBe(true);
  expect(valid({ action: 'pause', agentId: 'x' })).toBe(false);
  expect(valid({ action: 'cancel_agent' })).toBe(false);
  expect(valid({ action: 'message', agentId: null, body: '   ' })).toBe(false);
  expect(valid({ action: 'approve_tool' })).toBe(false);
});

it('reads a council on a message only when it is whole', () => {
  const reference = {
    runId: '3f0c7b0e-6a55-4d0c-9a0e-2f4a8f1f0a01',
    status: 'running',
    agents: 7,
    startedAt: '2026-12-26T00:00:00.000Z',
  };
  expect(readCouncilMessageReference({ [COUNCIL_MESSAGE_METADATA_KEY]: reference })).toEqual(
    reference,
  );
  expect(
    readCouncilMessageReference({
      [COUNCIL_MESSAGE_METADATA_KEY]: { ...reference, runId: '../x' },
    }),
  ).toBeNull();
  expect(readCouncilMessageReference(null)).toBeNull();
});

it('still describes the replies the Rust client is tested with', () => {
  const fixtures = JSON.parse(
    readFileSync(
      new URL('../../../../../apps/cli/src/cloud/council/fixtures.json', import.meta.url),
      'utf8',
    ),
  ) as Record<'overview' | 'estimate' | 'run', unknown>;
  expect(CouncilOverviewReplySchema.safeParse(fixtures.overview).error).toBeUndefined();
  expect(CouncilEstimateReplySchema.safeParse(fixtures.estimate).error).toBeUndefined();
  expect(CouncilRunReplySchema.safeParse({ run: fixtures.run }).error).toBeUndefined();
});

describe('the answer a message has while a council goes on from another one', () => {
  const council = {
    continuedFromRunId: 'earlier',
    answer: 'It costs 5.' as string | null,
    outcome: null as Parameters<typeof keepsEarlierAnswer>[0]['outcome'],
    tasks: [{ kind: 'decide', status: 'completed', reused: false }] as Parameters<
      typeof keepsEarlierAnswer
    >[0]['tasks'],
  };
  const reused = [{ ...council.tasks[0]!, reused: true }];

  it.each([
    ['one of its own, once it has decided', council, false],
    ['one it only took over', { ...council, tasks: reused }, true],
    [
      'one it only took over, then stopped',
      { ...council, tasks: reused, outcome: 'cancelled' },
      true,
    ],
    [
      'one it took over and checked to the end',
      { ...council, tasks: reused, outcome: 'completed' },
      false,
    ],
    [
      'the best single answer, when nobody could decide',
      {
        ...council,
        tasks: [{ kind: 'decide', status: 'failed', reused: false }],
        outcome: 'partial',
      },
      true,
    ],
    ['none yet', { ...council, answer: null, tasks: [] }, true],
    ['the first council’s', { ...council, continuedFromRunId: null, answer: null }, false],
  ] as const)('stays or goes for %s', (_name, now, stays) => {
    expect(keepsEarlierAnswer(now)).toBe(stays);
  });
});
