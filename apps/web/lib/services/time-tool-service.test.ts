import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { answerUiClockAngles, type InteractiveCard } from '@agiworkforce/types';
import { executeTimeTool, hasTimeIntent, instantFor, zoneOffsetMinutes } from './time-tool-service';

function clockTiles(card: InteractiveCard): string[][] {
  if (!card.recognized || card.kind !== 'answer-ui.v1') throw new Error('not an answer card');
  const times = card.body.blocks[0];
  const tiles = times?.type === 'columns' ? times.blocks : times ? [times] : [];
  return tiles.map((tile) => {
    if (tile.type !== 'card') throw new Error('not a clock card');
    const text = tile.blocks.find((block) => block.type === 'text');
    return [tile.title ?? '', tile.subtitle ?? '', text?.type === 'text' ? text.markdown : ''];
  });
}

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
    expect(outcome.card.recognized).toBe(true);
    expect(clockTiles(outcome.card)).toEqual([
      ['12:30 PM', 'You', 'Thu, Nov 26 · UTC−8'],
      ['5:30 AM', 'Tokyo', 'Fri, Nov 27 · 17 h ahead'],
      ['8:30 PM', 'London', 'Thu, Nov 26 · 8 h ahead'],
    ]);
  });

  it('gives a client with no card the times and the instant they were read, and no card trailer', () => {
    const outcome = executeTimeTool(
      { places: [{ label: 'Tokyo', time_zone: 'Asia/Tokyo' }] },
      { toolCallId: 'c', userTimeZone: 'America/Los_Angeles', now: NOW },
    );
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.content).toContain('world-clock cards');
    expect(outcome.plainContent).toContain('"place":"Tokyo","time":"5:30 AM"');
    expect(outcome.plainContent).toContain('2026-11-26T20:30:00.000Z');
    expect(outcome.plainContent).toContain('draws no clock card');
    expect(outcome.plainContent).not.toContain('world-clock cards');
  });

  it('draws an analog face for each place at the same instant', () => {
    const outcome = executeTimeTool(
      { places: [{ label: 'Tokyo', time_zone: 'Asia/Tokyo' }] },
      { toolCallId: 'c', now: NOW },
    );
    if (!outcome.ok || !outcome.card.recognized || outcome.card.kind !== 'answer-ui.v1')
      throw new Error('no card');
    const tile = outcome.card.body.blocks[0];
    if (tile?.type !== 'card') throw new Error('not a clock card');
    const face = tile.blocks.find((block) => block.type === 'clock');
    expect(face).toMatchObject({
      type: 'clock',
      timeZone: 'Asia/Tokyo',
      at: '2026-11-26T20:30:00.000Z',
    });
    expect(tile.badge).toBeTruthy();
    expect(answerUiClockAngles(Date.parse('2026-11-26T20:30:00Z'), 'Asia/Tokyo')).toEqual({
      hour: 165,
      minute: 180,
    });
  });

  it('keeps a table when there are more places than clock cards fit', () => {
    const zones = ['Asia/Tokyo', 'Europe/London', 'Europe/Paris', 'Asia/Dubai', 'Asia/Kolkata'];
    const outcome = executeTimeTool(
      { places: zones.map((zone, index) => ({ label: `Place ${index}`, time_zone: zone })) },
      { toolCallId: 'c', now: NOW },
    );
    if (!outcome.ok || !outcome.card.recognized || outcome.card.kind !== 'answer-ui.v1')
      throw new Error('no card');
    expect(outcome.card.body.blocks[0]?.type).toBe('table');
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
    // New York is on summer time from 8 March, Berlin only from 29 March: 5 hours apart.
    expect(outcome.ok && clockTiles(outcome.card)).toContainEqual([
      '8:00 PM',
      'Berlin',
      'Fri, Mar 20 · UTC+1',
    ]);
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
