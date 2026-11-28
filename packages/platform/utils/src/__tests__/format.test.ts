import { afterEach, describe, expect, it, vi } from 'vitest';
import { formatFileName, formatRelativeTime, formatUpdatedLabel } from '../format';

const originalRelativeTimeFormat = Intl.RelativeTimeFormat;

describe('formatRelativeTime', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    Object.defineProperty(Intl, 'RelativeTimeFormat', {
      configurable: true,
      writable: true,
      value: originalRelativeTimeFormat,
    });
  });

  it('falls back when Intl.RelativeTimeFormat is unavailable', () => {
    const now = new Date('2026-06-11T18:00:00Z').getTime();
    vi.spyOn(Date, 'now').mockReturnValue(now);
    Object.defineProperty(Intl, 'RelativeTimeFormat', {
      configurable: true,
      writable: true,
      value: undefined,
    });

    expect(formatRelativeTime(now)).toBe('now');
    expect(formatRelativeTime(now - 5 * 60_000)).toBe('5 minutes ago');
    expect(formatRelativeTime(now + 3_600_000)).toBe('in 1 hour');
  });
});

describe('formatFileName', () => {
  it('returns a name that already fits', () => {
    expect(formatFileName('notes.pdf', 20)).toBe('notes.pdf');
  });

  it('keeps both ends of the name when there is room for them', () => {
    const formatted = formatFileName('very-long-document-name.pdf', 20);

    expect(formatted).toBe('very-l...t-name.pdf');
    expect(formatted.length).toBeLessThanOrEqual(20);
  });

  it('never exceeds the limit when only one character is left for the name', () => {
    const formatted = formatFileName('abcdefghijkl.pdf', 8);

    expect(formatted).toBe('....pdf');
    expect(formatted.length).toBeLessThanOrEqual(8);
  });
});

describe('formatUpdatedLabel', () => {
  const now = Date.parse('2026-11-27T15:30:00Z');
  const daysAgo = (days: number) => new Date(now - days * 86_400_000).toISOString().slice(0, 10);

  it.each([
    [0, 'Updated today'],
    [1, 'Updated yesterday'],
    [2, 'Updated this week'],
    [6, 'Updated this week'],
    [7, 'Updated over a week ago'],
    [13, 'Updated over a week ago'],
    [14, 'Updated over 2 weeks ago'],
    [21, 'Updated over 3 weeks ago'],
    [29, 'Updated over 4 weeks ago'],
    [30, 'Updated over a month ago'],
    [59, 'Updated over a month ago'],
    [61, 'Updated over 2 months ago'],
    [364, 'Updated over 11 months ago'],
    [365, 'Updated over a year ago'],
    [729, 'Updated over a year ago'],
    [730, 'Updated over 2 years ago'],
  ])('labels a date %i days old', (days, expected) => {
    expect(formatUpdatedLabel(daysAgo(days), now)).toBe(expected);
  });

  it('counts calendar days, so a date-only value does not change within a day', () => {
    expect(formatUpdatedLabel('2026-11-27', Date.parse('2026-11-27T00:00:01Z'))).toBe(
      'Updated today',
    );
    expect(formatUpdatedLabel('2026-11-27', Date.parse('2026-11-27T23:59:59Z'))).toBe(
      'Updated today',
    );
    expect(formatUpdatedLabel('2026-11-27', Date.parse('2026-11-28T00:00:01Z'))).toBe(
      'Updated yesterday',
    );
  });

  it('treats a future date as today and an invalid date as empty', () => {
    expect(formatUpdatedLabel('2027-01-01', now)).toBe('Updated today');
    expect(formatUpdatedLabel('not a date', now)).toBe('');
  });
});
