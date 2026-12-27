import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import type { ManagedUsageSummaryResponse } from '@agiworkforce/types';
import { useChatStore } from '@shared/stores/web-chat-store';
import { useFreeTrialStore } from '../stores/freeTrialStore';
import { freeLimitFromUsageSummary, useFreeLimitHydration } from './use-free-limit-hydration';

const NOW = Date.parse('2026-12-04T12:00:00.000Z');
const DAY_RESET = '2026-12-04T21:40:00.000Z';
const WEEK_RESET = '2026-12-10T09:00:00.000Z';
const MONTH_RESET = '2027-01-01T00:00:00.000Z';

function summary(
  over: Partial<ManagedUsageSummaryResponse> = {},
  windows: { day: number; week: number; month: number } = { day: 100, week: 100, month: 100 },
): ManagedUsageSummaryResponse {
  return {
    plan_tier: 'free',
    usage_percentage: windows.month,
    usage_reset_at: MONTH_RESET,
    has_usage_remaining: false,
    period_start: null,
    period_end: MONTH_RESET,
    subscription_status: 'none',
    session_usage_percentage: windows.day,
    session_reset_at: DAY_RESET,
    weekly_usage_percentage: windows.week,
    weekly_reset_at: WEEK_RESET,
    flagship_weekly_usage_percentage: 0,
    flagship_weekly_reset_at: null,
    usage_windows: ['session', 'weekly', 'period'],
    ...over,
  };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
  useChatStore.getState().reset();
  useFreeTrialStore.getState().clearLimitReached();
});

afterEach(() => {
  vi.useRealTimers();
  useChatStore.getState().reset();
  useFreeTrialStore.getState().clearLimitReached();
});

describe('freeLimitFromUsageSummary · which window the person waits for', () => {
  it.each([
    ['24 hours', { day: 100, week: 60, month: 40 }, DAY_RESET],
    ['a week', { day: 30, week: 100, month: 80 }, WEEK_RESET],
    ['a month', { day: 10, week: 50, month: 100 }, MONTH_RESET],
  ])('names the reset of the %s window when that one stopped the account', (_name, use, reset) => {
    expect(freeLimitFromUsageSummary(summary({}, use), NOW)).toEqual({ resetAt: reset });
  });

  it('names the latest reset when several windows are spent at once', () => {
    expect(freeLimitFromUsageSummary(summary({}, { day: 100, week: 100, month: 70 }), NOW)).toEqual(
      { resetAt: WEEK_RESET },
    );
    expect(freeLimitFromUsageSummary(summary(), NOW)).toEqual({ resetAt: MONTH_RESET });
  });

  it('states no time when the reading carries none that is still ahead', () => {
    expect(
      freeLimitFromUsageSummary(
        summary({ session_reset_at: null, weekly_reset_at: null, usage_reset_at: null }),
        NOW,
      ),
    ).toEqual({});
    expect(freeLimitFromUsageSummary(summary(), Date.parse(MONTH_RESET) + 1)).toEqual({});
  });

  it('says nothing while the account can still send, and for any plan but Free', () => {
    expect(freeLimitFromUsageSummary(summary({ has_usage_remaining: true }), NOW)).toBeNull();
    expect(freeLimitFromUsageSummary(summary({ plan_tier: 'premium' }), NOW)).toBeNull();
    expect(freeLimitFromUsageSummary(null, NOW)).toBeNull();
  });
});

describe('a Free program stop, which is not the account’s own limit', () => {
  const STOP_RESET = '2026-12-05T00:00:00.000Z';
  const STOP_MESSAGE =
    "Free cloud usage has reached today's shared limit and is paused until Dec 5, 2026, 00:00 UTC. Upgrade to keep going.";
  const stopped = (resetsAt: string | null = STOP_RESET) =>
    summary(
      {
        program_stop: {
          reason: 'public_budget_exhausted',
          message: STOP_MESSAGE,
          resets_at: resetsAt,
        },
      },
      { day: 33, week: 28, month: 25 },
    );

  it('takes the reset and the sentence from the stop, not from the account windows', () => {
    expect(freeLimitFromUsageSummary(stopped(), NOW)).toEqual({
      resetAt: STOP_RESET,
      programStop: STOP_MESSAGE,
    });
    expect(freeLimitFromUsageSummary(stopped(null), NOW)).toEqual({ programStop: STOP_MESSAGE });
    expect(freeLimitFromUsageSummary(stopped(), Date.parse(STOP_RESET))).toEqual({
      programStop: STOP_MESSAGE,
    });
  });

  it('raises the notice in the words of the stop and never says the person used up Free', () => {
    renderHook(() => useFreeLimitHydration(stopped(), { enabled: true }));

    expect(useChatStore.getState().accountUsageBlock).toMatchObject({
      reason: STOP_MESSAGE,
      resetAt: STOP_RESET,
      showResetTime: true,
      showUpgradeCta: true,
    });
    expect(useFreeTrialStore.getState().limitReached).toBe(false);
  });
});

describe('useFreeLimitHydration · a reload keeps the Free limit', () => {
  it('raises the same account block a refused turn raises, with the server reset time', () => {
    renderHook(() => useFreeLimitHydration(summary(), { enabled: true }));

    const block = useChatStore.getState().accountUsageBlock;
    expect(block).toMatchObject({
      feature: 'token_cap',
      showResetTime: true,
      resetAt: MONTH_RESET,
    });
    expect(block?.reason).not.toMatch(/credit/i);
    expect(useFreeTrialStore.getState().limitReached).toBe(true);
  });

  it('leaves the composer alone while a model not charged to the Free windows is selected', () => {
    renderHook(() => useFreeLimitHydration(summary(), { enabled: false }));

    expect(useChatStore.getState().accountUsageBlock).toBeNull();
    expect(useFreeTrialStore.getState().limitReached).toBe(false);
  });

  it('does nothing for an account that can send', () => {
    renderHook(() =>
      useFreeLimitHydration(summary({ has_usage_remaining: true }), { enabled: true }),
    );

    expect(useChatStore.getState().accountUsageBlock).toBeNull();
    expect(useFreeTrialStore.getState().limitReached).toBe(false);
  });

  it('raises a block once per reset time, so one the person cleared stays cleared', () => {
    const usage = summary();
    const { rerender } = renderHook(
      ({ value }) => useFreeLimitHydration(value, { enabled: true }),
      { initialProps: { value: usage } },
    );
    useChatStore.getState().setAccountUsageBlock(null);
    rerender({ value: { ...usage } });

    expect(useChatStore.getState().accountUsageBlock).toBeNull();
  });

  it('does not overwrite a block a refusal already raised', () => {
    const refusal = {
      feature: 'token_cap',
      requiredTier: 'premium',
      reason: 'Refused.',
      resetAt: '2099-02-02T00:00:00Z',
      showResetTime: true,
    } as NonNullable<ReturnType<typeof useChatStore.getState>['accountUsageBlock']>;
    useChatStore.getState().setAccountUsageBlock(refusal);

    renderHook(() => useFreeLimitHydration(summary(), { enabled: true }));

    expect(useChatStore.getState().accountUsageBlock).toBe(refusal);
  });
});
