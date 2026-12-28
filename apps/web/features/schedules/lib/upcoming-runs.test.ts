import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { formatUpcomingRun, formatUpcomingRunBriefly } from './upcoming-runs';

const SUNDAY = new Date('2026-12-27T15:00:00.000Z');
const NEW_YORK = 'America/New_York';
const RealDateTimeFormat = Intl.DateTimeFormat;

beforeEach(() => {
  vi.spyOn(Intl, 'DateTimeFormat').mockImplementation(function format(
    locales?: Intl.LocalesArgument,
    options?: Intl.DateTimeFormatOptions,
  ) {
    return new RealDateTimeFormat(locales ?? 'en-US', options);
  } as unknown as typeof Intl.DateTimeFormat);
});
afterEach(() => vi.restoreAllMocks());

const said = (run: string, timezone = NEW_YORK, now = SUNDAY) =>
  formatUpcomingRun(new Date(run), timezone, now).replace(/\s/g, ' ');

describe('when a task runs next', () => {
  it('is a weekday within the coming week', () => {
    expect(said('2026-12-30T14:00:00.000Z')).toBe('Wed 9:00 AM');
    expect(said('2027-01-02T14:00:00.000Z')).toBe('Sat 9:00 AM');
  });

  it('is a date from the same weekday on', () => {
    expect(said('2027-01-03T14:00:00.000Z')).toBe('Jan 3, 2027, 9:00 AM');
    expect(said('2027-01-20T14:00:00.000Z')).toBe('Jan 20, 2027, 9:00 AM');
  });

  it('leaves out the year when it is this one', () => {
    expect(said('2026-10-21T13:00:00.000Z', NEW_YORK, new Date('2026-10-01T15:00:00.000Z'))).toBe(
      'Oct 21, 9:00 AM',
    );
  });

  it('counts the days of the time zone of the task', () => {
    const lateSunday = new Date('2027-01-04T03:00:00.000Z');
    expect(said('2027-01-10T14:00:00.000Z', NEW_YORK, lateSunday)).toBe('Jan 10, 9:00 AM');
    expect(said('2027-01-10T14:00:00.000Z', 'UTC', lateSunday)).toBe('Sun 2:00 PM');
  });

  it('is a date for a run that is overdue', () => {
    expect(said('2026-12-23T14:00:00.000Z')).toBe('Dec 23, 9:00 AM');
  });

  it('goes without the hour where there is little room, once it is a date', () => {
    const briefly = (run: string) =>
      formatUpcomingRunBriefly(new Date(run), NEW_YORK, SUNDAY).replace(/\s/g, ' ');
    expect(briefly('2026-12-30T14:00:00.000Z')).toBe('Wed 9:00 AM');
    expect(briefly('2027-01-03T14:00:00.000Z')).toBe('Jan 3, 2027');
    expect(briefly('2026-12-20T14:00:00.000Z')).toBe('Dec 20');
  });
});
