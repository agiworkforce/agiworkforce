import { describe, expect, it } from 'vitest';
import {
  getNextUpgradeTier,
  managedUsageBucketLabel,
  parseManagedUsageSummaryResponse,
  SELF_SERVE_INDIVIDUAL_UPGRADE_LADDER,
  type ManagedUsageSummaryResponse,
} from '@agiworkforce/types';

import {
  blockingUsageWindow,
  createBillingHandoffTracker,
  isBillingHandoffPath,
  describeUsageNotice,
  nearLimitRecovery,
  planQuotaRecovery,
  programStopNotice,
  purchasedCreditsView,
  quotaBlockWindow,
  quotaWarningFromSignal,
  usageLimitNotice,
  usageWarning,
  usageWindowViews,
} from '../src/features/side-panel/usageWindows';

const NOW = Date.parse('2026-09-27T12:00:00.000Z');
const FIVE_HOUR_RESET = '2026-09-27T14:00:00.000Z';
const WEEKLY_RESET = '2026-09-30T12:00:00.000Z';
const PERIOD_RESET = '2026-10-01T00:00:00.000Z';

interface WindowFixture {
  allowance: number;
  used: number;
  remaining: number;
  reset_at: string | null;
}

function creditWindow(allowance: number, used: number, resetAt: string | null): WindowFixture {
  return { allowance, used, remaining: Math.max(0, allowance - used), reset_at: resetAt };
}

function summary(
  overrides: {
    fiveHour?: WindowFixture | null;
    weekly?: WindowFixture;
    monthly?: WindowFixture;
    flagshipWeekly?: WindowFixture | null;
    purchased?: { remaining: number | null; overage_enabled: boolean };
    credits?: false;
    percentages?: { session: number; weekly: number; period: number; flagship?: number };
  } = {},
): ManagedUsageSummaryResponse {
  const percentages = overrides.percentages ?? { session: 12, weekly: 30, period: 20 };
  return parseManagedUsageSummaryResponse({
    plan_tier: 'premium',
    usage_percentage: percentages.period,
    usage_reset_at: PERIOD_RESET,
    has_usage_remaining: true,
    period_start: '2026-09-01T00:00:00.000Z',
    period_end: PERIOD_RESET,
    subscription_status: 'active',
    session_usage_percentage: percentages.session,
    session_reset_at: FIVE_HOUR_RESET,
    weekly_usage_percentage: percentages.weekly,
    weekly_reset_at: WEEKLY_RESET,
    flagship_weekly_usage_percentage: percentages.flagship ?? 0,
    flagship_weekly_reset_at: '2026-10-04T12:00:00.000Z',
    ...(overrides.credits === false
      ? {}
      : {
          credits: {
            five_hour:
              overrides.fiveHour === undefined
                ? creditWindow(50, 6, FIVE_HOUR_RESET)
                : overrides.fiveHour,
            weekly: overrides.weekly ?? creditWindow(500, 150, WEEKLY_RESET),
            monthly: overrides.monthly ?? creditWindow(2_000, 400, PERIOD_RESET),
            flagship_weekly:
              overrides.flagshipWeekly === undefined
                ? creditWindow(100, 10, WEEKLY_RESET)
                : overrides.flagshipWeekly,
            purchased: overrides.purchased ?? { remaining: 1_200, overage_enabled: true },
          },
        }),
  });
}

describe('usage windows as percentages (owner decision 2026-12-02)', () => {
  it('states every window as a share used, flagship after the week, and never in credits', () => {
    const views = usageWindowViews(summary());

    expect(views.map((view) => view.bucket)).toEqual([
      'session',
      'weekly',
      'weeklyFlagship',
      'period',
    ]);
    expect(views.map((view) => view.label)).toEqual(
      views.map((view) => managedUsageBucketLabel(view.bucket)),
    );
    expect(views[0]).toMatchObject({
      detail: '88% left',
      usedPercent: 12,
      resetAt: FIVE_HOUR_RESET,
      exhausted: false,
      reading: { percentRemaining: 88 },
    });
    for (const view of views) {
      expect(view.detail).not.toMatch(/credit/iu);
    }
  });

  it('omits the flagship window for a plan that has none', () => {
    const views = usageWindowViews(summary({ flagshipWeekly: null }));

    expect(views.map((view) => view.bucket)).toEqual(['session', 'weekly', 'period']);
  });

  it('omits a session window when the server states there is no five-hour allowance', () => {
    const views = usageWindowViews(summary({ fiveHour: null }));

    expect(views.map((view) => view.bucket)).toEqual(['weekly', 'weeklyFlagship', 'period']);
    expect(views[0]?.detail).toBe('70% left');
  });

  it('marks a window exhausted when its share is used up', () => {
    const views = usageWindowViews(
      summary({ percentages: { session: 100, weekly: 99, period: 0 } }),
    );

    expect(views.find((view) => view.bucket === 'session')).toMatchObject({
      exhausted: true,
      usedPercent: 100,
    });
    expect(views.find((view) => view.bucket === 'weekly')?.exhausted).toBe(false);
  });

  it('reads a server that sends no credits block at all', () => {
    const views = usageWindowViews(
      summary({
        credits: false,
        percentages: { session: 100, weekly: 64, period: 20, flagship: 5 },
      }),
    );

    expect(views.map((view) => [view.bucket, view.detail, view.exhausted])).toEqual([
      ['session', 'None left', true],
      ['weekly', '36% left', false],
      ['weeklyFlagship', '95% left', false],
      ['period', '80% left', false],
    ]);
    expect(views[0]?.resetAt).toBe(FIVE_HOUR_RESET);
  });
});

