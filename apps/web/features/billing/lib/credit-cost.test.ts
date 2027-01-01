import { TOP_UP_UNITS_PER_USD } from '@agiworkforce/types';
import { describe, expect, it } from 'vitest';
import { creditCostHint } from './credit-cost';

describe('what a limit typed in credits would cost', () => {
  it('reads the price from the top-up rate', () => {
    expect(creditCostHint(TOP_UP_UNITS_PER_USD * 25)).toBe('About $25 if bought as credits.');
    expect(creditCostHint(TOP_UP_UNITS_PER_USD * 12.5)).toBe('About $12.50 if bought as credits.');
  });

  it.each([0, -5, Number.NaN])('says nothing for %s', (credits) => {
    expect(creditCostHint(credits)).toBeNull();
  });
});
