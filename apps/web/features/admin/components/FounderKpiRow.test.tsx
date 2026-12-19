import { describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { getBillingPlanPricing } from '@agiworkforce/types';

import type { FounderKpis } from '../services/founder-kpis';
import FounderKpiRow, { NOTHING_TO_MEASURE, KPI_UNAVAILABLE } from './FounderKpiRow';

const FULL: FounderKpis = {
  windowDays: 30,
  generatedAt: '2026-11-30T12:00:00.000Z',
  signups: { state: 'value', value: { total: 19, last7: 4, last30: 19 } },
  activeAccounts: { state: 'value', value: { daily: 0, weekly: 5, monthly: 9 } },
  paying: {
    state: 'value',
    value: {
      total: 8,
      byPlan: [
        { plan: 'premium', count: 7 },
        { plan: 'team', count: 1 },
      ],
    },
  },
  money: {
    state: 'value',
    value: { revenueUsd: 40, creditsUsed: 120, providerCostUsd: 3.5, grossMargin: 0.9125 },
  },
  toolErrors: { state: 'empty' },
  queues: { state: 'unavailable' },
  waitlist: { state: 'value', value: { entries: 3, people: 2 } },
};

function card(name: string): HTMLElement {
  return screen.getByRole('group', { name });
}

describe('FounderKpiRow', () => {
  it('shows each measured number, a measured zero included', () => {
    render(<FounderKpiRow kpis={FULL} />);

    expect(within(card('Accounts')).getByText('19')).toBeTruthy();
    expect(within(card('Active accounts')).getByText('0')).toBeTruthy();
    expect(within(card('On a paid plan')).getByText('8')).toBeTruthy();
    expect(
      within(card('On a paid plan')).getByText(
        new RegExp(`${getBillingPlanPricing('premium').label} 7`),
      ),
    ).toBeTruthy();
    expect(within(card('Estimated revenue, 30 days')).getByText('$40.00')).toBeTruthy();
    expect(within(card('Provider cost, 30 days')).getByText('$3.50')).toBeTruthy();
  });

  it('says nothing to measure for an empty population and unavailable for a failed read', () => {
    render(<FounderKpiRow kpis={FULL} />);

    expect(within(card('Tool error rate')).getByText(NOTHING_TO_MEASURE)).toBeTruthy();
    expect(within(card('Queued jobs')).getByText(KPI_UNAVAILABLE)).toBeTruthy();
  });

  it('counts waitlist people in the singular for one person', () => {
    const { rerender } = render(<FounderKpiRow kpis={FULL} />);
    expect(within(card('Upgrade waitlist')).getByText('2 people')).toBeTruthy();

    rerender(
      <FounderKpiRow
        kpis={{ ...FULL, waitlist: { state: 'value', value: { entries: 1, people: 1 } } }}
      />,
    );
    expect(within(card('Upgrade waitlist')).getByText('1 person')).toBeTruthy();
  });
});
