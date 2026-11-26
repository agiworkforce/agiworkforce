import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { executeTimeTool, hasTimeIntent, instantFor, zoneOffsetMinutes } from './time-tool-service';

const NOW = () => new Date('2026-11-26T20:30:00Z'); // 12:30 PM in Los Angeles

describe('world_time', () => {
  it("shows each place against the user's own time", () => {
    const outcome = executeTimeTool(
      {
        places: [
          { label: 'Tokyo', time_zone: 'Asia/Tokyo' },
          { label: 'London', time_zone: 'Europe/London' },
        ],
      },
      { toolCallId: 'c', userTimeZone: 'America/Los_Angeles', now: NOW },
    );
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    const json = JSON.stringify(outcome.card);
    expect(json).toContain('["You","12:30 PM","Thu, Nov 26","UTC−8"]');
    expect(json).toContain('["Tokyo","5:30 AM","Fri, Nov 27","17 h ahead"]');
    expect(json).toContain('["London","8:30 PM","Thu, Nov 26","8 h ahead"]');
  });

  it('converts a meeting time across daylight-saving rules', () => {
    const outcome = executeTimeTool(
      {
        places: [
          { label: 'New York', time_zone: 'America/New_York' },
          { label: 'Berlin', time_zone: 'Europe/Berlin' },
        ],
        convert: { time: '15:00', date: '2026-03-20', time_zone: 'America/New_York' },
      },
      { toolCallId: 'c', now: NOW },
    );
    expect(outcome.ok).toBe(true);
    const json = outcome.ok ? JSON.stringify(outcome.card) : '';
    // New York is on summer time from 8 March, Berlin only from 29 March: 5 hours apart.
    expect(json).toContain('["Berlin","8:00 PM","Fri, Mar 20","UTC+1"]');
  });

  it('rejects an unknown zone with a fix-it message', () => {
    const outcome = executeTimeTool(
      { places: [{ label: 'Nowhere', time_zone: 'Mars/Base' }] },
      { toolCallId: 'c' },
    );
    expect(outcome.ok).toBe(false);
    expect(outcome.content).toContain('IANA');
  });

  it('finds the instant of a wall-clock time', () => {
    expect(instantFor('2026-07-01', '09:00', 'America/New_York').toISOString()).toBe(
      '2026-07-01T13:00:00.000Z',
    );
    expect(zoneOffsetMinutes(new Date('2026-07-01T00:00:00Z'), 'Asia/Kolkata')).toBe(330);
  });

  it('recognizes time questions', () => {
    expect(hasTimeIntent('What time is it in Tokyo?')).toBe(true);
    expect(hasTimeIntent('Convert 3pm EST to IST')).toBe(true);
    expect(hasTimeIntent('time difference between London and Sydney')).toBe(true);
    expect(hasTimeIntent('How long does it take to bake bread')).toBe(false);
  });
});
