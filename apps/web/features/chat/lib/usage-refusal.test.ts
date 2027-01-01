import { describe, expect, it } from 'vitest';
import { savedUsageRefusalText } from './usage-refusal';

const NOW = new Date(2027, 0, 4, 12, 0).getTime();
const REFUSAL = {
  feature: 'token_cap',
  requiredTier: 'max',
  reason: 'Weekly limit reached.',
  showResetTime: true,
} as const;

describe('savedUsageRefusalText', () => {
  it('names the day and hour the saved limit lifts', () => {
    const resetAt = new Date(2027, 0, 7, 9, 10);
    const moment = resetAt.toLocaleString(undefined, {
      weekday: 'short',
      hour: 'numeric',
      minute: '2-digit',
    });

    expect(savedUsageRefusalText({ ...REFUSAL, resetAt: resetAt.toISOString() }, NOW)).toBe(
      `Weekly limit reached. Resets ${moment}.`,
    );
  });

  it('says only the reason when no reset is known, as in an unused week', () => {
    expect(savedUsageRefusalText(REFUSAL, NOW)).toBe('Weekly limit reached.');
  });
});
