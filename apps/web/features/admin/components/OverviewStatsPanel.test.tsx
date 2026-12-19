import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

import OverviewStatsPanel from './OverviewStatsPanel';

const AT = '2026-12-08T12:00:00.000Z';

function serve(status: number, body: unknown) {
  vi.stubGlobal(
    'fetch',
    vi.fn(
      async () => ({ ok: status < 400, status, json: async () => body }) as unknown as Response,
    ),
  );
}

afterEach(() => vi.unstubAllGlobals());

describe('OverviewStatsPanel', () => {
  it('draws only the sections the server sent', async () => {
    serve(200, {
      generatedAt: AT,
      windowDays: 30,
      sections: ['broken'],
      broken: {
        generatedAt: AT,
        support: { state: 'value', value: { newFeedback: 3, unresolvedTickets: 5 } },
      },
    });
    render(<OverviewStatsPanel />);

    expect(await screen.findByRole('heading', { name: 'What is broken' })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Who uses it' })).toBeNull();
    expect(screen.queryByRole('heading', { name: 'What they use' })).toBeNull();
    expect(screen.queryByRole('heading', { name: 'What it earns and costs' })).toBeNull();
    expect(screen.getByText('5 tickets')).toBeTruthy();
    expect(screen.queryByRole('group', { name: 'Security, 24 hours' })).toBeNull();
    expect(screen.queryByRole('group', { name: 'Tool failures, 24 hours' })).toBeNull();
  });

  it('draws provider cost without a revenue card for a role that reads cost only', async () => {
    serve(200, {
      generatedAt: AT,
      windowDays: 30,
      sections: ['money'],
      money: { state: 'value', value: { providerCostUsd: 12.5, creditsUsed: 40 } },
      moneyView: { revenue: false, providerCost: true },
    });
    render(<OverviewStatsPanel />);

    expect(await screen.findByRole('group', { name: 'Provider cost' })).toBeTruthy();
    expect(screen.queryByRole('group', { name: 'Estimated revenue' })).toBeNull();
    expect(screen.getByText('$12.50')).toBeTruthy();
  });

  it('says nothing to measure for revenue that has no population', async () => {
    serve(200, {
      generatedAt: AT,
      windowDays: 30,
      sections: ['money'],
      money: { state: 'empty' },
      moneyView: { revenue: true, providerCost: true },
    });
    render(<OverviewStatsPanel />);

    const revenue = await screen.findByRole('group', { name: 'Estimated revenue' });
    expect(revenue.textContent).toContain('Nothing to measure');
  });

  it('shows retention for an empty cohort as nothing to measure, not as 0%', async () => {
    serve(200, {
      generatedAt: AT,
      windowDays: 30,
      sections: ['people'],
      people: {
        retention: {
          state: 'value',
          value: [
            {
              plan: 'premium',
              d1: { cohort: 0, returned: 0, rate: null },
              d7: { cohort: 2, returned: 1, rate: 0.5 },
              d30: { cohort: 0, returned: 0, rate: null },
            },
          ],
        },
      },
    });
    render(<OverviewStatsPanel />);

    expect(await screen.findByText('50.0% (1 of 2)')).toBeTruthy();
    expect(screen.getAllByText('Nothing to measure')).toHaveLength(2);
    expect(screen.queryByText(/^0\.0%/)).toBeNull();
  });

  it('says why when the server refuses', async () => {
    serve(404, { error: { message: 'Not found.' } });
    render(<OverviewStatsPanel />);
    expect((await screen.findByRole('alert')).textContent).toBeTruthy();
  });

  it('leaves out a section another panel on the page already covers', async () => {
    serve(200, {
      generatedAt: AT,
      windowDays: 30,
      sections: ['people', 'money'],
      people: { accounts: { state: 'value', value: { free: 1, paid: 0 } } },
      money: { state: 'empty' },
      moneyView: { revenue: true, providerCost: true },
    });
    render(<OverviewStatsPanel hide={['money']} />);
    await screen.findByRole('heading', { name: 'Who uses it' });
    expect(screen.queryByRole('heading', { name: 'What it earns and costs' })).toBeNull();
  });
});
