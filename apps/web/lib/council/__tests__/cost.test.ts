import type { CouncilResolvedSeat } from '@agiworkforce/cloud-contracts';
import { describe, expect, it } from 'vitest';

import { MICROUSD_PER_CREDIT } from '@agiworkforce/types';

import {
  amountOf,
  councilEstimate,
  defaultLimitMicrousd,
  limitToMicrousd,
  priceCouncil,
  type CouncilPayer,
} from '../estimate';
import type { CouncilModel } from '../lineup';
import {
  COUNCIL_TOOL_STEPS,
  listCostMicrousd,
  promptTokens,
  roomWithin,
  shapeOf,
  stepCeilingMicrousd,
  toolWorkMicrousd,
} from '../pricing';
import { buildCouncilPrompt } from '../prompts';
import { newCouncil, play, quietScript, testConfig, testModel } from './council-world';

const PLAN: CouncilPayer = { funding: 'plan', weeklyBudgetMicrousd: 10_000_000 };
const CREDITS: CouncilPayer = { funding: 'credits', weeklyBudgetMicrousd: null };

function seatsOf(config: ReturnType<typeof testConfig>): CouncilResolvedSeat[] {
  return config.seats.map((seat, index) => ({
    seatId: seat.id,
    function: seat.function,
    role: seat.role,
    roleLabel: seat.role,
    name: seat.role,
    model: testModel(index),
    modelName: 'Model',
    maker: `maker-${index}`,
    makerName: `Maker ${index}`,
    chosenByCouncil: true,
    issue: null,
  }));
}

function costOf(config: ReturnType<typeof testConfig>, sharedTokens = 3_000) {
  return priceCouncil({
    config,
    seats: seatsOf(config),
    sharedTokens,
    planTier: 'max',
    maxEffort: null,
    added: null,
  });
}

