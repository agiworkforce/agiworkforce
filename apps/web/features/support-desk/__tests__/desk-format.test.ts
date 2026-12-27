import { describe, expect, it } from 'vitest';

import { caseEventText, formatDuration, slaState } from '../lib/desk-format';

const NOW = Date.parse('2026-12-14T16:00:00.000Z');

describe('slaState', () => {
  it('counts down while support owes a reply', () => {
    expect(
      slaState(
        { status: 'open', waitingOn: 'support', responseDueAt: '2026-12-15T16:00:00.000Z' },
        NOW,
      ),
    ).toEqual({ kind: 'due', text: 'Reply due in 1 d', soon: false });
    expect(
      slaState(
        { status: 'open', waitingOn: 'support', responseDueAt: '2026-12-14T18:30:00.000Z' },
        NOW,
      ),
    ).toEqual({ kind: 'due', text: 'Reply due in 2 h 30 min', soon: true });
  });

  it('says how long a case is overdue', () => {
    expect(
      slaState(
        { status: 'in_progress', waitingOn: 'support', responseDueAt: '2026-12-14T13:00:00.000Z' },
        NOW,
      ),
    ).toEqual({ kind: 'overdue', text: 'Overdue by 3 h' });
  });

  it('runs no clock while the customer owes the reply or the case is finished', () => {
    expect(
      slaState({ status: 'awaiting_customer', waitingOn: 'customer', responseDueAt: null }, NOW),
    ).toEqual({
      kind: 'none',
      text: 'Waiting for the customer',
    });
    expect(
      slaState(
        { status: 'resolved', waitingOn: 'none', responseDueAt: '2026-12-14T13:00:00.000Z' },
        NOW,
      ).kind,
    ).toBe('none');
  });
});

describe('caseEventText', () => {
  const askedAgain = (
    actorKind: 'customer' | 'ai' | 'staff' | 'system',
    detail: Record<string, unknown> = {},
  ) => ({
    id: 'e1',
    actorKind,
    actor: actorKind === 'staff' ? { userId: 'u1', displayName: 'Sam' } : null,
    eventType: 'case_escalated_again',
    detail,
    createdAt: '2026-12-14T16:00:00.000Z',
  });
  const signedIn = { isSender: true, visitor: false };

  it('says the customer asked for a person again when the account did', () => {
    expect(caseEventText(askedAgain('customer'), signedIn)).toEqual({
      label: 'Customer asked for a person again',
      actor: 'Customer',
    });
  });

  it.each([
    ['a visitor', askedAgain('customer'), { isSender: true, visitor: true }, 'Visitor'],
    [
      'somebody not signed in',
      askedAgain('customer', { via: 'access_link' }),
      signedIn,
      'Someone not signed in',
    ],
    ['the assistant', askedAgain('ai'), signedIn, 'Assistant'],
    ['a failed refund', askedAgain('system'), signedIn, 'System'],
    ['a specialist', askedAgain('staff'), signedIn, 'Sam'],
  ])('names no customer when it was %s', (_who, event, opened, actor) => {
    expect(caseEventText(event, opened)).toEqual({ label: 'Asked for a person again', actor });
  });
});

describe('formatDuration', () => {
  it('reads naturally at each scale', () => {
    expect(formatDuration(30_000)).toBe('1 min');
    expect(formatDuration(45 * 60_000)).toBe('45 min');
    expect(formatDuration(26 * 3_600_000)).toBe('1 d 2 h');
  });

  it.each([
    [3_600_000 - 1_000, '1 h'],
    [2 * 3_600_000 - 1_000, '2 h'],
    [24 * 3_600_000 - 1_000, '1 d'],
    [48 * 3_600_000 - 1_000, '2 d'],
  ])('carries a rounded-up %i ms into the next unit', (ms, text) => {
    expect(formatDuration(ms)).toBe(text);
  });
});
