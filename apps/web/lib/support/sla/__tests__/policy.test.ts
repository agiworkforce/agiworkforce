import { describe, expect, it } from 'vitest';

import {
  DEFAULT_RESPONSE_POLICY,
  businessHoursBetween,
  responseClock,
  responseCommitment,
  responseDueAt,
  type SupportResponsePolicy,
} from '../policy';
import { policyFromSettings, type SupportSlaSettingValues } from '../policy-from-settings';

const FOUNDER_TEXT =
  'Your request has been submitted successfully. A human support specialist will review your case and get back to you within 24–48 business hours. You can close this chat, and we will notify you by email when there is an update. You can also return here to continue the same conversation.';

function settings(overrides: Partial<SupportSlaSettingValues> = {}): SupportSlaSettingValues {
  return {
    timeZone: 'America/Chicago',
    businessDays: ['mon', 'tue', 'wed', 'thu', 'fri'],
    openMinute: 0,
    closeMinute: 1440,
    holidays: [],
    minHours: { urgent: 24, high: 24, normal: 24, low: 24 },
    maxHours: { urgent: 48, high: 48, normal: 48, low: 48 },
    ...overrides,
  };
}

describe('responseCommitment', () => {
  it('says exactly the founder text under the default policy', () => {
    const commitment = responseCommitment({
      priority: 'normal',
      openedAt: new Date('2026-12-11T16:00:00.000Z'),
      policy: DEFAULT_RESPONSE_POLICY,
      canEmailCustomer: true,
    });
    expect(commitment.text).toBe(FOUNDER_TEXT);
    expect(commitment.dueAt).toBe('2026-12-15T16:00:00.000Z');
    expect(commitment.promisesEmail).toBe(true);
  });

  it('keeps the published faster targets for urgent and high by default', () => {
    const at = new Date('2026-12-14T16:00:00.000Z'); // Monday 10:00 CST
    const urgent = responseCommitment({
      priority: 'urgent',
      openedAt: at,
      policy: DEFAULT_RESPONSE_POLICY,
      canEmailCustomer: true,
    });
    expect(urgent.text).toContain('within 4 business hours.');
    expect(urgent.dueAt).toBe('2026-12-14T20:00:00.000Z');
    const high = responseCommitment({
      priority: 'high',
      openedAt: at,
      policy: DEFAULT_RESPONSE_POLICY,
      canEmailCustomer: true,
    });
    expect(high.text).toContain('within 1 business day.');
    expect(high.dueAt).toBe('2026-12-15T16:00:00.000Z');
    expect(
      responseCommitment({
        priority: 'low',
        openedAt: at,
        policy: DEFAULT_RESPONSE_POLICY,
        canEmailCustomer: true,
      }).text,
    ).toBe(FOUNDER_TEXT);
  });

  it('says a whole-day target in hours when the working window is shorter than a day', () => {
    const { policy } = policyFromSettings(
      settings({
        openMinute: 9 * 60,
        closeMinute: 17 * 60,
        minHours: { urgent: 4, high: 24, normal: 24, low: 24 },
        maxHours: { urgent: 4, high: 24, normal: 48, low: 48 },
      }),
    );
    expect(
      responseCommitment({
        priority: 'high',
        openedAt: new Date(),
        policy,
        canEmailCustomer: false,
      }).text,
    ).toContain('within 24 business hours.');
  });

  it('never promises an email that cannot be sent', () => {
    const commitment = responseCommitment({
      priority: 'normal',
      openedAt: new Date('2026-12-11T16:00:00.000Z'),
      policy: DEFAULT_RESPONSE_POLICY,
      canEmailCustomer: false,
    });
    expect(commitment.text).not.toMatch(/email you when|notify you by email/);
    expect(commitment.text).toMatch(/return here/);
    expect(commitment.promisesEmail).toBe(false);
  });

  it('follows the priority target from the configuration', () => {
    const { policy } = policyFromSettings(
      settings({
        minHours: { urgent: 4, high: 8, normal: 24, low: 24 },
        maxHours: { urgent: 4, high: 16, normal: 48, low: 72 },
      }),
    );
    const at = new Date('2026-12-14T16:00:00.000Z');
    expect(
      responseCommitment({ priority: 'urgent', openedAt: at, policy, canEmailCustomer: true }).text,
    ).toContain('within 4 business hours.');
    expect(
      responseCommitment({ priority: 'high', openedAt: at, policy, canEmailCustomer: true }).text,
    ).toContain('within 8–16 business hours.');
    expect(responseDueAt(at, 'urgent', policy).toISOString()).toBe('2026-12-14T20:00:00.000Z');
  });
});

describe('policyFromSettings', () => {
  it('builds the default policy from the default settings with no problem', () => {
    const resolved = policyFromSettings(settings());
    expect(resolved.problems).toEqual([]);
    expect(resolved.policy.calendar.timeZone).toBe('America/Chicago');
    expect([...resolved.policy.calendar.businessDays]).toEqual(['mon', 'tue', 'wed', 'thu', 'fri']);
  });

  it('puts the default back for each part that does not fit, and says why', () => {
    const resolved = policyFromSettings(
      settings({
        timeZone: 'Not/AZone',
        businessDays: [],
        openMinute: 1000,
        closeMinute: 900,
        holidays: ['2026-12-25', '2026-13-01'],
        minHours: { urgent: 50, high: 24, normal: 24, low: 24 },
        maxHours: { urgent: 48, high: 48, normal: 48, low: 48 },
      }),
    );
    expect(resolved.policy.calendar.timeZone).toBe('America/Chicago');
    expect(resolved.policy.calendar.businessDays.size).toBe(5);
    expect(resolved.policy.calendar.openMinute).toBe(0);
    expect(resolved.policy.calendar.closeMinute).toBe(1440);
    expect([...resolved.policy.calendar.holidays]).toEqual(['2026-12-25']);
    expect(resolved.policy.targets.urgent).toEqual({ minHours: 4, maxHours: 4 });
    expect(resolved.problems).toHaveLength(5);
  });
});

describe('responseClock', () => {
  const now = new Date('2026-12-14T16:00:00.000Z');

  it('runs only while support owes a reply', () => {
    expect(
      responseClock({ waitingOn: 'customer', responseDueAt: '2026-12-15T00:00:00Z' }, now),
    ).toEqual({
      state: 'not_waiting',
    });
    expect(responseClock({ waitingOn: 'support', responseDueAt: null }, now)).toEqual({
      state: 'not_waiting',
    });
  });

  it('reports time remaining and time overdue', () => {
    expect(
      responseClock({ waitingOn: 'support', responseDueAt: '2026-12-14T19:00:00.000Z' }, now),
    ).toEqual({
      state: 'due',
      dueAt: '2026-12-14T19:00:00.000Z',
      remainingMs: 3 * 3_600_000,
    });
    expect(
      responseClock({ waitingOn: 'support', responseDueAt: '2026-12-14T15:00:00.000Z' }, now),
    ).toEqual({
      state: 'overdue',
      dueAt: '2026-12-14T15:00:00.000Z',
      overdueMs: 3_600_000,
    });
  });
});

describe('businessHoursBetween', () => {
  it('measures a response in business hours', () => {
    const policy: SupportResponsePolicy = DEFAULT_RESPONSE_POLICY;
    expect(
      businessHoursBetween(
        new Date('2026-12-11T16:00:00.000Z'),
        new Date('2026-12-14T16:00:00.000Z'),
        policy,
      ),
    ).toBe(24);
  });
});
