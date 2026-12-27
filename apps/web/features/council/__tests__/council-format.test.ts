import { describe, expect, it } from 'vitest';
import { interpolateForTest } from './council-copy-stub';

import { formatAmount, formatClock, formatDuration, formatShare } from '../lib/council-format';

const copy = interpolateForTest();

describe('council amounts', () => {
  it('states a plan as a share of the week and never as zero or money', () => {
    expect(formatAmount(copy, { planPercent: 0, credits: null })).toBe('under 1% of your week');
    expect(formatAmount(copy, { planPercent: 0.7, credits: null })).toBe('under 1% of your week');
    expect(formatAmount(copy, { planPercent: 12.4, credits: null })).toBe('12% of your week');
    expect(formatAmount(copy, { planPercent: 130, credits: null })).toBe('130% of your week');
  });

  it('states credits only when they are there', () => {
    expect(formatAmount(copy, { planPercent: null, credits: 1 })).toBe('1 credit');
    expect(formatAmount(copy, { planPercent: null, credits: 1_250 })).toBe('1,250 credits');
    expect(formatAmount(copy, { planPercent: null, credits: null })).toBeNull();
  });

  it('states both when the week ran out and credits paid the rest', () => {
    expect(formatAmount(copy, { planPercent: 8, credits: 40 })).toBe(
      '8% of your week and 40 credits',
    );
  });

  it('says a small share instead of rounding it away', () => {
    expect(formatShare(copy.t, 0.4)).toBe('Under 1%');
    expect(formatShare(copy.t, 0)).toBe('0%');
    expect(formatShare(copy.t, 41.6)).toBe('42%');
  });
});

describe('council time', () => {
  it('uses the shortest words that are true', () => {
    expect(formatDuration(copy.t, 42)).toBe('42 sec');
    expect(formatDuration(copy.t, 250)).toBe('4 min');
    expect(formatDuration(copy.t, 3_600)).toBe('1 hr');
    expect(formatDuration(copy.t, 3_900)).toBe('1 hr 5 min');
    expect(formatDuration(copy.t, 3_590)).toBe('1 hr');
    expect(formatDuration(copy.t, 7_190)).toBe('2 hr');
  });

  it('counts on a clock', () => {
    expect(formatClock(74.9)).toBe('1:14');
    expect(formatClock(3_725)).toBe('1:02:05');
  });
});
