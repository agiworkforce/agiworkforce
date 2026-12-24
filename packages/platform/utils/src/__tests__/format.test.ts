import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  formatDaysAgo,
  formatDaysAgoIn,
  formatDaysAgoLabel,
  formatFileName,
  formatRelativeTime,
  formatUpdatedLabel,
} from '../format';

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

  it('counts days, weeks and months once a day has passed', () => {
    const now = new Date('2026-06-11T18:00:00Z').getTime();
    vi.spyOn(Date, 'now').mockReturnValue(now);
    expect(formatRelativeTime(now - 86_400_000)).toBe('1 day ago');
    expect(formatRelativeTime(now - 7 * 86_400_000)).toBe('1 week ago');
    expect(formatRelativeTime(now - 45 * 86_400_000)).toBe('1 month ago');
    expect(formatRelativeTime(now + 2 * 86_400_000)).toBe('in 2 days');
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

describe('formatDaysAgo', () => {
  const now = Date.parse('2026-11-27T15:30:00Z');
  const daysAgo = (days: number) => new Date(now - days * 86_400_000).toISOString().slice(0, 10);

  it.each([
    [0, 'today'],
    [1, '1 day ago'],
    [2, '2 days ago'],
    [6, '6 days ago'],
    [7, '1 week ago'],
    [8, '8 days ago'],
    [13, '13 days ago'],
    [14, '2 weeks ago'],
    [21, '3 weeks ago'],
    [29, '4 weeks ago'],
    [30, '1 month ago'],
    [59, '1 month ago'],
    [61, '2 months ago'],
    [364, '11 months ago'],
    [365, '1 year ago'],
    [729, '1 year ago'],
    [730, '2 years ago'],
  ])('words a date %i days old', (days, expected) => {
    expect(formatDaysAgo(daysAgo(days), now)).toBe(expected);
  });

  it('counts calendar days, so a date-only value does not change within a day', () => {
    expect(formatDaysAgo('2026-11-27', Date.parse('2026-11-27T00:00:01Z'))).toBe('today');
    expect(formatDaysAgo('2026-11-27', Date.parse('2026-11-27T23:59:59Z'))).toBe('today');
    expect(formatDaysAgo('2026-11-27', Date.parse('2026-11-28T00:00:01Z'))).toBe('1 day ago');
  });

  it("counts a moment in the viewer's own days", () => {
    const lateLastNight = new Date(2026, 10, 26, 23, 50);
    const thisMorning = new Date(2026, 10, 27, 0, 10).getTime();
    expect(formatDaysAgo(lateLastNight, thisMorning)).toBe('1 day ago');
  });

  it('reads a date ahead of the clock as today', () => {
    expect(formatDaysAgo('2026-11-28', now)).toBe('today');
  });

  it('starts a label with a capital and an update line with its verb', () => {
    expect(formatDaysAgoLabel('2026-11-27', now)).toBe('Today');
    expect(formatDaysAgoLabel(daysAgo(8), now)).toBe('8 days ago');
    expect(formatUpdatedLabel('2026-11-27', now)).toBe('Updated today');
    expect(formatUpdatedLabel(daysAgo(7), now)).toBe('Updated 1 week ago');
  });

  it('says it in another language', () => {
    expect(formatDaysAgoIn('es', '2026-11-27', now)).toBe('hoy');
    expect(formatDaysAgoIn('es', daysAgo(8), now)).toBe('hace 8 días');
    expect(formatDaysAgoIn('de', daysAgo(7), now)).toBe('vor 1 Woche');
    expect(formatDaysAgoIn('en', daysAgo(1), now)).toBe('1 day ago');
  });

  it('returns nothing for a value that is not a date', () => {
    expect(formatDaysAgo('not a date', now)).toBe('');
    expect(formatDaysAgoLabel('not a date', now)).toBe('');
    expect(formatUpdatedLabel('not a date', now)).toBe('');
  });
});
