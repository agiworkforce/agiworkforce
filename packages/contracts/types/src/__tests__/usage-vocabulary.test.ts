import { describe, expect, it } from 'vitest';
import {
  MANAGED_USAGE_BUCKET_COPY,
  MANAGED_USAGE_BUCKET_ORDER,
  USAGE_WARNING_DISMISSAL_FALLBACK_MS,
  dismissUsageWarning,
  formatUsageRemaining,
  formatUsageResetIn,
  isUsageWarningDismissed,
  managedUsageBucketLabel,
  parseUsageWarningDismissals,
  selectUsageWarning,
  usageWarningLevel,
} from '../usage-vocabulary';

describe('managed usage vocabulary', () => {
  it('covers every bucket in the presentation order', () => {
    expect([...MANAGED_USAGE_BUCKET_ORDER].sort()).toEqual(
      Object.keys(MANAGED_USAGE_BUCKET_COPY).sort(),
    );
  });

  it('names buckets by what they govern, not how they are computed', () => {
    for (const bucket of MANAGED_USAGE_BUCKET_ORDER) {
      expect(managedUsageBucketLabel(bucket)).not.toMatch(/rolling/i);
    }
  });

  it('orders narrowest window first, so the binding limit reads first', () => {
    expect(MANAGED_USAGE_BUCKET_ORDER[0]).toBe('session');
    expect(MANAGED_USAGE_BUCKET_ORDER[MANAGED_USAGE_BUCKET_ORDER.length - 1]).toBe('period');
  });
});

describe('formatUsageResetIn', () => {
  const now = Date.UTC(2026, 7, 5, 12, 0, 0);

  it('says nothing when there is nothing meaningful to say', () => {
    expect(formatUsageResetIn(null, now)).toBeNull();
    expect(formatUsageResetIn(undefined, now)).toBeNull();
    expect(formatUsageResetIn('not-a-date', now)).toBeNull();
  });

  it('returns null for an elapsed reset rather than a negative countdown', () => {
    expect(formatUsageResetIn(new Date(now - 2 * 60 * 60_000), now)).toBeNull();
  });

  it('uses minutes under an hour', () => {
    expect(formatUsageResetIn(new Date(now + 25 * 60_000), now)).toBe('Resets in 25 min');
  });

  it('uses hours under a day, singular at one', () => {
    expect(formatUsageResetIn(new Date(now + 3 * 60 * 60_000), now)).toBe('Resets in 3 hours');
    expect(formatUsageResetIn(new Date(now + 60 * 60_000), now)).toBe('Resets in 1 hour');
  });

  it('uses days beyond that, rather than false precision on a long window', () => {
    expect(formatUsageResetIn(new Date(now + 3 * 24 * 60 * 60_000), now)).toBe('Resets in 3 days');
  });

  it('accepts an ISO string, a Date and an epoch number alike', () => {
    const target = new Date(now + 2 * 60 * 60_000);
    expect(formatUsageResetIn(target.toISOString(), now)).toBe('Resets in 2 hours');
    expect(formatUsageResetIn(target, now)).toBe('Resets in 2 hours');
    expect(formatUsageResetIn(target.getTime(), now)).toBe('Resets in 2 hours');
  });
});

describe('formatUsageRemaining', () => {
  it('always states REMAINING, never used', () => {
    expect(formatUsageRemaining(12)).toBe('12% left');
  });

  it('clamps out-of-range input instead of printing it', () => {
    expect(formatUsageRemaining(140)).toBe('100% left');
    expect(formatUsageRemaining(-5)).toBe('None left');
  });

  it('says None left rather than 0% left', () => {
    expect(formatUsageRemaining(0)).toBe('None left');
  });
});

