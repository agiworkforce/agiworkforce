import {
  usageLimitLine,
  usageResumesAt,
  usageWarningFromSnapshot,
} from '@/src/features/chat/components/UsageLimitBanner';
import type { UsageSnapshot } from '@/services/usage';

function snapshot(planTier: string): UsageSnapshot {
  return {
    planTier,
    usagePercentage: 0,
    usageResetAt: null,
    hasUsageRemaining: false,
    periodStart: null,
    periodEnd: null,
    subscriptionStatus: 'active',
    sessionUsagePercentage: 100,
    sessionResetAt: null,
    weeklyUsagePercentage: 0,
    weeklyResetAt: null,
    flagshipWeeklyUsagePercentage: 0,
    flagshipWeeklyResetAt: null,
    prepaidCredits: null,
    limitPromotions: null,
    nextRequestInCredits: false,
    usageWindows: null,
  };
}

describe('usage warning from a usage snapshot', () => {
  it('tells a Free account it reached the Free limit, with no credit figure', () => {
    expect(usageWarningFromSnapshot(snapshot('free'))?.headline).toBe(
      "You've reached the Free limit for now",
    );
  });

  it('states a paid limit as a share of the plan, never in credits (owner decision 2026-12-02)', () => {
    const headline = usageWarningFromSnapshot(snapshot('premium'))?.headline ?? '';
    expect(headline).toMatch(/^You've reached your limit/);
    expect(headline).not.toMatch(/credit/i);
  });
});

describe('while Free is paused for everyone', () => {
  const stopped = (resetsAt: string | null): UsageSnapshot => ({
    ...snapshot('free'),
    sessionUsagePercentage: 33,
    programStop: {
      reason: 'public_budget_exhausted',
      message: "Free cloud usage has reached today's shared limit. Upgrade to keep going.",
      resets_at: resetsAt,
    },
  });

  it('says so, and never that this account reached its limit or should upgrade', () => {
    const at = new Date(Date.now() + 4 * 60 * 60_000).toISOString();
    const warning = usageWarningFromSnapshot(stopped(at));
    expect(warning && usageLimitLine(warning)).toBe(
      'Free Cloud usage is used up for everyone for now, not only on your account. Try again in about 4 hours.',
    );
    expect(usageResumesAt(stopped(at))).toBe(at);
  });

  it('promises no time when the stop names none', () => {
    const warning = usageWarningFromSnapshot(stopped(null));
    expect(warning?.headline).toMatch(/for everyone for now/);
    expect(warning?.headline).not.toMatch(/\d/);
    expect(usageResumesAt(stopped(null))).toBeNull();
  });
});

describe('the usage notice line (mobile/VQ-2)', () => {
  it('says Free limit and the reset on one short line', () => {
    const at = new Date(Date.now() + (2 * 60 + 49) * 60 * 1000 + 30_000).toISOString();
    const warning = usageWarningFromSnapshot({ ...snapshot('free'), sessionResetAt: at });
    expect(warning && usageLimitLine(warning)).toBe('Free limit reached. Resets in 2 hr 49 min');
  });

  it('keeps a paid headline as it is and drops the reset when none is known', () => {
    const warning = usageWarningFromSnapshot(snapshot('premium'));
    expect(warning && usageLimitLine(warning)).toMatch(/^You've reached your limit/);
    const free = usageWarningFromSnapshot(snapshot('free'));
    expect(free && usageLimitLine(free)).toBe('Free limit reached');
  });

  it('calls a window reached only at 100, not when 99.9 rounds to it', () => {
    const almost = { ...snapshot('premium'), sessionUsagePercentage: 99.9 };
    const warning = usageWarningFromSnapshot(almost);
    expect(warning?.headline).not.toMatch(/reached/);
    expect(warning?.headline).toMatch(/99%/);
    expect(warning?.percentRemaining).toBeGreaterThan(0);

    expect(usageWarningFromSnapshot(snapshot('premium'))?.headline).toMatch(
      /^You've reached your limit/,
    );
  });
});