describe('what a council is expected to use', () => {
  it('grows with the people in it, the rounds and the length of the chat', () => {
    const small = testConfig(undefined, 'low-cost');
    const large = testConfig(undefined, 'deep-reasoning');
    expect(costOf(large).typicalMicrousd).toBeGreaterThan(costOf(small).typicalMicrousd);
    expect(costOf(small, 60_000).typicalMicrousd).toBeGreaterThan(costOf(small).typicalMicrousd);
  });

  it('keeps what must happen below what usually does, and that below the most', () => {
    for (const starter of ['low-cost', 'research', 'deep-reasoning', 'software-engineering']) {
      const cost = costOf(testConfig(undefined, starter));
      expect(cost.necessaryMicrousd).toBeGreaterThan(0);
      expect(cost.necessaryMicrousd).toBeLessThanOrEqual(cost.typicalMicrousd);
      expect(cost.typicalMicrousd).toBeLessThanOrEqual(cost.mostMicrousd);
      const limit = defaultLimitMicrousd(cost, 1_000_000_000, PLAN);
      expect(limit).toBeGreaterThanOrEqual(cost.typicalMicrousd);
      expect(limit).toBeLessThanOrEqual(cost.mostMicrousd);
      expect(defaultLimitMicrousd(cost, 5_000, PLAN)).toBe(5_000);
    }
  });

  it('leaves room for the searches it plans, also where the words cost almost nothing', () => {
    const config = { ...testConfig(undefined, 'low-cost'), webResearch: true, delegation: true };
    const model = testModel(0);
    const price = (webResearch: boolean) =>
      priceCouncil({
        config: { ...config, webResearch },
        seats: seatsOf(config),
        sharedTokens: 300,
        planTier: 'max',
        maxEffort: null,
        added: { id: model } as CouncilModel,
      });
    const search = toolWorkMicrousd(model, 1_500, false, COUNCIL_TOOL_STEPS.least);
    const limit = (webResearch: boolean) =>
      defaultLimitMicrousd(price(webResearch), 1_000_000_000, PLAN);
    expect(limit(true) - limit(false)).toBeGreaterThanOrEqual(search);
    expect(price(true).toolRoomMicrousd).toBeGreaterThanOrEqual(search);
    expect(price(false).toolRoomMicrousd).toBe(0);
  });

  it('makes that room for every agent it may still add, not for the first one only', () => {
    const config = { ...testConfig(undefined, 'low-cost'), webResearch: true, delegation: true };
    const seats = seatsOf(config);
    const model = testModel(0);
    const room = (addable: number) =>
      priceCouncil({
        config: { ...config, limits: { ...config.limits, maxAgents: seats.length + addable } },
        seats,
        sharedTokens: 300,
        planTier: 'max',
        maxEffort: null,
        added: { id: model } as CouncilModel,
      });
    const one = room(1).toolRoomMicrousd - room(0).toolRoomMicrousd;
    expect(one).toBeGreaterThan(0);
    expect(room(2).toolRoomMicrousd - room(0).toolRoomMicrousd).toBe(2 * one);
    expect(room(2).mostMicrousd).toBeGreaterThan(room(1).mostMicrousd + one);
  });

  it('gives shares that add up, by agent and by model', () => {
    const config = testConfig(undefined, 'research');
    const cost = costOf(config);
    const estimate = councilEstimate({
      config,
      seats: seatsOf(config),
      cost,
      limitMicrousd: 1_000_000,
      payer: PLAN,
      shortfall: null,
    });
    const sum = (rows: ReadonlyArray<{ sharePercent: number }>) =>
      rows.reduce((total, row) => total + row.sharePercent, 0);
    expect(sum(estimate.seats)).toBeCloseTo(100, 0);
    expect(sum(estimate.models)).toBeCloseTo(100, 0);
    expect(estimate.priced).toBe(true);
  });

  it('states one limit, never below where the council stops', () => {
    const config = testConfig(undefined, 'low-cost');
    const estimate = (limitMicrousd: number) =>
      councilEstimate({
        config,
        seats: seatsOf(config),
        cost: costOf(config),
        limitMicrousd,
        payer: PLAN,
        shortfall: null,
      });
    const week = PLAN.weeklyBudgetMicrousd!;
    const odd = estimate(Math.round(week * 0.046));
    expect(odd.ceiling).toEqual({ planPercent: 5, credits: null });
    expect(odd.suggestedLimit).toEqual({ unit: 'plan_percent', value: 5 });
    // A limit the person chose reads back as they chose it.
    for (const value of [3, 7, 29, 57]) {
      const chosen = limitToMicrousd({ unit: 'plan_percent', value }, PLAN)!;
      expect(estimate(chosen).ceiling.planPercent).toBe(value);
    }
  });

  it('gives no amount at all when a model has no price, rather than a low one', () => {
    const config = testConfig(undefined, 'low-cost');
    const seats = seatsOf(config);
    seats[0] = { ...seats[0]!, model: 'no-such-model' };
    const cost = priceCouncil({
      config,
      seats,
      sharedTokens: 0,
      planTier: 'max',
      maxEffort: null,
      added: null,
    });
    expect(cost.unpriced).toEqual(['no-such-model']);
    const estimate = councilEstimate({
      config,
      seats,
      cost,
      limitMicrousd: 1_000_000,
      payer: PLAN,
      shortfall: null,
    });
    expect(estimate.priced).toBe(false);
    expect(estimate.typical).toEqual({ planPercent: null, credits: null });
    expect(estimate.ceiling).toEqual({ planPercent: null, credits: null });
  });
});

describe('the unit a person sees', () => {
  it('is a share of the week on a plan and credits when credits pay, never both', () => {
    expect(amountOf(1_000_000, PLAN)).toEqual({ planPercent: 10, credits: null });
    const paid = amountOf(25 * MICROUSD_PER_CREDIT, CREDITS);
    expect(paid.planPercent).toBeNull();
    expect(paid.credits).toBe(25);
  });

  it('turns a limit into the ledger’s unit, or says that it cannot', () => {
    expect(limitToMicrousd({ unit: 'plan_percent', value: 5 }, PLAN)).toBe(500_000);
    expect(limitToMicrousd({ unit: 'credits', value: 3 }, CREDITS)).toBe(3 * MICROUSD_PER_CREDIT);
    expect(limitToMicrousd({ unit: 'plan_percent', value: 5 }, CREDITS)).toBeNull();
  });
});

