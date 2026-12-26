import { describe, expect, it } from 'vitest';

import {
  modelForAddedAgent,
  replacementAdjudicator,
  resolveCouncilSeats,
  tierFor,
  type CouncilLineupInput,
  type CouncilModel,
} from '../lineup';
import type { CouncilTier } from '../roles';
import { testConfig } from './council-world';

function model(maker: string, tier: CouncilTier, over: Partial<CouncilModel> = {}): CouncilModel {
  const id = `${maker}-${tier}`;
  return {
    id,
    name: id,
    maker,
    makerName: maker.toUpperCase(),
    tier,
    contextTokens: 200_000,
    tools: true,
    proprietary: false,
    typicalMicrousd: { fast: 1_000, balanced: 10_000, frontier: 50_000 }[tier],
    ...over,
  };
}

const CATALOG = ['north', 'south', 'east', 'west'].flatMap((maker) => [
  model(maker, 'fast'),
  model(maker, 'balanced'),
  model(maker, 'frontier'),
]);

function lineUp(over: Partial<CouncilLineupInput> = {}) {
  const seats = resolveCouncilSeats({
    config: testConfig(undefined, 'research'),
    models: CATALOG,
    preferred: {},
    refusal: () => ({ code: 'model_unavailable', message: 'Not available.' }),
    contextTokens: 5_000,
    ...over,
  });
  const by = (fn: string) => seats.filter((seat) => seat.function === fn);
  return { seats, by };
}

describe('who sits where', () => {
  it('gives the answers to different makers and the decision to a strong model', () => {
    const { seats, by } = lineUp();
    const makers = by('responder').map((seat) => seat.maker);
    expect(new Set(makers).size).toBe(makers.length);
    expect(by('adjudicator')[0]?.model).toMatch(/-frontier$/u);
    expect(seats.every((seat) => seat.issue === null && seat.chosenByCouncil)).toBe(true);
  });

  it('has the answers judged by a maker that did not write them, when there is one', () => {
    const { by } = lineUp({
      config: testConfig((config) => {
        config.seats = config.seats.filter(
          (seat) => seat.function !== 'responder' || seat.id.endsWith('1') || seat.id.endsWith('2'),
        );
      }, 'research'),
    });
    const answered = new Set(by('responder').map((seat) => seat.maker));
    for (const seat of [...by('reviewer').slice(0, 1), ...by('adjudicator')]) {
      expect(answered.has(seat.maker)).toBe(false);
    }
  });

  it('has a plan examined by a model that did not write it, and answers too', () => {
    // Two models of one maker and one of another: enough to keep a judge apart from the judged.
    const few = [
      model('north', 'frontier'),
      model('north', 'balanced'),
      model('south', 'balanced'),
    ];
    const { by } = lineUp({ config: testConfig(undefined, 'deep-reasoning'), models: few });
    expect(by('challenger')[0]?.model).not.toBe(by('architect')[0]?.model);
    const one = lineUp({
      models: few,
      config: testConfig((config) => {
        const count = { responder: 0, reviewer: 0 };
        config.seats = config.seats.filter((seat) => {
          if (seat.function === 'responder') return (count.responder += 1) <= 2;
          return seat.function !== 'reviewer' || (count.reviewer += 1) <= 1;
        });
      }),
    });
    const answered = new Set(one.by('responder').map((seat) => seat.model));
    expect(answered.has(one.by('reviewer')[0]!.model)).toBe(false);
  });

  it('chooses only among the models it may choose, and keeps one the person named', () => {
    const open = CATALOG.filter((entry) => entry.maker === 'east');
    const { by } = lineUp({
      config: testConfig((config) => {
        config.seats.find((seat) => seat.function === 'adjudicator')!.model = 'south-frontier';
      }),
      choices: open,
    });
    expect(by('responder').every((seat) => seat.maker === 'east')).toBe(true);
    expect(by('adjudicator')[0]?.model).toBe('south-frontier');
  });

  it('keeps going with one maker rather than leaving a seat empty', () => {
    const { seats } = lineUp({ models: CATALOG.filter((entry) => entry.maker === 'north') });
    expect(seats.every((seat) => seat.model !== null && seat.issue === null)).toBe(true);
  });

  it('uses what staff prefer while it can be used, and another model when it cannot', () => {
    expect(
      lineUp({ preferred: { adjudicator: ['west-balanced'] } }).by('adjudicator')[0]?.model,
    ).toBe('west-balanced');
    expect(
      lineUp({ preferred: { adjudicator: ['gone', 'east-frontier'] } }).by('adjudicator')[0]?.model,
    ).toBe('east-frontier');
  });

  it('gives the same line-up for the same catalog, in whatever order it arrives', () => {
    const models = (list: CouncilModel[]) =>
      lineUp({ models: list }).seats.map((seat) => seat.model);
    expect(models([...CATALOG].reverse())).toEqual(models(CATALOG));
  });
});

