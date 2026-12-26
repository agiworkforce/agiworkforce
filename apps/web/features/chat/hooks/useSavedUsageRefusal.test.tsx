import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ManagedUsageSummaryResponse } from '@agiworkforce/types';
import { useChatStore } from '@shared/stores/web-chat-store';
import { useSavedUsageRefusal } from './use-saved-usage-refusal';

const RESET = '2099-01-01T00:00:00.000Z';
const REFUSAL = {
  feature: 'rolling_capacity',
  requiredTier: 'max',
  reason: 'Your rolling weekly usage limit is reached.',
  showResetTime: true,
  suggestStandardModel: false,
  resetAt: RESET,
};

function question(usageRefusal: unknown = REFUSAL, id = 'question-1') {
  return { id, role: 'user', content: 'Hello', metadata: { usageRefusal } };
}

function reading(weeklyPercentage: number, hasRemaining = true): ManagedUsageSummaryResponse {
  return {
    plan_tier: 'premium',
    usage_percentage: 20,
    usage_reset_at: RESET,
    has_usage_remaining: hasRemaining,
    period_start: null,
    period_end: null,
    subscription_status: 'active',
    session_usage_percentage: 10,
    session_reset_at: null,
    weekly_usage_percentage: weeklyPercentage,
    weekly_reset_at: RESET,
    flagship_weekly_usage_percentage: 0,
    flagship_weekly_reset_at: null,
  };
}

type Props = {
  message?: Parameters<typeof useSavedUsageRefusal>[0];
  usage?: ManagedUsageSummaryResponse | null;
  usageFailed?: boolean;
  enabled?: boolean;
};

function hydrate(initial: Props = {}) {
  return renderHook(
    ({ message = question(), usage = null, usageFailed = false, enabled = true }: Props) =>
      useSavedUsageRefusal(message, { usage, usageFailed, enabled }),
    { initialProps: initial },
  );
}

const block = () => useChatStore.getState().accountUsageBlock;

beforeEach(() => {
  vi.useRealTimers();
  act(() => useChatStore.getState().setAccountUsageBlock(null));
});

describe('a reload of a chat whose last question the usage limit refused', () => {
  it('names the limit again before the account reading arrives, and keeps it', () => {
    const { rerender } = hydrate();
    expect(block()).toMatchObject({ reason: REFUSAL.reason, resetAt: RESET });

    rerender({ usage: reading(100, false) });
    expect(block()).toMatchObject({ resetAt: RESET });
  });

  it('keeps it when the refused turn needed more than the little that is left', () => {
    hydrate({ usage: reading(97) });
    expect(block()).toMatchObject({ resetAt: RESET });
  });

  it('gives it up when the account reading shows room, as after an upgrade', () => {
    const { rerender } = hydrate();
    expect(block()).not.toBeNull();

    rerender({ usage: reading(12) });
    expect(block()).toBeNull();
  });

  it('raises nothing once the reset has passed', () => {
    hydrate({ message: question({ ...REFUSAL, resetAt: '2020-01-01T00:00:00.000Z' }) });
    expect(block()).toBeNull();
  });

  it('raises nothing on the copy alone when the account cannot be read', () => {
    hydrate({ usageFailed: true });
    expect(block()).toBeNull();
  });

  it('does not come back after an accepted send cleared it', () => {
    const { rerender } = hydrate();
    act(() => useChatStore.getState().setAccountUsageBlock(null));

    rerender({ usage: reading(97) });
    expect(block()).toBeNull();
  });

  it('leaves an answered chat, credits that pay, and a limit of one model alone', () => {
    hydrate({ message: { ...question(), role: 'assistant' } });
    hydrate({ enabled: false });
    hydrate({ message: question({ ...REFUSAL, suggestStandardModel: true }) });
    hydrate({ message: question('not a limit') });
    expect(block()).toBeNull();
  });
});
