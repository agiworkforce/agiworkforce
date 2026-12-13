import { describe, expect, it } from 'vitest';

import {
  InvalidBusinessCalendarError,
  addBusinessHours,
  assertBusinessCalendar,
  businessMsBetween,
  isCalendarDate,
  isWithinBusinessHours,
  localMinuteToInstant,
  type BusinessCalendar,
} from '../business-calendar';

const HOUR = 3_600_000;

function calendar(overrides: Partial<BusinessCalendar> = {}): BusinessCalendar {
  return {
    timeZone: 'America/Chicago',
    businessDays: new Set(['mon', 'tue', 'wed', 'thu', 'fri']),
    openMinute: 0,
    closeMinute: 1440,
    holidays: new Set(),
    ...overrides,
  };
}

const nineToFive = calendar({ openMinute: 9 * 60, closeMinute: 17 * 60 });

describe('localMinuteToInstant', () => {
  it('reads a wall time in the zone, standard and daylight time', () => {
    expect(
      new Date(
        localMinuteToInstant({ year: 2026, month: 1, day: 15 }, 9 * 60, 'America/Chicago'),
      ).toISOString(),
    ).toBe('2026-01-15T15:00:00.000Z');
    expect(
      new Date(
        localMinuteToInstant({ year: 2026, month: 7, day: 15 }, 9 * 60, 'America/Chicago'),
      ).toISOString(),
    ).toBe('2026-07-15T14:00:00.000Z');
  });

  it('reads a skipped spring minute with the offset before the change', () => {
    // 2026-03-08 02:30 does not exist in Chicago; it reads as 03:30 CDT.
    expect(
      new Date(
        localMinuteToInstant({ year: 2026, month: 3, day: 8 }, 150, 'America/Chicago'),
      ).toISOString(),
    ).toBe('2026-03-08T08:30:00.000Z');
  });

  it('reads a repeated autumn minute as its first occurrence', () => {
    // 2026-11-01 01:30 happens twice in Chicago; the first is CDT (UTC-5).
    expect(
      new Date(
        localMinuteToInstant({ year: 2026, month: 11, day: 1 }, 90, 'America/Chicago'),
      ).toISOString(),
    ).toBe('2026-11-01T06:30:00.000Z');
  });

  it('handles a zone ahead of UTC across midnight', () => {
    expect(
      new Date(
        localMinuteToInstant({ year: 2026, month: 6, day: 1 }, 0, 'Asia/Kolkata'),
      ).toISOString(),
    ).toBe('2026-05-31T18:30:00.000Z');
  });
});

describe('addBusinessHours', () => {
  it('counts whole business days and skips the weekend', () => {
    // Friday 2026-12-11 10:00 CST; 24 business hours is Monday 10:00.
    const start = new Date('2026-12-11T16:00:00.000Z');
    expect(addBusinessHours(start, 24, calendar()).toISOString()).toBe('2026-12-14T16:00:00.000Z');
    expect(addBusinessHours(start, 48, calendar()).toISOString()).toBe('2026-12-15T16:00:00.000Z');
  });

  it('starts counting on Monday for a case opened on Saturday', () => {
    const saturday = new Date('2026-12-12T18:00:00.000Z');
    // Monday 00:00 CST is 06:00Z; 24 h later is Tuesday 00:00 CST.
    expect(addBusinessHours(saturday, 24, calendar()).toISOString()).toBe(
      '2026-12-15T06:00:00.000Z',
    );
  });

  it('skips a holiday', () => {
    const withChristmas = calendar({ holidays: new Set(['2026-12-25']) });
    // Thursday 24 Dec 12:00 CST + 24 h: the rest of Thursday, skip Friday and the weekend.
    const start = new Date('2026-12-24T18:00:00.000Z');
    expect(addBusinessHours(start, 24, withChristmas).toISOString()).toBe(
      '2026-12-28T18:00:00.000Z',
    );
    expect(addBusinessHours(start, 24, calendar()).toISOString()).toBe('2026-12-25T18:00:00.000Z');
  });

  it('counts only the working window', () => {
    // Monday 2026-12-14 16:00 CST + 2 business hours with 09:00 to 17:00 is Tuesday 10:00.
    const start = new Date('2026-12-14T22:00:00.000Z');
    expect(addBusinessHours(start, 2, nineToFive).toISOString()).toBe('2026-12-15T16:00:00.000Z');
  });

  it('starts at the next opening for a case opened after hours', () => {
    const lateFriday = new Date('2026-12-12T02:00:00.000Z'); // Friday 20:00 CST
    expect(addBusinessHours(lateFriday, 0, nineToFive).toISOString()).toBe(
      '2026-12-14T15:00:00.000Z',
    );
    expect(addBusinessHours(lateFriday, 8, nineToFive).toISOString()).toBe(
      '2026-12-14T23:00:00.000Z',
    );
  });

  it('measures real time across the spring change', () => {
    // Every day a business day so Sunday 8 March 2026 (23 h long in Chicago) counts.
    const everyDay = calendar({
      businessDays: new Set(['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']),
    });
    const saturdayNoon = new Date('2026-03-07T18:00:00.000Z'); // 12:00 CST
    // 24 real hours later is Sunday 13:00 CDT, not 12:00.
    expect(addBusinessHours(saturdayNoon, 24, everyDay).toISOString()).toBe(
      '2026-03-08T18:00:00.000Z',
    );
    // A 09:00 to 17:00 window keeps its wall-clock hours across the change.
    const window = calendar({
      businessDays: new Set(['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']),
      openMinute: 9 * 60,
      closeMinute: 17 * 60,
    });
    expect(addBusinessHours(new Date('2026-03-07T22:00:00.000Z'), 2, window).toISOString()).toBe(
      '2026-03-08T15:00:00.000Z',
    );
  });

  it('measures real time across the autumn change', () => {
    const everyDay = calendar({
      businessDays: new Set(['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']),
    });
    // Sunday 1 November 2026 is 25 h long in Chicago.
    const start = new Date('2026-11-01T05:00:00.000Z'); // 00:00 CDT
    expect(addBusinessHours(start, 25, everyDay).toISOString()).toBe('2026-11-02T06:00:00.000Z');
  });

  it('refuses negative hours', () => {
    expect(() => addBusinessHours(new Date(), -1, calendar())).toThrow(RangeError);
  });
});

