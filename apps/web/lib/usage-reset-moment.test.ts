import { afterEach, describe, expect, it } from 'vitest';
import { formatUsageResetMoment, usageResetNotice } from './usage-reset-moment';

const NOW = new Date(2026, 11, 4, 12, 0).getTime();
const TIME: Intl.DateTimeFormatOptions = { hour: 'numeric', minute: '2-digit' };
const at = (...parts: [number, number, number, number, number]) => new Date(...parts);

describe('formatUsageResetMoment', () => {
  it('gives the time alone for a reset later today', () => {
    const reset = at(2026, 11, 4, 21, 40);
    expect(formatUsageResetMoment(reset, NOW)).toBe(reset.toLocaleString(undefined, TIME));
  });

  it('keeps the time alone under half a day away, even after midnight', () => {
    const now = new Date(2026, 11, 4, 22, 0).getTime();
    const reset = at(2026, 11, 5, 2, 49);
    expect(formatUsageResetMoment(reset, now)).toBe(reset.toLocaleString(undefined, TIME));
  });

  it('names the weekday on another day this week', () => {
    const reset = at(2026, 11, 8, 9, 0);
    expect(formatUsageResetMoment(reset, NOW)).toBe(
      reset.toLocaleString(undefined, { weekday: 'short', ...TIME }),
    );
  });

  it('names the date for a reset next month, so it never reads as the next such weekday', () => {
    const reset = at(2027, 0, 4, 0, 0);
    const full = formatUsageResetMoment(reset, NOW);
    expect(full).toBe(
      reset.toLocaleString(undefined, {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
        ...TIME,
      }),
    );
    expect(formatUsageResetMoment(reset, NOW, { brief: true })).toBe(
      reset.toLocaleString(undefined, { month: 'short', day: 'numeric', ...TIME }),
    );
  });

  it('keeps the weekday and time in the brief form while the reset is within the week', () => {
    const reset = at(2026, 11, 8, 9, 0);
    expect(formatUsageResetMoment(reset, NOW, { brief: true })).toBe(
      formatUsageResetMoment(reset, NOW),
    );
  });

  it('names the day in the language of the words around it, on the clock the reader uses', () => {
    const reset = at(2026, 11, 8, 15, 0);
    const spanish = formatUsageResetMoment(reset, NOW, { language: 'es' });
    expect(spanish).toMatch(/^mar/);
    expect(spanish).toMatch(/3:00/);
    expect(spanish).not.toMatch(/15/);
    expect(formatUsageResetMoment(reset, NOW, { language: 'en' })).toBe(
      formatUsageResetMoment(reset, NOW),
    );
  });

  it('gives a limit notice the day and the hour, and nothing when no time is known', () => {
    const reset = at(2026, 11, 8, 9, 0);
    expect(usageResetNotice(reset, NOW)).toBe(`Resets ${formatUsageResetMoment(reset, NOW)}`);
    expect(usageResetNotice(reset, NOW)).toMatch(/Tue.*9:00/);
    expect(usageResetNotice(null, NOW)).toBeNull();
  });

  it('states nothing for a time that passed, is missing or is not a time', () => {
    expect(formatUsageResetMoment(at(2026, 11, 4, 11, 0), NOW)).toBeNull();
    expect(formatUsageResetMoment(null, NOW)).toBeNull();
    expect(formatUsageResetMoment(undefined, NOW)).toBeNull();
    expect(formatUsageResetMoment('not a time', NOW)).toBeNull();
  });

  describe('time zone', () => {
    const original = process.env['TZ'];
    afterEach(() => {
      if (original === undefined) delete process.env['TZ'];
      else process.env['TZ'] = original;
    });

    it('writes the same instant on the reader clock, whichever zone that is', () => {
      const instant = '2026-12-05T03:10:00.000Z';
      const now = Date.parse('2026-12-04T20:00:00.000Z');
      process.env['TZ'] = 'America/Los_Angeles';
      const pacific = formatUsageResetMoment(instant, now);
      process.env['TZ'] = 'Asia/Kolkata';
      const india = formatUsageResetMoment(instant, now);
      const inZone = (timeZone: string) =>
        new Date(instant).toLocaleString(undefined, { ...TIME, timeZone });
      expect(pacific).toBe(inZone('America/Los_Angeles'));
      expect(india).toBe(inZone('Asia/Kolkata'));
      expect(pacific).not.toBe(india);
    });
  });
});
