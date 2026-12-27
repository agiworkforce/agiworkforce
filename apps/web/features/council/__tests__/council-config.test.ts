import { describe, expect, it } from 'vitest';
import { CouncilConfigSchema } from '@agiworkforce/cloud-contracts';

import {
  addSeat,
  canAddSeat,
  canRemoveSeat,
  COUNCIL_SEAT_GROUPS,
  fitToBounds,
  isUsableConfig,
  limitRange,
  removeSeat,
  sameConfig,
  seatsOf,
  setLimit,
  unnamedSeatIds,
  updateSeat,
} from '../lib/council-config';
import { BOUNDS, ROLES, starterConfig } from './council-fixtures';

describe('council seats', () => {
  it('has a group for every function a council can have', () => {
    const functions = new Set(ROLES.flatMap((role) => role.functions));
    expect(new Set(COUNCIL_SEAT_GROUPS)).toEqual(functions);
  });

  it('adds a seat with its own id beside its group and stays a valid council', () => {
    const before = starterConfig();
    const after = addSeat(before, 'responder', ROLES, BOUNDS);
    expect(seatsOf(after, 'responder')).toHaveLength(4);
    expect(new Set(after.seats.map((seat) => seat.id)).size).toBe(after.seats.length);
    expect(CouncilConfigSchema.safeParse(after).success).toBe(true);
    const places = after.seats.flatMap((seat, index) =>
      seat.function === 'responder' ? [index] : [],
    );
    expect(places).toEqual([2, 3, 4, 5]);
  });

  it('offers a specialist role that is not seated yet', () => {
    const after = addSeat(starterConfig(), 'specialist', ROLES, BOUNDS);
    expect(seatsOf(after, 'specialist').map((seat) => seat.role)).toEqual([
      'researcher',
      'fact-checker',
    ]);
  });

  it('stops at the bounds of the account', () => {
    let config = starterConfig();
    for (let turn = 0; turn < 6; turn += 1) config = addSeat(config, 'responder', ROLES, BOUNDS);
    expect(seatsOf(config, 'responder')).toHaveLength(BOUNDS.maxResponders);
    expect(canAddSeat(config, 'responder', BOUNDS)).toBe(false);
    expect(canAddSeat(config, 'architect', BOUNDS)).toBe(false);
  });

  it('keeps the seats a council cannot do without', () => {
    let config = starterConfig('low-cost');
    for (const seat of config.seats) config = removeSeat(config, seat.id);
    expect(isUsableConfig(config)).toBe(true);
    expect(canRemoveSeat(config, 'responder')).toBe(false);
    expect(canRemoveSeat(config, 'reviewer')).toBe(false);
  });

  it('asks for the name of a custom role and drops it with the role', () => {
    const [specialist] = seatsOf(starterConfig(), 'specialist');
    const custom = updateSeat(starterConfig(), specialist!.id, { role: 'custom' });
    expect([...unnamedSeatIds(custom)]).toEqual([specialist!.id]);
    expect(isUsableConfig(custom)).toBe(false);

    const named = updateSeat(custom, specialist!.id, { name: 'Tax lawyer', instructions: 'Tax' });
    expect(unnamedSeatIds(named).size).toBe(0);
    expect(isUsableConfig(named)).toBe(true);

    const back = updateSeat(named, specialist!.id, { role: 'researcher' });
    expect(seatsOf(back, 'specialist')[0]).not.toHaveProperty('name');
    expect(sameConfig(back, starterConfig())).toBe(true);
  });
});

describe('council limits', () => {
  it('holds a limit to its range and lets an optional one be empty', () => {
    const config = starterConfig();
    expect(setLimit(config, 'maxMinutes', 500, BOUNDS).limits.maxMinutes).toBe(BOUNDS.maxMinutes);
    expect(setLimit(config, 'reviewRounds', 9, BOUNDS).limits.reviewRounds).toBe(2);
    expect(setLimit(config, 'maxInputTokens', null, BOUNDS).limits.maxInputTokens).toBeNull();
    expect(setLimit(config, 'maxMinutes', null, BOUNDS)).toBe(config);
  });

  it('never lets the agent limit fall under the seats', () => {
    const config = starterConfig();
    expect(limitRange('maxAgents', config, BOUNDS).min).toBe(config.seats.length);
    expect(setLimit(config, 'maxAgents', 4, BOUNDS).limits.maxAgents).toBe(config.seats.length);
  });

  it('trims a ready-made council to what a smaller account may use', () => {
    const small = {
      ...BOUNDS,
      maxResponders: 2,
      maxAgents: 6,
      maxReviewRounds: 1,
      webResearch: false,
    };
    const fitted = fitToBounds(starterConfig('deep-reasoning'), small);
    expect(seatsOf(fitted, 'responder')).toHaveLength(2);
    expect(fitted.seats.length).toBeLessThanOrEqual(6);
    expect(fitted.limits.reviewRounds).toBeLessThanOrEqual(1);
    expect(fitted.webResearch).toBe(false);
    expect(CouncilConfigSchema.safeParse(fitted).success).toBe(true);
  });
});
