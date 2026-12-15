import { describe, expect, it } from 'vitest';

import { sentAtLabel } from './sent-at-label';

const NOW = new Date(2026, 11, 12, 16, 0);

describe('sentAtLabel', () => {
  it('shows only the time for a message sent today', () => {
    const sent = new Date(2026, 11, 12, 9, 5);
    expect(sentAtLabel(sent, NOW, 'en-US')).toBe('09:05 AM');
  });

  it('adds the day for a message from an earlier day this year', () => {
    const sent = new Date(2026, 11, 3, 14, 30);
    expect(sentAtLabel(sent, NOW, 'en-US')).toBe('Dec 3, 02:30 PM');
  });

  it('adds the year for a message from another year', () => {
    const sent = new Date(2024, 4, 4, 8, 37);
    expect(sentAtLabel(sent, NOW, 'en-US')).toBe('May 4, 2024, 08:37 AM');
  });
});
