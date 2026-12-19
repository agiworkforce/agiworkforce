import React from 'react';
import { render, renderHook } from '@testing-library/react-native';

let mockFocused = true;
jest.mock('expo-router', () => ({
  ...jest.requireActual('@/__mocks__/expo-router.mock').expoRouterMock(),
  useIsFocused: () => mockFocused,
}));
jest.mock('@/services/api', () => ({ api: { post: jest.fn() } }));

import {
  UsageLimitBanner,
  usageWarningFromSnapshot,
} from '@/src/features/chat/components/UsageLimitBanner';
import { useUsageLimitNoticeVisible } from '@/src/features/chat/hooks/useUsageLimitNoticeVisible';
import type { UsageSnapshot } from '@/services/usage';

const HOUR_MS = 60 * 60 * 1000;

function spentSession(): UsageSnapshot {
  return {
    planTier: 'premium',
    usagePercentage: 0,
    usageResetAt: null,
    hasUsageRemaining: false,
    periodStart: null,
    periodEnd: null,
    subscriptionStatus: 'active',
    sessionUsagePercentage: 100,
    sessionResetAt: new Date(Date.now() + 2 * HOUR_MS).toISOString(),
    weeklyUsagePercentage: 0,
    weeklyResetAt: null,
    flagshipWeeklyUsagePercentage: 0,
    flagshipWeeklyResetAt: null,
    credits: null,
    limitPromotions: null,
  } as UsageSnapshot;
}

function renderNotice() {
  return render(
    <UsageLimitBanner
      warning={usageWarningFromSnapshot(spentSession())}
      actionLabel={null}
      onAction={jest.fn()}
      onDismiss={jest.fn()}
    />,
  );
}

describe('the spent-allowance notice that stands in for a thread failure', () => {
  afterEach(() => {
    mockFocused = true;
  });

  it('counts while its screen is the one in front', () => {
    renderNotice();
    expect(renderHook(() => useUsageLimitNoticeVisible()).result.current).toBe(true);
  });

  it('does not count from the chat tab left mounted under an open thread', () => {
    mockFocused = false;
    renderNotice();
    expect(renderHook(() => useUsageLimitNoticeVisible()).result.current).toBe(false);
  });

  it('shows the whole line, reset time included, on more than one line if it must', () => {
    const screen = renderNotice();
    const line = screen.getByTestId('chat.usage-limit.line');
    expect(line.props.numberOfLines).toBeUndefined();
    expect(line).toHaveTextContent(/Resets in/);
  });
});
