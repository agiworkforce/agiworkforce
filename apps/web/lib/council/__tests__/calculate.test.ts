import { describe, expect, it } from 'vitest';

import { calculate, checkSum, readStatedNumber } from '../calculate';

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

  it('reads figures with currency, groups and units', () => {
    expect(readStatedNumber('$1,240.50')).toEqual({ value: 1240.5, tolerance: 0.005 });
    expect(readStatedNumber('≈ 3.2 million')?.value).toBeCloseTo(3_200_000);
    expect(readStatedNumber('none')).toBeNull();
  });
});
