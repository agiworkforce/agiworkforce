import { describe, expect, it } from 'vitest';
import { resolveGrantedPlanPeriod, resolveManagedUsagePeriod } from './managed-usage-period';

describe('resolveManagedUsagePeriod', () => {
  it('keeps a monthly Stripe period unchanged', () => {
    const periodStart = new Date('2026-07-18T12:00:00.000Z');
    const periodEnd = new Date('2026-08-18T12:00:00.000Z');

    expect(
      resolveManagedUsagePeriod({
        subscriptionPeriodStart: periodStart,
        subscriptionPeriodEnd: periodEnd,
        referenceAt: new Date('2026-08-01T00:00:00.000Z'),
      }),
    ).toEqual({ periodStart, periodEnd });
  });

  it('returns the current monthly allowance window inside an annual Stripe period', () => {
    expect(
      resolveManagedUsagePeriod({
        subscriptionPeriodStart: new Date('2026-01-18T12:00:00.000Z'),
        subscriptionPeriodEnd: new Date('2027-01-18T12:00:00.000Z'),
        referenceAt: new Date('2026-07-25T00:00:00.000Z'),
      }),
    ).toEqual({
      periodStart: new Date('2026-07-18T12:00:00.000Z'),
      periodEnd: new Date('2026-08-18T12:00:00.000Z'),
    });
  });

  it('preserves the subscription anchor across short calendar months', () => {
    expect(
      resolveManagedUsagePeriod({
        subscriptionPeriodStart: new Date('2026-01-31T12:00:00.000Z'),
        subscriptionPeriodEnd: new Date('2027-01-31T12:00:00.000Z'),
        referenceAt: new Date('2026-03-15T00:00:00.000Z'),
      }),
    ).toEqual({
      periodStart: new Date('2026-02-28T12:00:00.000Z'),
      periodEnd: new Date('2026-03-31T12:00:00.000Z'),
    });
  });

  it('starts a new allowance window at the exact monthly boundary', () => {
    expect(
      resolveManagedUsagePeriod({
        subscriptionPeriodStart: new Date('2026-01-18T12:00:00.000Z'),
        subscriptionPeriodEnd: new Date('2027-01-18T12:00:00.000Z'),
        referenceAt: new Date('2026-08-18T12:00:00.000Z'),
      }),
    ).toEqual({
      periodStart: new Date('2026-08-18T12:00:00.000Z'),
      periodEnd: new Date('2026-09-18T12:00:00.000Z'),
    });
  });

  it('rejects invalid or reversed subscription periods', () => {
    expect(() =>
      resolveManagedUsagePeriod({
        subscriptionPeriodStart: new Date('invalid'),
        subscriptionPeriodEnd: new Date('2027-01-18T12:00:00.000Z'),
        referenceAt: new Date('2026-08-18T12:00:00.000Z'),
      }),
    ).toThrow('Invalid managed usage subscription period');

    expect(() =>
      resolveManagedUsagePeriod({
        subscriptionPeriodStart: new Date('2027-01-18T12:00:00.000Z'),
        subscriptionPeriodEnd: new Date('2026-01-18T12:00:00.000Z'),
        referenceAt: new Date('2026-08-18T12:00:00.000Z'),
      }),
    ).toThrow('Invalid managed usage subscription period');
  });
});

