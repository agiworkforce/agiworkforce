import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));

const mocks = vi.hoisted(() => ({
  overview: vi.fn(),
  activeAccounts: vi.fn(),
  paidPlanMix: vi.fn(),
  economics: vi.fn(),
  service: vi.fn(),
  waitlist: vi.fn(),
}));

vi.mock('./operator-metrics', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  readOperatorOverview: mocks.overview,
}));
vi.mock('./product-metrics', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  readActiveAccounts: mocks.activeAccounts,
  readPaidPlanMix: mocks.paidPlanMix,
}));
vi.mock('./economics-summary', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  readEconomicsSummary: mocks.economics,
}));
vi.mock('./service-health-metrics', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  readServiceHealth: mocks.service,
}));
vi.mock('./operator-waitlist', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  readUpgradeWaitlistDemand: mocks.waitlist,
}));

import { readFounderKpis } from './founder-kpis';

type LoggerModule = typeof import('@/lib/logger');

const NOW = new Date('2026-11-30T12:00:00Z');

function economics(events: number, cashMicrousd: number | null, cogsMicrousd: number) {
  return {
    totals: {
      events,
      canonicalValueCredits: events * 10,
      cogs: { totalMicrousd: cogsMicrousd },
      revenue: cashMicrousd === null ? null : { cashMicrousd },
      contributionMargin: cashMicrousd ? (cashMicrousd - cogsMicrousd) / cashMicrousd : null,
    },
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.overview.mockResolvedValue({ users: { total: 19, last7: 4, last30: 19 } });
  mocks.activeAccounts.mockResolvedValue({ daily: 2, weekly: 5, monthly: 9 });
  mocks.paidPlanMix.mockResolvedValue([
    { plan: 'premium', count: 7 },
    { plan: 'ultra', count: 7 },
    { plan: 'team', count: 1 },
  ]);
  mocks.economics.mockResolvedValue(economics(12, 40_000_000, 3_500_000));
  mocks.service.mockResolvedValue({
    tools: [
      { calls: 10, failures: 1 },
      { calls: 30, failures: 3 },
    ],
    queues: [
      { depth: 2, oldestWaitingAt: '2026-11-30T11:00:00.000Z' },
      { depth: 1, oldestWaitingAt: '2026-11-30T10:00:00.000Z' },
    ],
  });
  mocks.waitlist.mockResolvedValue({ total: 3, people: 2 });
});

describe('readFounderKpis', () => {
  it('reports each number with its value when there is a population', async () => {
    const kpis = await readFounderKpis(NOW);

    expect(kpis.signups).toEqual({ state: 'value', value: { total: 19, last7: 4, last30: 19 } });
    expect(kpis.activeAccounts).toEqual({
      state: 'value',
      value: { daily: 2, weekly: 5, monthly: 9 },
    });
    expect(kpis.paying).toEqual({
      state: 'value',
      value: {
        total: 15,
        byPlan: [
          { plan: 'premium', count: 7 },
          { plan: 'ultra', count: 7 },
          { plan: 'team', count: 1 },
        ],
      },
    });
    expect(kpis.toolErrors).toEqual({
      state: 'value',
      value: { calls: 40, failures: 4, rate: 0.1 },
    });
    expect(kpis.queues).toEqual({
      state: 'value',
      value: { queued: 3, oldestQueuedAt: '2026-11-30T10:00:00.000Z' },
    });
    expect(kpis.waitlist).toEqual({ state: 'value', value: { entries: 3, people: 2 } });
  });

  it('states money in dollars from micro-dollars, not through credits', async () => {
    const kpis = await readFounderKpis(NOW);

    expect(kpis.money).toEqual({
      state: 'value',
      value: {
        revenueUsd: 40,
        creditsUsed: 120,
        providerCostUsd: 3.5,
        grossMargin: (40_000_000 - 3_500_000) / 40_000_000,
      },
    });
  });

  it('says there is nothing to measure when no account exists, rather than zero', async () => {
    mocks.overview.mockResolvedValue({ users: { total: 0, last7: 0, last30: 0 } });
    mocks.activeAccounts.mockResolvedValue({ daily: 0, weekly: 0, monthly: 0 });
    mocks.paidPlanMix.mockResolvedValue([]);

    const kpis = await readFounderKpis(NOW);

    expect(kpis.signups).toEqual({ state: 'empty' });
    expect(kpis.activeAccounts).toEqual({ state: 'empty' });
    expect(kpis.paying).toEqual({ state: 'empty' });
  });

  it('says there is nothing to measure when no tool ran, no queue exists or nothing was used', async () => {
    mocks.service.mockResolvedValue({ tools: [], queues: [] });
    mocks.economics.mockResolvedValue(economics(0, null, 0));

    const kpis = await readFounderKpis(NOW);

    expect(kpis.toolErrors).toEqual({ state: 'empty' });
    expect(kpis.queues).toEqual({ state: 'empty' });
    expect(kpis.money).toEqual({ state: 'empty' });
  });

  it('keeps a measured zero as a value when the population exists', async () => {
    mocks.activeAccounts.mockResolvedValue({ daily: 0, weekly: 0, monthly: 0 });
    mocks.paidPlanMix.mockResolvedValue([]);

    const kpis = await readFounderKpis(NOW);

    expect(kpis.activeAccounts).toEqual({
      state: 'value',
      value: { daily: 0, weekly: 0, monthly: 0 },
    });
    expect(kpis.paying).toEqual({ state: 'value', value: { total: 0, byPlan: [] } });
  });

  it('marks a number whose read failed as unavailable, not as nothing to measure', async () => {
    mocks.economics.mockRejectedValue(new Error('ledger unreachable'));
    mocks.overview.mockRejectedValue(new Error('profiles unreachable'));

    const kpis = await readFounderKpis(NOW);

    expect(kpis.money).toEqual({ state: 'unavailable' });
    expect(kpis.signups).toEqual({ state: 'unavailable' });
    expect(kpis.paying).toEqual({ state: 'unavailable' });
    expect(kpis.activeAccounts).toEqual({ state: 'unavailable' });
    expect(kpis.waitlist.state).toBe('value');
  });

  it('reads the money and health windows ending now', async () => {
    await readFounderKpis(NOW);

    const window = mocks.economics.mock.calls[0]?.[0] as { from: Date; to: Date };
    expect(window.to).toEqual(NOW);
    expect(NOW.getTime() - window.from.getTime()).toBe(30 * 86_400_000);
    expect(mocks.service).toHaveBeenCalledWith(NOW);
  });
});
