import { describe, expect, it } from 'vitest';

import { compareVersions } from '../version';

const order = (left: string, right: string) =>
  Math.sign(compareVersions(left, right) ?? Number.NaN);

describe('compareVersions', () => {
  it.each([
    ['1.2.3', '1.2.3', 0],
    ['v1.2.3', '1.2.3', 0],
    ['1.2', '1.2.0', 0],
    ['1.10.0', '1.9.9', 1],
    ['0.9', '1', -1],
    ['1.2.3+build.7', '1.2.3', 0],
    ['1.4.0 (212)', '1.4.0', 0],
    ['126.0.6478.127', '126.0.6478.61', 1],
    ['2.0.0-beta.1', '2.0.0', -1],
    ['2.0.0-beta.2', '2.0.0-beta.10', -1],
    ['2.0.0-beta.2', '2.0.0-alpha.9', 1],
    ['2.0.0-beta', '2.0.0-beta.1', -1],
    ['2.0.0-1', '2.0.0-beta', -1],
  ])('puts %s against %s as %i', (left, right, expected) => {
    expect(order(left, right)).toBe(expected);
    expect(order(right, left)).toBe(expected === 0 ? 0 : -expected);
  });

  it.each([
    null,
    undefined,
    '',
    'nightly',
    'latest',
    '1.x',
    '..',
    '1..2',
    '1.2.3; drop table',
    '9'.repeat(400),
    '1.'.repeat(5_000),
    '-1.2.3',
    '１.２.３',
  ])('has no answer for %s and does not fail', (odd) => {
    expect(compareVersions(odd, '1.0.0')).toBeNull();
    expect(compareVersions('1.0.0', odd)).toBeNull();
  });
});
