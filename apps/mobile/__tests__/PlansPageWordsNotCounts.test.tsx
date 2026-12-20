import React from 'react';
import { render } from '@testing-library/react-native';

jest.mock('expo-router', () => ({
  ...jest.requireActual('@/__mocks__/expo-router.mock').expoRouterMock(),
}));

import { BILLING_PLAN_CAPABILITY_LABELS, billingPlanCapabilities } from '@agiworkforce/types';
import { useTierStore } from '@/src/features/billing/store';
import PlansScreen from '@/src/features/settings/plans';

function holdPlan(tier: 'free' | 'max') {
  useTierStore.setState({
    tier,
    billingTier: tier,
    billingStatus: tier === 'free' ? 'none' : 'active',
    billingSource: tier === 'free' ? 'none' : 'stripe',
    billingPeriodEnd: null,
    billingCancelsAtPeriodEnd: false,
    isRefreshing: false,
    lastRefreshedAt: '2026-11-11T00:00:00.000Z',
    refreshTier: jest.fn().mockResolvedValue(true),
  });
}

describe('MOBILE-PLAN-PAGE-TOKEN-COUNT-01, the plan page speaks in words', () => {
  it.each(['free', 'max'] as const)('shows no token count on the %s plan', (tier) => {
    holdPlan(tier);
    const screen = render(<PlansScreen />);
    const text = JSON.stringify(screen.toJSON());

    expect(text).not.toMatch(/context window/i);
    expect(text).not.toMatch(/\btokens?\b/i);
    expect(text).not.toMatch(/\d+\s?[KkMm]\b/);
  });

  it('lists what the plan includes as one line of words, with no bullet per feature', () => {
    holdPlan('max');
    const screen = render(<PlansScreen />);
    const text = JSON.stringify(screen.toJSON());

    expect(text).not.toContain('•');
    const line = [
      BILLING_PLAN_CAPABILITY_LABELS.managed_chat,
      BILLING_PLAN_CAPABILITY_LABELS.chat_tools,
      BILLING_PLAN_CAPABILITY_LABELS.projects,
    ].join(', ');
    expect(screen.getAllByText(new RegExp(`^${line}`)).length).toBe(1);
  });

  it('names only what this app can do, and nothing it cannot', () => {
    holdPlan('max');
    const screen = render(<PlansScreen />);
    const text = JSON.stringify(screen.toJSON());

    expect(billingPlanCapabilities('max')).toEqual(
      expect.arrayContaining(['remote_control', 'managed_api', 'developer_surfaces', 'projects']),
    );
    expect(text).toContain(BILLING_PLAN_CAPABILITY_LABELS.projects);
    expect(text).not.toContain(BILLING_PLAN_CAPABILITY_LABELS.remote_control);
    expect(text).not.toContain(BILLING_PLAN_CAPABILITY_LABELS.managed_api);
    expect(text).not.toContain(BILLING_PLAN_CAPABILITY_LABELS.developer_surfaces);
  });
});
