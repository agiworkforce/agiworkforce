import { describe, expect, it } from 'vitest';

import { calculate, checkSum, readStatedNumbers } from '../calculate';

describe('calculate', () => {
  it.each([
    ['2 + 3 * 4', 14],
    ['(2 + 3) * 4', 20],
    ['2 ^ 3 ^ 2', 512],
    ['-2 ^ 2', -4],
    ['1,250 * 12', 15000],
    ['$49.99 * 3', 149.97],
    ['12% * 250', 30],
    ['1000 * (1 + 5%) ^ 10', 1628.894626777442],
    ['round(10 / 3, 2)', 3.33],
    ['max(1, 2, 3) + min(4, 5)', 7],
    ['sqrt(2) ** 2', 2.0000000000000004],
    ['1.5e3 / 2', 750],
    ['6 × 7 − 2 ÷ 2', 41],
  ])('works out %s', (expression, expected) => {
    expect(calculate(expression)).toBeCloseTo(expected, 9);
  });

  it.each([
    '',
    '2 +',
    'process.exit(1)',
    'constructor',
    'a = 1',
    '1 / 0',
    '((((',
    'sqrt(',
    '2 3',
    '('.repeat(200) + '1' + ')'.repeat(200),
    '1'.repeat(600),
  ])('refuses %s', (expression) => {
    expect(calculate(expression)).toBeNull();
  });
});

describe('checkSum', () => {
  it('accepts a figure rounded the way it is written', () => {
    expect(checkSum('10 / 3', '3.33').result).toBe('passed');
    expect(checkSum('10 / 3', '3.3').result).toBe('passed');
    expect(checkSum('1240000 * 2.6', '3.2 million').result).toBe('passed');
    expect(checkSum('45 / 360', '12.5%').result).toBe('passed');
    expect(checkSum('45 / 360 * 100', '12.5%').result).toBe('passed');
  });

  it('refuses a figure that is off by more than its last digit', () => {
    expect(checkSum('10 / 3', '3.34')).toEqual({ result: 'failed', value: 10 / 3 });
    expect(checkSum('1250 * 12', '$15,500').result).toBe('failed');
    expect(checkSum('45 / 360', '14%').result).toBe('failed');
  });

  it('says nothing about what it cannot work out', () => {
    expect(checkSum('revenue - cost', '40').result).toBe('not_checked');
    expect(checkSum('2 + 2', 'about four').result).toBe('not_checked');
  });

  it('accepts a right figure however the person’s language writes it', () => {
    for (const [expression, stated] of [
      ['1250 * 12 * 1.05', '15.750 €'],
      ['1250 * 12', '15 000'],
      ['1250 * 12', '15\u202f000 €'],
      ['1250 * 12', "15'000"],
      ['1250 * 12', '15.000,00 €'],
      ['1 / 8', '0,125'],
      ['3 * 4', '12 m'],
      ['5 * 5', '25 t'],
      ['5 * 5', '25 kg'],
      ['100 - 105', '−5'],
      ['100 - 105', '($5)'],
      ['100 - 105', '-$5'],
      ['1.5 * 2', '3 million'],
      ['1.5 * 2 * 10^6', '3 million'],
      ['1.5 * 2 * 10^6', '3M'],
      ['1.2 * 10^6', '1.2e6'],
      ['1.2 * 10^6', '1.2 × 10^6'],
      ['1 / 8', '12,5 %'],
    ] as const) {
      expect([stated, checkSum(expression, stated).result]).toEqual([stated, 'passed']);
    }
  });

  it('still finds a wrong figure in any of those ways of writing it', () => {
    for (const stated of ['15.850 €', '15 750,50', '1.575 €', '($15,750)', '17 thousand']) {
      expect([stated, checkSum('1250 * 12 * 1.05', stated).result]).toEqual([stated, 'failed']);
    }
  });

  it('never calls a figure wrong that it could only half read', () => {
    for (const stated of ['12 to 14', '$3.2M/yr', '5 apples and 3 pears', '1 2 3', '3 h 20 min']) {
      expect([stated, checkSum('2 + 2', stated).result]).toEqual([stated, 'not_checked']);
    }
  });

  it('reads figures with currency, groups and units', () => {
    expect(readStatedNumbers('$1,240.50')).toEqual([{ value: 1240.5, tolerance: 0.005 }]);
    expect(readStatedNumbers('≈ 3.2 million')[0]?.value).toBeCloseTo(3_200_000);
    expect(readStatedNumbers('none')).toEqual([]);
  });
});