describe('a model the person named', () => {
  const named = (id: string) =>
    testConfig((config) => {
      const seat = config.seats.find((entry) => entry.function === 'adjudicator');
      if (seat) seat.model = id;
    }, 'research');

  it('is used as it is', () => {
    const [seat] = lineUp({ config: named('south-fast') }).by('adjudicator');
    expect(seat).toMatchObject({ model: 'south-fast', chosenByCouncil: false, issue: null });
  });

  it('is never swapped in silence: the seat says why and what could take its place', () => {
    const [seat] = lineUp({
      config: named('retired-model'),
      refusal: () => ({
        code: 'model_retired',
        message: 'No longer offered.',
        successor: 'south-balanced',
      }),
    }).by('adjudicator');
    expect(seat).toMatchObject({
      model: 'retired-model',
      issue: {
        code: 'model_retired',
        message: 'No longer offered.',
        suggestedModel: 'south-balanced',
      },
    });
  });

  it('is refused when it cannot hold the chat, or lacks the tools its role needs', () => {
    const small = model('tiny', 'fast', { contextTokens: 6_000 });
    const plain = model('plain', 'frontier', { tools: false });
    const models = [...CATALOG, small, plain];
    expect(lineUp({ config: named(small.id), models }).by('adjudicator')[0]?.issue?.code).toBe(
      'context_too_small',
    );
    const config = testConfig((change) => {
      change.webResearch = true;
      change.seats.push({
        id: 'finder',
        function: 'specialist',
        role: 'researcher',
        model: plain.id,
      });
    }, 'research');
    const finder = lineUp({ config, models }).seats.find((seat) => seat.seatId === 'finder');
    expect(finder?.issue).toMatchObject({ code: 'tools_unsupported' });
    expect(models.find((entry) => entry.id === finder?.issue?.suggestedModel)?.tools).toBe(true);
  });
});

it('says so when no model can take a seat', () => {
  const { seats } = lineUp({ models: [] });
  expect(new Set(seats.map((seat) => seat.issue?.code))).toEqual(new Set(['no_model_available']));
});

it('moves the strength of a seat with what the person values', () => {
  expect(tierFor('responder', 'balanced', 'quality')).toBe('frontier');
  expect(tierFor('responder', 'balanced', 'economy')).toBe('fast');
  expect(tierFor('adjudicator', 'frontier', 'economy')).toBe('balanced');
  expect(tierFor('reviewer', 'balanced', 'balanced')).toBe('balanced');
});

it('adds an agent on a model nobody else in the council uses', () => {
  const inUse = ['north-balanced', 'south-balanced'];
  const added = modelForAddedAgent({
    config: testConfig(undefined, 'research'),
    role: 'domain-expert',
    models: CATALOG,
    inUse,
    contextTokens: 1_000,
  });
  expect(added).not.toBeNull();
  expect(inUse).not.toContain(added);
});

it('replaces an adjudicator that failed with one from another maker', () => {
  const input = {
    config: testConfig(undefined, 'research'),
    failed: 'north-frontier',
    contextTokens: 1_000,
  };
  expect(replacementAdjudicator({ ...input, models: CATALOG })).toMatch(/^(?!north).*-frontier$/u);
  expect(replacementAdjudicator({ ...input, models: [model('north', 'frontier')] })).toBeNull();
});