describe('how much room a call gets', () => {
  const world = play(newCouncil(testConfig(undefined, 'low-cost')), quietScript);
  const state = world.state;
  const answer = state.tasks.find((task) => task.kind === 'respond')!;
  const prompt = buildCouncilPrompt(state, answer);
  const model = state.agents.find((agent) => agent.id === answer.agentId)!.model;
  const shape = shapeOf(state, answer, 'max', prompt);
  const full = stepCeilingMicrousd(model, shape, shape.maxTokens, 0);

  it('is all it could use when the allowance covers it', () => {
    expect(roomWithin(model, prompt, shape, full)).toEqual({
      maxTokens: shape.maxTokens,
      steps: 1,
      holdMicrousd: full,
    });
  });

  it('never costs more than its allowance, and is refused when nothing useful fits', () => {
    for (const share of [0.9, 0.7, 0.5, 0.35, 0.2, 0.1, 0.01]) {
      const allowance = full * share;
      const room = roomWithin(model, prompt, shape, allowance);
      if (!room) continue;
      expect(room.maxTokens).toBeLessThan(shape.maxTokens);
      expect(stepCeilingMicrousd(model, shape, room.maxTokens, 0)).toBeLessThanOrEqual(
        allowance + 1,
      );
    }
    expect(roomWithin(model, prompt, shape, full * 0.01)).toBeNull();
  });

  it('takes fewer tool steps before it takes a shorter answer', () => {
    const tools = { ...shape, tools: true };
    const total = (steps: number) =>
      Array.from({ length: steps }, (_, step) =>
        stepCeilingMicrousd(model, tools, tools.maxTokens, step),
      ).reduce((sum, cost) => sum + cost, 0);
    const room = roomWithin(model, prompt, tools, total(3) + 1);
    expect(room).toMatchObject({ steps: 3, maxTokens: tools.maxTokens });
  });
});

describe('asking a provider to keep the opening of a prompt', () => {
  const long = { objective: 'Which? '.repeat(3_000) };

  it('pays the write rate only where the whole prompt is sent again', () => {
    const asked = (rounds: number, kind: string, starter = 'low-cost') => {
      const config = testConfig((change) => {
        change.limits.reviewRounds = rounds;
      }, starter);
      const { state } = play(newCouncil(config, long), quietScript);
      // One model on every seat: another agent’s prompt ends differently, so it reads nothing kept.
      for (const agent of state.agents) agent.model = testModel(0);
      state.round = 0;
      state.stage = 'respond';
      return state.tasks
        .filter((task) => task.kind === kind)
        .map((task) => shapeOf(state, task, 'max').cacheable);
    };
    expect(new Set(asked(0, 'respond'))).toEqual(new Set([false]));
    expect(new Set(asked(0, 'decide'))).toEqual(new Set([false]));
    // An author who may be asked to revise, and a call that goes on after each tool.
    expect(new Set(asked(1, 'respond'))).toEqual(new Set([true]));
    expect(new Set(asked(0, 'work', 'research'))).toEqual(new Set([true]));
  });
});

it('sizes a chat in a script without spaces by its characters', () => {
  const chat = '价格每月十元。'.repeat(1_000);
  expect(promptTokens(chat)).toBeGreaterThanOrEqual(chat.length);
  expect(promptTokens('The price is ten a month. '.repeat(1_000))).toBeLessThan(10_000);
});

it('prices a call on the list price of its model', () => {
  const model = testModel(0);
  expect(listCostMicrousd(model, 2_000, 0) * 2).toBeCloseTo(listCostMicrousd(model, 4_000, 0), 3);
  expect(() => listCostMicrousd('no-such-model', 1_000, 1_000)).toThrow();
});
