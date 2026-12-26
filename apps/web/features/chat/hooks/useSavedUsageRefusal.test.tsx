import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  ManagedUsagePurchasedCredits,
  ManagedUsageSummaryResponse,
} from '@agiworkforce/types';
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

const NO_CREDITS = { remaining: 0, overage_enabled: false, self_serve: true };

function reading(
  weeklyPercentage: number,
  hasRemaining = true,
  purchased: ManagedUsagePurchasedCredits = NO_CREDITS,
): ManagedUsageSummaryResponse {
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
    usage_allocation: 'provisioned',
    prepaid_credits: { purchased, bonus: null, purchase_expiry: null },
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
  it('blocks the send once the account reading says nothing is left', () => {
    const { rerender } = hydrate();
    expect(block()).toBeNull();

    rerender({ usage: reading(100, false) });
    expect(block()).toMatchObject({ reason: REFUSAL.reason, resetAt: RESET });
  });

  it('says why, without blocking, while the account reading is on its way', () => {
    const { result } = hydrate();
    expect(result.current).toContain(REFUSAL.reason);
    expect(block()).toBeNull();
  });

  it('says why, without blocking, while a little usage is left', () => {
    const { result } = hydrate({ usage: reading(82) });
    expect(result.current).toContain(REFUSAL.reason);
    expect(block()).toBeNull();
  });

  it('says nothing once the account reading shows room, as after an upgrade', () => {
    const { result, rerender } = hydrate({ usage: reading(100, false) });
    expect(block()).not.toBeNull();

    rerender({ usage: reading(12) });
    expect(block()).toBeNull();
    expect(result.current).toBeNull();
  });

  it('never blocks an account whose bought credits can pay for the send', () => {
    const { result } = hydrate({
      usage: reading(100, false, { remaining: 400, overage_enabled: true, self_serve: true }),
    });
    expect(block()).toBeNull();
    expect(result.current).toBeNull();
  });

  it('never blocks on a credit balance that could not be read', () => {
    hydrate({
      usage: reading(100, false, { remaining: null, overage_enabled: false, self_serve: true }),
    });
    expect(block()).toBeNull();
  });

  it('takes the block back when credits turn out to pay', () => {
    const { rerender } = hydrate({ usage: reading(100, false) });
    expect(block()).not.toBeNull();

    rerender({ usage: reading(100, false), enabled: false });
    expect(block()).toBeNull();
  });

  it('takes the block back when the person leaves the chat, and raises it on return', () => {
    const usage = reading(100, false);
    const { rerender, unmount } = hydrate({ usage });
    expect(block()).not.toBeNull();

    rerender({ usage, message: { id: 'answer-9', role: 'assistant' } });
    expect(block()).toBeNull();

    rerender({ usage });
    expect(block()).not.toBeNull();

    unmount();
    expect(block()).toBeNull();
  });

  it('leaves a block that a refusal in this tab raised', () => {
    act(() => useChatStore.getState().setAccountUsageBlock(REFUSAL));
    const usage = reading(100, false);
    const { rerender } = hydrate({ usage });

    rerender({ usage, message: { id: 'answer-9', role: 'assistant' } });
    expect(block()).not.toBeNull();
  });

  it('says and raises nothing once the reset has passed', () => {
    const { result } = hydrate({
      message: question({ ...REFUSAL, resetAt: '2020-01-01T00:00:00.000Z' }),
      usage: reading(100, false),
    });
    expect(block()).toBeNull();
    expect(result.current).toBeNull();
  });

  it('raises nothing on the copy alone when the account cannot be read', () => {
    const { result } = hydrate({ usageFailed: true });
    expect(block()).toBeNull();
    expect(result.current).toBeNull();
  });

  it('does not come back after an accepted send cleared it', () => {
    const { rerender } = hydrate({ usage: reading(100, false) });
    act(() => useChatStore.getState().setAccountUsageBlock(null));

    rerender({ usage: reading(100, false) });
    expect(block()).toBeNull();
  });

  it('leaves an answered chat, credits that pay, and a limit of one model alone', () => {
    const usage = reading(100, false);
    hydrate({ usage, message: { ...question(), role: 'assistant' } });
    hydrate({ usage, enabled: false });
    hydrate({ usage, message: question({ ...REFUSAL, suggestStandardModel: true }) });
    hydrate({ usage, message: question('not a limit') });
    expect(block()).toBeNull();
  });
});