describe('selectUsageWarning', () => {
  it('never says 100% used or reached while any of the window is left', () => {
    const almost = selectUsageWarning([{ bucket: 'session', percentRemaining: 0.1 }]);
    expect(almost?.headline).toBe('99% used this session');
    const spent = selectUsageWarning([{ bucket: 'session', percentRemaining: 0 }]);
    expect(spent?.headline).toBe("You've reached your limit for now");
  });

  it('says a used-up window now draws on extra usage when extra usage is on', () => {
    const warning = selectUsageWarning([{ bucket: 'session', percentRemaining: 0 }], Date.now(), {
      planTier: 'premium',
      extraUsageCredits: 999.7994,
    });
    expect(warning).toMatchObject({
      severity: 'warning',
      headline: "You've reached your limit for now",
      note: 'Now using extra usage, 999.8 credits left',
    });
  });

  it('keeps the limit warning when extra usage has nothing left', () => {
    const warning = selectUsageWarning([{ bucket: 'session', percentRemaining: 0 }], Date.now(), {
      planTier: 'premium',
      extraUsageCredits: 0,
    });
    expect(warning).toMatchObject({
      severity: 'critical',
      headline: "You've reached your limit for now",
    });
    expect(warning?.note).toBeUndefined();
  });

  const AT = '2026-08-05T12:00:00.000Z';
  const NOW = Date.parse('2026-08-05T09:00:00.000Z');

  it('stays silent while there is plenty left', () => {
    expect(
      selectUsageWarning([
        { bucket: 'session', percentRemaining: 80 },
        { bucket: 'weekly', percentRemaining: 60 },
      ]),
    ).toBeNull();
  });

  it('warns at the reference threshold of 75% used', () => {
    const warning = selectUsageWarning([{ bucket: 'weekly', percentRemaining: 25 }]);
    expect(warning?.headline).toBe('75% used this week');
    expect(warning?.severity).toBe('warning');
  });

  it('picks the BINDING limit, not the first one over the line', () => {
    const warning = selectUsageWarning([
      { bucket: 'weekly', percentRemaining: 20 },
      { bucket: 'session', percentRemaining: 5 },
    ]);
    expect(warning?.bucket).toBe('session');
    expect(warning?.headline).toBe('95% used this session');
  });

  it('escalates when running out is imminent', () => {
    expect(selectUsageWarning([{ bucket: 'weekly', percentRemaining: 8 }])?.severity).toBe(
      'critical',
    );
  });

  it('reads correctly at zero rather than saying 100%', () => {
    const warning = selectUsageWarning([{ bucket: 'period', percentRemaining: 0 }]);
    expect(warning?.headline).toBe('Billing period limit reached');
  });

  it('breaks ties toward the narrowest window, so the message does not flicker', () => {
    const warning = selectUsageWarning([
      { bucket: 'period', percentRemaining: 10 },
      { bucket: 'session', percentRemaining: 10 },
    ]);
    expect(warning?.bucket).toBe('session');
  });

  it('clamps a nonsensical server number instead of inverting the copy', () => {
    expect(selectUsageWarning([{ bucket: 'weekly', percentRemaining: -20 }])?.headline).toBe(
      'Weekly limit reached',
    );
    expect(selectUsageWarning([{ bucket: 'weekly', percentRemaining: 140 }])).toBeNull();
  });

  it('ignores a bucket with no usable number', () => {
    expect(
      selectUsageWarning([
        { bucket: 'session', percentRemaining: Number.NaN },
        { bucket: 'weekly', percentRemaining: 90 },
      ]),
    ).toBeNull();
  });

  it('carries the reset line only when the server supplied an instant', () => {
    expect(
      selectUsageWarning([{ bucket: 'weekly', percentRemaining: 10, resetAt: AT }], NOW)
        ?.resetLabel,
    ).toBe('Resets in 3 hours');
    expect(selectUsageWarning([{ bucket: 'weekly', percentRemaining: 10 }])?.resetLabel).toBeNull();
  });

  it('leads every bucket headline with the share used, never credits', () => {
    for (const bucket of MANAGED_USAGE_BUCKET_ORDER) {
      const headline = selectUsageWarning([{ bucket, percentRemaining: 1 }])?.headline ?? '';
      expect(headline).toMatch(/^99% /);
      expect(headline).not.toContain('{percent}');
      expect(headline).not.toMatch(/credit/i);
    }
    expect(selectUsageWarning([{ bucket: 'weeklyFlagship', percentRemaining: 25 }])?.headline).toBe(
      '75% of proprietary share used',
    );
  });

  it('never names a bucket in prose using its meter label', () => {
    for (const bucket of MANAGED_USAGE_BUCKET_ORDER) {
      const warning = selectUsageWarning([{ bucket, percentRemaining: 10 }]);
      expect(warning?.headline).not.toContain(MANAGED_USAGE_BUCKET_COPY[bucket].label);
    }
  });
});

describe('usage copy for a plan (owner decision 2026-12-02)', () => {
  it('states a plan limit as a share, never in credits', () => {
    const warning = selectUsageWarning([{ bucket: 'session', percentRemaining: 8 }]);
    expect(warning?.headline).toBe('92% used this session');
    expect(warning?.headline).not.toMatch(/credit|\$/);
  });

  it('says the window is used up without an amount', () => {
    const warning = selectUsageWarning([{ bucket: 'session', percentRemaining: 0 }]);
    expect(warning?.headline).toBe("You've reached your limit for now");
  });
});