describe('purchased credits', () => {
  it('reads the purchased balance from prepaid_credits on a current server', () => {
    const current = parseManagedUsageSummaryResponse({
      ...summary({ credits: false }),
      prepaid_credits: {
        purchased: { remaining: 300, overage_enabled: true },
        bonus: null,
        purchase_expiry: null,
      },
    });
    expect(purchasedCreditsView(current)).toEqual({
      balance: '300 credits',
      overageEnabled: true,
      spendable: true,
    });
  });

  it('shows the balance in credits and says whether it can be spent', () => {
    expect(purchasedCreditsView(summary())).toEqual({
      balance: '1,200 credits',
      overageEnabled: true,
      spendable: true,
    });
    expect(
      purchasedCreditsView(summary({ purchased: { remaining: 1_200, overage_enabled: false } })),
    ).toMatchObject({ overageEnabled: false, spendable: false });
    expect(
      purchasedCreditsView(summary({ purchased: { remaining: 0, overage_enabled: true } })),
    ).toMatchObject({ balance: '0 credits', spendable: false });
  });

  it('counts given credits as spendable without the switch', () => {
    const given = (remaining: number) =>
      purchasedCreditsView(
        parseManagedUsageSummaryResponse({
          ...summary({ credits: false }),
          prepaid_credits: {
            purchased: { remaining: 0, overage_enabled: false },
            bonus: { remaining, next_expiry_at: null },
            purchase_expiry: null,
          },
        }),
      );
    expect(given(500)).toMatchObject({ balance: '0 credits', spendable: true });
    expect(given(0)).toMatchObject({ spendable: false });
  });

  it('says nothing is known rather than zero when the balance could not be read', () => {
    expect(
      purchasedCreditsView(summary({ purchased: { remaining: null, overage_enabled: true } })),
    ).toEqual({ balance: null, overageEnabled: true, spendable: false });
  });

  it('claims no purchased balance when the server states no credits', () => {
    expect(purchasedCreditsView(summary({ credits: false }))).toBeNull();
  });
});

describe('the limit that stops a send', () => {
  const exhaustedSessionAndWeek = () =>
    usageWindowViews(
      summary({ percentages: { session: 100, weekly: 100, period: 20, flagship: 100 } }),
    );

  it('binds on the exhausted window that reopens last, never the flagship share', () => {
    expect(blockingUsageWindow(exhaustedSessionAndWeek())?.bucket).toBe('weekly');
    expect(blockingUsageWindow(usageWindowViews(summary()))).toBeNull();
  });

  it('says which allowance was used and when it resets, with no credit figure', () => {
    const [session] = usageWindowViews(
      summary({ percentages: { session: 100, weekly: 30, period: 20 } }),
    );
    const notice = usageLimitNotice(session!, 'premium', NOW);

    expect(notice).toMatchObject({ bucket: 'session', severity: 'critical' });
    const text = describeUsageNotice(notice!);
    expect(text).toMatch(/Resets in 2 hours\.$/);
    expect(text).not.toMatch(/credit/iu);
  });

  it('tells a Free account it reached the Free limit, with no credit figure', () => {
    const [session] = usageWindowViews(
      summary({ percentages: { session: 100, weekly: 30, period: 20 } }),
    );

    expect(describeUsageNotice(usageLimitNotice(session!, 'free', NOW)!)).toBe(
      "You've reached the Free limit for now. Resets in 2 hours.",
    );
  });

  it('points a plan-limit code at the window it names, else at the binding window', () => {
    const views = exhaustedSessionAndWeek();

    expect(quotaBlockWindow(views, 'rolling_five_hour_limit_reached')?.bucket).toBe('session');
    expect(quotaBlockWindow(views, 'flagship_weekly_limit_reached')?.bucket).toBe('weeklyFlagship');
    expect(quotaBlockWindow(views, 'monthly_credit_limit_reached')?.bucket).toBe('period');
    expect(quotaBlockWindow(views, 'free_trial_token_budget_reached')?.bucket).toBe('weekly');
  });
});

