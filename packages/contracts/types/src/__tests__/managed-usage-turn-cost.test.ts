import { describe, expect, it } from 'vitest';
import { parseManagedUsageTurnCost } from '../account-usage-wire';

describe('parseManagedUsageTurnCost', () => {
  it('reads an older server, which sent a settled cost with no funding', () => {
    expect(parseManagedUsageTurnCost({ requestId: 'r', status: 'settled', credits: 3.5 })).toEqual({
      requestId: 'r',
      status: 'settled',
      credits: 3.5,
    });
  });

  it('reads who paid and what the plan paid as a whole percentage of its week', () => {
    expect(
      parseManagedUsageTurnCost({
        requestId: 'r',
        status: 'settled',
        credits: 0,
        funding: 'plan',
        planSharePercent: 3.9,
      }),
    ).toEqual({
      requestId: 'r',
      status: 'settled',
      credits: 0,
      funding: 'plan',
      planSharePercent: 3,
    });
  });

  it('ignores a funding or share it does not know', () => {
    expect(
      parseManagedUsageTurnCost({
        requestId: 'r',
        status: 'settled',
        credits: 1,
        funding: 'gift',
        planSharePercent: -2,
      }),
    ).toEqual({ requestId: 'r', status: 'settled', credits: 1 });
  });

  it('reports a pending request with no figure', () => {
    expect(parseManagedUsageTurnCost({ requestId: 'r', status: 'pending' })).toEqual({
      requestId: 'r',
      status: 'pending',
      credits: null,
    });
  });
});