describe('usage warnings on the Free plan', () => {
  const NOW = Date.parse('2026-08-05T09:00:00.000Z');
  const RESET = '2026-08-05T13:59:00.000Z';

  it('says the Free limit is reached, with the reset, and no credit figure', () => {
    const warning = selectUsageWarning(
      [
        {
          bucket: 'session',
          percentRemaining: 0,
          resetAt: RESET,
        },
      ],
      NOW,
      { planTier: 'free' },
    );

    expect(warning?.headline).toBe("You've reached the Free limit for now");
    expect(warning?.resetLabel).toBe('Resets in 4 hr 59 min');
    expect(`${warning?.headline} ${warning?.resetLabel}`).not.toMatch(/credit|%|\b2\b/);
  });

  it('says the Free limit is near without a share or an amount', () => {
    const warning = selectUsageWarning([{ bucket: 'weekly', percentRemaining: 20 }], NOW, {
      planTier: 'free',
    });

    expect(warning?.headline).toBe("You're close to the Free limit for now");
  });

  it('states a reached paid limit without a credit figure', () => {
    const warning = selectUsageWarning([{ bucket: 'session', percentRemaining: 0 }], NOW, {
      planTier: 'premium',
    });

    expect(warning?.headline).toBe("You've reached your limit for now");
  });
});

describe('usage warning dismissals', () => {
  const now = Date.UTC(2026, 10, 28, 12, 0, 0);
  const resetAt = new Date(now + 3 * 24 * 60 * 60_000).toISOString();
  const warnAt = (percentRemaining: number) => ({
    readings: [{ bucket: 'weekly' as const, percentRemaining, resetAt }],
    warning: selectUsageWarning([{ bucket: 'weekly', percentRemaining, resetAt }], now)!,
  });

  it('keeps a dismissed warning hidden until its window resets', () => {
    const { readings, warning } = warnAt(20);
    const dismissals = dismissUsageWarning({}, warning, readings, now);

    expect(isUsageWarningDismissed(dismissals, warning, now + 60_000)).toBe(true);
    expect(isUsageWarningDismissed(dismissals, warning, new Date(resetAt).getTime() + 1)).toBe(
      false,
    );
  });

  it('shows the warning again when usage crosses the next threshold', () => {
    const first = warnAt(20);
    const dismissals = dismissUsageWarning({}, first.warning, first.readings, now);

    const critical = warnAt(8).warning;
    const exhausted = warnAt(0).warning;
    expect([first.warning, critical, exhausted].map(usageWarningLevel)).toEqual([0, 1, 2]);
    expect(isUsageWarningDismissed(dismissals, first.warning, now)).toBe(true);
    expect(isUsageWarningDismissed(dismissals, critical, now)).toBe(false);
    expect(isUsageWarningDismissed(dismissals, exhausted, now)).toBe(false);
  });

  it('keeps one bucket dismissed without hiding another', () => {
    const { readings, warning } = warnAt(20);
    const dismissals = dismissUsageWarning({}, warning, readings, now);
    const session = selectUsageWarning([{ bucket: 'session', percentRemaining: 20 }], now)!;

    expect(isUsageWarningDismissed(dismissals, session, now)).toBe(false);
  });

  it('falls back to a day when the window has no known reset', () => {
    const warning = selectUsageWarning([{ bucket: 'weekly', percentRemaining: 20 }], now)!;
    const dismissals = dismissUsageWarning({}, warning, [], now);

    expect(dismissals.weekly?.until).toBe(now + USAGE_WARNING_DISMISSAL_FALLBACK_MS);
  });

  it('drops expired or malformed stored entries', () => {
    expect(
      parseUsageWarningDismissals(
        {
          weekly: { level: 1, until: now + 1000 },
          session: { level: 1, until: now - 1 },
          period: { level: 7, until: now + 1000 },
          weeklyFlagship: 'x',
        },
        now,
      ),
    ).toEqual({ weekly: { level: 1, until: now + 1000 } });
    expect(parseUsageWarningDismissals(null, now)).toEqual({});
    expect(parseUsageWarningDismissals('x', now)).toEqual({});
  });
});

describe('formatPlanShare', () => {
  it('states a plan share as a part of the week, never in credits', async () => {
    const { formatPlanShare } = await import('../usage-vocabulary');
    expect(formatPlanShare(3)).toBe('About 3% of this week');
    expect(formatPlanShare(3.9)).toBe('About 3% of this week');
    expect(formatPlanShare(0)).toBe('Under 1% of this week');
    expect(formatPlanShare(null)).toBe('Uses your plan');
    expect(formatPlanShare(undefined)).toBe('Uses your plan');
  });
});