describe('businessMsBetween', () => {
  it('excludes the weekend and time outside the window', () => {
    const friday = new Date('2026-12-11T22:00:00.000Z'); // Fri 16:00 CST
    const monday = new Date('2026-12-14T16:00:00.000Z'); // Mon 10:00 CST
    expect(businessMsBetween(friday, monday, nineToFive)).toBe(2 * HOUR);
    expect(businessMsBetween(friday, monday, calendar())).toBe(18 * HOUR);
  });

  it('is zero for an empty or reversed range', () => {
    const at = new Date('2026-12-14T16:00:00.000Z');
    expect(businessMsBetween(at, at, calendar())).toBe(0);
    expect(businessMsBetween(at, new Date(at.getTime() - HOUR), calendar())).toBe(0);
  });

  it('agrees with addBusinessHours', () => {
    const start = new Date('2026-12-10T21:17:00.000Z');
    const end = addBusinessHours(start, 37, nineToFive);
    expect(businessMsBetween(start, end, nineToFive)).toBe(37 * HOUR);
  });
});

describe('isWithinBusinessHours', () => {
  it('knows when support is open', () => {
    expect(isWithinBusinessHours(new Date('2026-12-14T16:00:00.000Z'), nineToFive)).toBe(true);
    expect(isWithinBusinessHours(new Date('2026-12-14T23:30:00.000Z'), nineToFive)).toBe(false);
    expect(isWithinBusinessHours(new Date('2026-12-12T16:00:00.000Z'), nineToFive)).toBe(false);
  });
});

describe('assertBusinessCalendar', () => {
  it('refuses a calendar that can hold no business time', () => {
    expect(() => assertBusinessCalendar(calendar({ businessDays: new Set() }))).toThrow(
      InvalidBusinessCalendarError,
    );
    expect(() => assertBusinessCalendar(calendar({ openMinute: 600, closeMinute: 600 }))).toThrow(
      InvalidBusinessCalendarError,
    );
    expect(() => assertBusinessCalendar(calendar({ timeZone: 'Mars/Olympus' }))).toThrow(
      InvalidBusinessCalendarError,
    );
    expect(() => assertBusinessCalendar(calendar({ holidays: new Set(['2026-02-30']) }))).toThrow(
      InvalidBusinessCalendarError,
    );
    expect(() => assertBusinessCalendar(calendar())).not.toThrow();
  });

  it('accepts only real dates as holidays', () => {
    expect(isCalendarDate('2028-02-29')).toBe(true);
    expect(isCalendarDate('2026-02-29')).toBe(false);
    expect(isCalendarDate('26-12-25')).toBe(false);
  });
});