describe('resolveGrantedPlanPeriod', () => {
  const start = new Date('2026-10-19T00:00:00.000Z');

  it('rolls a lapsed grant into the month that holds the reference', () => {
    expect(
      resolveGrantedPlanPeriod({
        periodStart: start,
        referenceAt: new Date('2026-11-24T10:00:00.000Z'),
      }),
    ).toEqual({
      periodStart: new Date('2026-11-19T00:00:00.000Z'),
      periodEnd: new Date('2026-12-19T00:00:00.000Z'),
    });
  });

  it('starts the next month exactly on the boundary and not a moment before', () => {
    expect(
      resolveGrantedPlanPeriod({
        periodStart: start,
        referenceAt: new Date('2026-11-19T00:00:00.000Z'),
      }).periodStart,
    ).toEqual(new Date('2026-11-19T00:00:00.000Z'));
    expect(
      resolveGrantedPlanPeriod({
        periodStart: start,
        referenceAt: new Date('2026-11-18T23:59:59.999Z'),
      }),
    ).toEqual({
      periodStart: new Date('2026-10-19T00:00:00.000Z'),
      periodEnd: new Date('2026-11-19T00:00:00.000Z'),
    });
  });

  it('gives the first month to a reference before the grant started', () => {
    expect(
      resolveGrantedPlanPeriod({
        periodStart: start,
        referenceAt: new Date('2026-09-01T00:00:00.000Z'),
      }),
    ).toEqual({
      periodStart: new Date('2026-10-19T00:00:00.000Z'),
      periodEnd: new Date('2026-11-19T00:00:00.000Z'),
    });
  });

  it('rolls a grant that lapsed several months ago, across a year end', () => {
    expect(
      resolveGrantedPlanPeriod({
        periodStart: new Date('2026-02-10T08:30:00.000Z'),
        referenceAt: new Date('2027-01-09T00:00:00.000Z'),
      }),
    ).toEqual({
      periodStart: new Date('2026-12-10T08:30:00.000Z'),
      periodEnd: new Date('2027-01-10T08:30:00.000Z'),
    });
  });

  it('keeps the grant day across short months when the grant was made on the 31st', () => {
    const granted = new Date('2026-01-31T12:00:00.000Z');
    expect(
      resolveGrantedPlanPeriod({
        periodStart: granted,
        referenceAt: new Date('2026-03-01T00:00:00.000Z'),
      }),
    ).toEqual({
      periodStart: new Date('2026-02-28T12:00:00.000Z'),
      periodEnd: new Date('2026-03-31T12:00:00.000Z'),
    });
    expect(
      resolveGrantedPlanPeriod({
        periodStart: granted,
        referenceAt: new Date('2026-04-30T12:00:00.000Z'),
      }),
    ).toEqual({
      periodStart: new Date('2026-04-30T12:00:00.000Z'),
      periodEnd: new Date('2026-05-31T12:00:00.000Z'),
    });
  });

  it('hands one month to the next with no gap and no overlap', () => {
    const granted = new Date('2026-01-31T12:00:00.000Z');
    let reference = new Date('2026-01-31T12:00:00.000Z');
    let previousEnd: Date | null = null;
    for (let step = 0; step < 14; step += 1) {
      const period = resolveGrantedPlanPeriod({ periodStart: granted, referenceAt: reference });
      expect(period.periodStart.getTime()).toBeLessThanOrEqual(reference.getTime());
      expect(period.periodEnd.getTime()).toBeGreaterThan(reference.getTime());
      if (previousEnd) expect(period.periodStart).toEqual(previousEnd);
      previousEnd = period.periodEnd;
      reference = period.periodEnd;
    }
  });

  it('uses the UTC calendar month when the grant has no start date', () => {
    expect(
      resolveGrantedPlanPeriod({
        periodStart: null,
        referenceAt: new Date('2026-11-24T10:00:00.000Z'),
      }),
    ).toEqual({
      periodStart: new Date('2026-11-01T00:00:00.000Z'),
      periodEnd: new Date('2026-12-01T00:00:00.000Z'),
    });
    expect(
      resolveGrantedPlanPeriod({
        periodStart: new Date('invalid'),
        referenceAt: new Date('2026-12-31T23:59:59.000Z'),
      }),
    ).toEqual({
      periodStart: new Date('2026-12-01T00:00:00.000Z'),
      periodEnd: new Date('2027-01-01T00:00:00.000Z'),
    });
  });

  it('answers the same dates for the same reference and always a window the usage ledger accepts', () => {
    const input = { periodStart: start, referenceAt: new Date('2026-11-24T10:00:00.000Z') };
    const first = resolveGrantedPlanPeriod(input);
    expect(resolveGrantedPlanPeriod(input)).toEqual(first);
    expect(
      resolveManagedUsagePeriod({
        subscriptionPeriodStart: first.periodStart,
        subscriptionPeriodEnd: first.periodEnd,
        referenceAt: input.referenceAt,
      }),
    ).toEqual(first);
  });
});
