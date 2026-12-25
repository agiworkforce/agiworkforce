import { describe, expect, it } from 'vitest';

import { sentAtLabel } from './sent-at-label';

const NOW = new Date(2026, 11, 12, 16, 0);

describe('sentAtLabel', () => {
  it('shows only the time for a message sent today', () => {
    const sent = new Date(2026, 11, 12, 9, 5);
    expect(sentAtLabel(sent, NOW, 'en-US')).toBe('09:05 AM');
  });

  it('adds how long ago for a message from an earlier day', () => {
    const sent = new Date(2026, 11, 3, 14, 30);
    expect(sentAtLabel(sent, NOW, 'en-US')).toBe('9 days ago, 02:30 PM');
  });

  it('counts years for a message from an earlier year', () => {
    const sent = new Date(2024, 4, 4, 8, 37);
    expect(sentAtLabel(sent, NOW, 'en-US')).toBe('2 years ago, 08:37 AM');
  });
});
