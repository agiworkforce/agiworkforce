jest.mock('@/services/api', () => ({ api: {} }));

import { enforcesUsageWindow, tightestUsageWindow, type UsageSnapshot } from '@/services/usage';

function snapshot(overrides: Partial<UsageSnapshot>): UsageSnapshot {
  return {
    planTier: 'premium',
    usagePercentage: 20,
    usageResetAt: '2026-12-01T00:00:00Z',
    hasUsageRemaining: true,
    periodStart: null,
    periodEnd: null,
    subscriptionStatus: 'active',
    sessionUsagePercentage: 0,
    sessionResetAt: null,
    weeklyUsagePercentage: 0,
    weeklyResetAt: null,
    flagshipWeeklyUsagePercentage: 0,
    flagshipWeeklyResetAt: null,
    prepaidCredits: null,
    limitPromotions: null,
    nextRequestInCredits: false,
    usageWindows: null,
    ...overrides,
  };
}

describe('tightestUsageWindow', () => {
  it('names the five-hour session when it has less left than the week', () => {
    expect(
      tightestUsageWindow(
        snapshot({
          sessionUsagePercentage: 90,
          sessionResetAt: '2026-11-12T10:00:00Z',
          weeklyUsagePercentage: 30,
          weeklyResetAt: '2026-11-16T00:00:00Z',
        }),
      ),
    ).toBe('Current session 10%');
  });

  it('names the week when it is the tighter window', () => {
    expect(
      tightestUsageWindow(
        snapshot({
          sessionUsagePercentage: 10,
          sessionResetAt: '2026-11-12T10:00:00Z',
          weeklyUsagePercentage: 65,
          weeklyResetAt: '2026-11-16T00:00:00Z',
        }),
      ),
    ).toBe('This week 35%');
  });

  it('falls back to the billing period and says nothing without any window', () => {
    expect(tightestUsageWindow(snapshot({ usagePercentage: 40 }))).toBe('This billing period 60%');
    expect(tightestUsageWindow(snapshot({ usageResetAt: null }))).toBeNull();
  });

  it('counts a weekly limit the plan enforces even after a week with no use', () => {
    const quietWeek = snapshot({
      usageWindows: ['session', 'weekly'],
      weeklyUsagePercentage: 0,
      weeklyResetAt: null,
      sessionUsagePercentage: 30,
      sessionResetAt: null,
    });
    expect(enforcesUsageWindow(quietWeek, 'weekly')).toBe(true);
    expect(enforcesUsageWindow(quietWeek, 'weeklyFlagship')).toBe(false);
    expect(tightestUsageWindow(quietWeek)).toBe('Current session 70%');
  });

  it('shows no window the plan does not list, whatever reset time arrives', () => {
    const free = snapshot({ usageWindows: [], weeklyResetAt: '2026-11-16T00:00:00Z' });
    expect(enforcesUsageWindow(free, 'weekly')).toBe(false);
  });

  it('shows a window with almost nothing left as 1%, and 0% only once it is used up', () => {
    const almost = snapshot({ usageWindows: ['session'], sessionUsagePercentage: 99.9 });
    expect(tightestUsageWindow(almost)).toBe('Current session 1%');
    const spent = snapshot({ usageWindows: ['session'], sessionUsagePercentage: 100 });
    expect(tightestUsageWindow(spent)).toBe('Current session 0%');
  });
});