describe('usage warnings before a limit', () => {
  it('warns from the percentages once a window runs low, with no credit figure', () => {
    const warning = usageWarning(
      usageWindowViews(summary({ percentages: { session: 80, weekly: 30, period: 20 } })),
      'premium',
      NOW,
    );

    expect(warning).toMatchObject({ bucket: 'session', severity: 'warning' });
    const text = describeUsageNotice(warning!);
    expect(text).toMatch(/80%/);
    expect(text).not.toMatch(/credit/iu);
    expect(usageWarning(usageWindowViews(summary()), 'premium', NOW)).toBeNull();
  });

  it('turns the gateway quota header into a warning on the window it names', () => {
    const views = usageWindowViews(summary());

    const weekly = quotaWarningFromSignal(
      views,
      { scope: 'rolling_weekly', usedPercent: 92 },
      'premium',
      NOW,
    );
    expect(weekly).toMatchObject({ bucket: 'weekly', severity: 'critical' });
    const text = describeUsageNotice(weekly!);
    expect(text).toMatch(/92%/);
    expect(text).not.toMatch(/credit/iu);

    expect(
      quotaWarningFromSignal(views, { scope: 'billing_period', usedPercent: 80 }, 'premium', NOW),
    ).toMatchObject({ bucket: 'period', severity: 'warning' });
    expect(
      quotaWarningFromSignal(
        views,
        { scope: 'rolling_five_hour', usedPercent: 50 },
        'premium',
        NOW,
      ),
    ).toBeNull();
  });
});

describe('limit recovery by plan', () => {
  it('sends individual self-serve plans to buy credits', () => {
    for (const plan of SELF_SERVE_INDIVIDUAL_UPGRADE_LADDER) {
      expect(planQuotaRecovery(plan), plan).toEqual({
        action: 'top_up',
        href: '/settings/billing',
      });
    }
  });

  it('sends Free to plans, and a plan with no self-serve step to its usage', () => {
    expect(getNextUpgradeTier('free')).not.toBeNull();
    expect(planQuotaRecovery('free')).toEqual({
      action: 'upgrade',
      href: '/upgrade?from=chrome-extension',
    });
    for (const plan of ['team', 'enterprise']) {
      expect(getNextUpgradeTier(plan), plan).toBeNull();
      expect(planQuotaRecovery(plan), plan).toEqual({
        action: 'view_usage',
        href: '/settings/usage',
      });
    }
  });
});

describe('the near-limit notice before sales open', () => {
  it('offers View usage where the exhausted state would offer a top-up', () => {
    for (const plan of ['premium', 'max', 'ultra']) {
      expect(planQuotaRecovery(plan), plan).toMatchObject({ action: 'top_up' });
      expect(nearLimitRecovery(plan), plan).toEqual({
        action: 'view_usage',
        href: '/settings/usage',
      });
    }
  });

  it('leaves every other recovery as it was', () => {
    expect(nearLimitRecovery('free')).toEqual(planQuotaRecovery('free'));
    expect(nearLimitRecovery('enterprise')).toEqual(planQuotaRecovery('enterprise'));
  });
});

describe('billing hand-off', () => {
  it('knows the AGI web pages where a plan or balance changes, with or without a query', () => {
    expect(isBillingHandoffPath('/upgrade?from=chrome-extension')).toBe(true);
    expect(isBillingHandoffPath('/upgrade/max')).toBe(true);
    expect(isBillingHandoffPath('/settings/billing?from=chrome-extension')).toBe(true);
    expect(isBillingHandoffPath('/settings/usage')).toBe(true);
    expect(isBillingHandoffPath('/pricing')).toBe(true);
    expect(isBillingHandoffPath('/chat/abc')).toBe(false);
    expect(isBillingHandoffPath('/upgrades-are-not-billing')).toBe(false);
    expect(isBillingHandoffPath('/settings/skills')).toBe(false);
  });

  it('asks for one immediate re-read per billing page the panel opened', () => {
    const handoff = createBillingHandoffTracker();
    expect(handoff.take()).toBe(false);
    handoff.note('/chat/abc');
    expect(handoff.take()).toBe(false);
    handoff.note('/upgrade?from=chrome-extension');
    expect(handoff.take()).toBe(true);
    expect(handoff.take()).toBe(false);
  });
});

describe('Free program stop', () => {
  const base = parseManagedUsageSummaryResponse({
    plan_tier: 'free',
    usage_percentage: 0,
    usage_reset_at: null,
    has_usage_remaining: false,
    period_start: null,
    period_end: null,
    subscription_status: 'none',
    session_usage_percentage: 10,
    session_reset_at: null,
    weekly_usage_percentage: 5,
    weekly_reset_at: null,
    flagship_weekly_usage_percentage: 0,
    flagship_weekly_reset_at: null,
  });

  it('shows the stop in the server words with its reset, never as the reader own limit', () => {
    const message =
      "Free cloud usage has reached today's shared limit and is paused until Dec 14, 2026, 00:00 UTC. Upgrade to keep going.";
    expect(
      programStopNotice({
        ...base,
        program_stop: {
          reason: 'public_budget_exhausted',
          message,
          resets_at: '2026-12-14T00:00:00.000Z',
        },
      }),
    ).toEqual({ message, resetAt: '2026-12-14T00:00:00.000Z' });
    // No window is exhausted, so the window notice has nothing to say about this stop.
    expect(blockingUsageWindow(usageWindowViews(base))).toBeNull();
  });

  it('answers nothing when there is no stop', () => {
    expect(programStopNotice(base)).toBeNull();
  });
});
