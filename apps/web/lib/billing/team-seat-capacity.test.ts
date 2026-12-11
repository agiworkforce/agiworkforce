import { describe, expect, it } from 'vitest';

import { overCapacitySeatNotice } from './team-seat-capacity';

describe('overCapacitySeatNotice', () => {
  it('says how many seats are in use against how many are paid for, in one line', () => {
    const notice = overCapacitySeatNotice(30, 2);
    expect(notice).toBe(
      '30 of 2 seats in use. Members past 2 have no seat until you free seats or buy more.',
    );
    expect(notice).not.toContain('\n');
  });

  it.each([
    [2, 2],
    [1, 5],
    [null, 5],
    [5, null],
    [undefined, undefined],
  ])('says nothing for %s in use of %s', (inUse, licensed) => {
    expect(overCapacitySeatNotice(inUse, licensed)).toBeNull();
  });
});
