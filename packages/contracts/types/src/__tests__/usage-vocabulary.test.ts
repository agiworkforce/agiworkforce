import { describe, expect, it } from 'vitest';
import {
  MANAGED_USAGE_BUCKET_COPY,
  MANAGED_USAGE_BUCKET_ORDER,
  USAGE_WARNING_DISMISSAL_FALLBACK_MS,
  dismissUsageWarning,
  formatCreditWindowUsage,
  formatPlanCreditAllowanceLine,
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
  it('says a used-up window now draws on extra usage when extra usage is on', () => {
    const warning = selectUsageWarning(
      [{ bucket: 'session', percentRemaining: 0, allowanceCredits: 50, usedCredits: 50 }],
      Date.now(),
      { planTier: 'pro', extraUsageCredits: 999.7994 },
    );
    expect(warning).toMatchObject({
      severity: 'warning',
      headline: 'You have used your 50 credits for this 5-hour window',
      note: 'Now using extra usage · 999.8 credits left',
    });
  });

  it('keeps the limit warning when extra usage has nothing left', () => {
    const warning = selectUsageWarning(
      [{ bucket: 'session', percentRemaining: 0, allowanceCredits: 50, usedCredits: 50 }],
      Date.now(),
      { planTier: 'pro', extraUsageCredits: 0 },
    );
    expect(warning).toMatchObject({
      severity: 'critical',
      headline: 'You have used your 50 credits for this 5-hour window',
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
    expect(warning?.headline).toBe("You've used 75% of your weekly limit");
    expect(warning?.severity).toBe('warning');
  });

  it('picks the BINDING limit, not the first one over the line', () => {
    const warning = selectUsageWarning([
      { bucket: 'weekly', percentRemaining: 20 },
      { bucket: 'session', percentRemaining: 5 },
    ]);
    expect(warning?.bucket).toBe('session');
    expect(warning?.headline).toBe("You've used 95% of your current session limit");
  });

  it('escalates when running out is imminent', () => {
    expect(selectUsageWarning([{ bucket: 'weekly', percentRemaining: 8 }])?.severity).toBe(
      'critical',
    );
  });

  it('reads correctly at zero rather than saying 100%', () => {
    const warning = selectUsageWarning([{ bucket: 'period', percentRemaining: 0 }]);
    expect(warning?.headline).toBe("You've used all of your limit for this billing period");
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
      "You've used all of your weekly limit",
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

  it('never names a bucket in prose using its meter label', () => {
    for (const bucket of MANAGED_USAGE_BUCKET_ORDER) {
      const warning = selectUsageWarning([{ bucket, percentRemaining: 10 }]);
      expect(warning?.headline).not.toContain(MANAGED_USAGE_BUCKET_COPY[bucket].label);
    }
  });
});

describe('usage copy stated in credits', () => {
  it('names the amount and the window rather than a share', () => {
    const warning = selectUsageWarning([
      { bucket: 'session', percentRemaining: 8, allowanceCredits: 25, usedCredits: 23 },
    ]);
    expect(warning?.headline).toBe('You have used 23 of your 25 credits for this 5-hour window');
    expect(warning?.headline).not.toContain('%');
    expect(warning?.headline).not.toContain('$');
  });

  it('drops the "of" clause once the window is spent', () => {
    const warning = selectUsageWarning([
      { bucket: 'session', percentRemaining: 0, allowanceCredits: 25, usedCredits: 25 },
    ]);
    expect(warning?.headline).toBe('You have used your 25 credits for this 5-hour window');
  });

  it('falls back to the share wording when the server names no allowance', () => {
    const warning = selectUsageWarning([{ bucket: 'session', percentRemaining: 8 }]);
    expect(warning?.headline).toBe("You've used 92% of your current session limit");
  });

  it('keeps a fractional credit visible in a bar label', () => {
    expect(formatCreditWindowUsage(1.25, 3.75)).toBe('Used 1.3 of 3.8 credits · 2.5 left');
  });

  it('states a plan allowance across all three windows', () => {
    expect(formatPlanCreditAllowanceLine('Pro', { monthly: 500, weekly: 125, fiveHour: 25 })).toBe(
      'Pro · 500 credits/month · 125 credits/week · 25 credits per 5 hours',
    );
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
          allowanceCredits: 2,
          usedCredits: 2,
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
    const warning = selectUsageWarning(
      [{ bucket: 'weekly', percentRemaining: 20, allowanceCredits: 10, usedCredits: 8 }],
      NOW,
      { planTier: 'free' },
    );

    expect(warning?.headline).toBe("You're close to the Free limit for now");
  });

  it('keeps stating paid limits in credits', () => {
    const warning = selectUsageWarning(
      [{ bucket: 'session', percentRemaining: 0, allowanceCredits: 25, usedCredits: 25 }],
      NOW,
      { planTier: 'pro' },
    );

    expect(warning?.headline).toBe('You have used your 25 credits for this 5-hour window');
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
