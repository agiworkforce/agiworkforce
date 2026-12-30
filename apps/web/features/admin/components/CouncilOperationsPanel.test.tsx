import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { AdminCouncilReport } from '@agiworkforce/cloud-contracts/staff-console';

const http = vi.hoisted(() => ({ requestJson: vi.fn() }));
vi.mock('@/shared/utils/request-json', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  ...http,
}));

import CouncilOperationsPanel from './CouncilOperationsPanel';

const REPORT: AdminCouncilReport = {
  available: true,
  from: '2026-12-01T00:00:00.000Z',
  to: '2026-12-26T00:00:00.000Z',
  councils: {
    started: 10,
    completed: 6,
    partial: 1,
    failed: 1,
    cancelled: 1,
    running: 0,
    held: 1,
    successRate: 0.75,
  },
  workingTime: { medianMs: 600_000, p95Ms: 3_000_000 },
  tokens: {
    averageInput: 200_000,
    averageOutput: 30_000,
    averageCachedInput: 50_000,
    cachedInputShare: 0.25,
  },
  endedEarly: [{ reason: 'spend_limit', councils: 2, share: 0.2 }],
  waiting: [{ reason: 'plan_approval', councils: 1, share: 0.1 }],
  calls: {
    finished: 100,
    failed: 5,
    failureRate: 0.05,
    retries: 3,
    failures: [{ provider: 'Provider A', reason: 'busy', calls: 5 }],
    reused: 25,
    reusedShare: 0.2,
  },
  stuck: { councils: 0, afterMinutes: 20 },
  cost: {
    providerCostMicrousd: 12_000_000,
    providerCostPerCouncilMicrousd: 1_200_000,
    chargedOfEstimate: 0.8,
    estimatedCouncils: 9,
    chargedOfLimit: 0.4,
    byFunction: [{ function: 'responder', calls: 40, share: 0.6 }],
    byMaker: [{ maker: 'Maker A', providerCostMicrousd: 12_000_000 }],
  },
  charges: {
    averageMicrousd: 1_500_000,
    medianMicrousd: 1_400_000,
    p95Microusd: 4_000_000,
    averageEstimatedMicrousd: 2_000_000,
    averageChargedWhereEstimatedMicrousd: 1_600_000,
    byFunction: [{ function: 'responder', chargeMicrousd: 9_000_000 }],
    byMaker: [{ maker: 'Maker A', chargeMicrousd: 13_000_000 }],
  },
};

const row = (name: string) => screen.getByRole('cell', { name }).closest('tr')!;

beforeEach(() => {
  vi.clearAllMocks();
});

describe('CouncilOperationsPanel', () => {
  it('shows outcomes, timing, tokens, limits, failures and money', async () => {
    http.requestJson.mockResolvedValue(REPORT);
    render(<CouncilOperationsPanel />);

    expect(await screen.findByText('75.0%')).toBeVisible();
    expect(screen.getByText('10 min')).toBeVisible();
    expect(screen.getByText('95th percentile 50 min')).toBeVisible();
    expect(screen.getByText('50K cached, 25.0% of input')).toBeVisible();
    expect(row("The council's own limit")).toHaveTextContent('220.0%');
    expect(row('The plan waits for approval')).toHaveTextContent('110.0%');
    expect(row('Provider A')).toHaveTextContent('The provider was busy5');
    expect(row('Independent responder')).toHaveTextContent('4060.0%$9.00');
    expect(row('Maker A')).toHaveTextContent('$12.00$13.00');
    expect(screen.getByText('Median $1.40, 95th percentile $4.00')).toBeVisible();
    expect(screen.getByText('$1.60 charged, $2.00 estimated')).toBeVisible();
    expect(screen.getByText(/No council is stuck/)).toBeVisible();
  });

  it('shows cost without charges, and neither, as the server sent them', async () => {
    const { charges: _charges, ...costOnly } = REPORT;
    http.requestJson.mockResolvedValue(costOnly);
    const { unmount } = render(<CouncilOperationsPanel />);
    expect(await screen.findByRole('columnheader', { name: 'Provider cost' })).toBeVisible();
    expect(screen.queryByRole('columnheader', { name: 'Charged' })).toBeNull();
    expect(screen.queryByText('Charged per council')).toBeNull();
    unmount();

    const { cost: _cost, ...neither } = costOnly;
    http.requestJson.mockResolvedValue(neither);
    render(<CouncilOperationsPanel />);
    await screen.findByText('75.0%');
    expect(screen.queryByText(/\$/)).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Cost' })).toBeNull();
  });

  it('says how many councils are stuck, even when none started in the window', async () => {
    http.requestJson.mockResolvedValue({
      ...REPORT,
      councils: { ...REPORT.councils, started: 0 },
      stuck: { councils: 3, afterMinutes: 20 },
    });
    render(<CouncilOperationsPanel />);

    expect(await screen.findByText(/^Stuck now: 3\./)).toBeVisible();
    expect(screen.getByText('No council was started in this window.')).toBeVisible();
  });

  it('says so when the database does not hold councils yet', async () => {
    http.requestJson.mockResolvedValue({ available: false });
    render(<CouncilOperationsPanel />);

    expect(
      await screen.findByText(/^Not available until the database is up to date\./),
    ).toBeVisible();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('says so when the report cannot be read', async () => {
    http.requestJson.mockResolvedValue({ available: true });
    render(<CouncilOperationsPanel />);
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Could not read the council report.',
    );
  });

  it('asks again for the chosen window', async () => {
    http.requestJson.mockResolvedValue(REPORT);
    render(<CouncilOperationsPanel />);
    await screen.findByText('75.0%');

    fireEvent.change(screen.getByRole('combobox', { name: 'Window' }), { target: { value: '7' } });
    await waitFor(() => expect(http.requestJson).toHaveBeenCalledTimes(2));
    const asked = new URL(String(http.requestJson.mock.calls[1]?.[0]), 'https://example.test');
    expect(asked.pathname).toBe('/api/admin/council');
    const span =
      Date.parse(asked.searchParams.get('to')!) - Date.parse(asked.searchParams.get('from')!);
    expect(span).toBe(7 * 86_400_000);
  });

  it('points to the three controls, and names one without a link where it has no page', async () => {
    http.requestJson.mockResolvedValue(REPORT);
    const { unmount } = render(<CouncilOperationsPanel />);
    const href = (name: string) => screen.getByRole('link', { name }).getAttribute('href');
    expect(href('Kill switches (can_use_council)')).toBe('#models');
    expect(href('feature flag council.release')).toBe('#features');
    expect(href('Settings, Council')).toBe('#operations');
    unmount();

    render(<CouncilOperationsPanel links={{ killSwitches: '#killSwitches' }} />);
    expect(href('Kill switches (can_use_council)')).toBe('#killSwitches');
    expect(screen.queryByRole('link', { name: 'feature flag council.release' })).toBeNull();
    expect(screen.getByText(/feature flag council\.release/)).toBeVisible();
    await screen.findByText('75.0%');
  });
});
