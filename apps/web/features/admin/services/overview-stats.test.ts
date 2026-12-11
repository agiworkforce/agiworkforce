import { beforeEach, describe, expect, it, vi } from 'vitest';
type ImportedModuleType2 = typeof import('@/lib/logger');
type ImportedModuleType0 = typeof import('./usage-breakdown');
type ImportedModuleType1 = typeof import('./economics-summary');

const mocks = vi.hoisted(() => ({
  readFreePaidSplit: vi.fn(),
  readRetentionByPlan: vi.fn(),
  readUsageBreakdown: vi.fn(),
  readClientBreakdown: vi.fn(),
  readEconomicsSummary: vi.fn(),
  readBrokenRollup: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<ImportedModuleType2>()),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/server/neon-db', () => ({
  getStripeWebhookDb: vi.fn(),
  getNeonDb: vi.fn(),
}));
vi.mock('./usage-breakdown', async (importOriginal) => ({
  ...(await importOriginal<ImportedModuleType0>()),
  readFreePaidSplit: mocks.readFreePaidSplit,
  readRetentionByPlan: mocks.readRetentionByPlan,
  readUsageBreakdown: mocks.readUsageBreakdown,
  readClientBreakdown: mocks.readClientBreakdown,
}));
vi.mock('./economics-summary', async (importOriginal) => ({
  ...(await importOriginal<ImportedModuleType1>()),
  readEconomicsSummary: mocks.readEconomicsSummary,
}));
vi.mock('./broken-rollup', () => ({
  BROKEN_PARTS: vi.fn(),
  readBrokenRollup: mocks.readBrokenRollup,
}));

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { MICROUSD_PER_USD } from '@agiworkforce/types';

import { roleHasCapability, type StaffRole } from '@/features/admin/lib/staff-capabilities';

import { readOverviewStats } from './overview-stats';
import { planOverview, sectionsOf } from './overview-stats-plan';

const NOW = new Date('2026-12-08T12:00:00.000Z');
const db = {} as DatabaseAdapter;

const plan = (role: StaffRole) =>
  planOverview((capability) => roleHasCapability(role, capability), false);

function economics(over: { events?: number; cash?: number; revenue?: boolean } = {}) {
  const cash = over.cash ?? 10 * MICROUSD_PER_USD;
  return {
    totals: {
      events: over.events ?? 4,
      canonicalValueCredits: 120,
      cogs: { totalMicrousd: 4 * MICROUSD_PER_USD },
      revenue: over.revenue === false ? null : { cashMicrousd: cash },
      contributionMargin: 0.4,
    },
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.readFreePaidSplit.mockResolvedValue({
    accounts: { state: 'value', value: { free: 7, paid: 3 } },
    active: { state: 'value', value: { free: 4, paid: 2 } },
  });
  mocks.readRetentionByPlan.mockResolvedValue({ state: 'empty' });
  mocks.readUsageBreakdown.mockImplementation(async (dimension: string) => ({
    state: 'value',
    value: { dimension, rows: [], totalUsers: 0, totalRequests: 1, truncated: false },
  }));
  mocks.readClientBreakdown.mockImplementation(async (dimension: string) => ({
    state: 'value',
    value: { dimension, rows: [], totalUsers: 0, totalEvents: 1 },
  }));
  mocks.readEconomicsSummary.mockResolvedValue(economics());
  mocks.readBrokenRollup.mockResolvedValue({ generatedAt: NOW.toISOString() });
});

describe('readOverviewStats', () => {
  it('reads exactly what a role may see: Finance gets no usage, retention or health read', async () => {
    const finance = plan('finance');
    const stats = await readOverviewStats(finance, sectionsOf(finance), null, NOW, db);
    expect(stats.sections).toEqual(['people', 'money']);
    expect(stats.people?.accounts).toEqual({ state: 'value', value: { free: 7, paid: 3 } });
    expect(stats.people?.active).toBeUndefined();
    expect(stats.people?.retention).toBeUndefined();
    expect(stats.usage).toBeUndefined();
    expect(stats.broken).toBeUndefined();
    expect(mocks.readUsageBreakdown).not.toHaveBeenCalled();
    expect(mocks.readRetentionByPlan).not.toHaveBeenCalled();
    expect(mocks.readBrokenRollup).not.toHaveBeenCalled();
  });

  it('withholds revenue and margin from a role that reads only provider cost', async () => {
    const engineering = plan('engineering');
    const stats = await readOverviewStats(engineering, sectionsOf(engineering), 30, NOW, db);
    expect(stats.money).toEqual({
      state: 'value',
      value: { providerCostUsd: 4, creditsUsed: 120 },
    });
    expect(JSON.stringify(stats.money)).not.toMatch(/revenue|margin/i);
    expect(Object.keys(stats.usage ?? {})).toEqual(['model', 'provider']);
  });

  it('gives a role that reads revenue the revenue and the margin', async () => {
    const analyst = plan('analyst');
    const stats = await readOverviewStats(analyst, ['money'], null, NOW, db);
    expect(stats.money).toEqual({
      state: 'value',
      value: { revenueUsd: 10, grossMargin: 0.4, providerCostUsd: 4, creditsUsed: 120 },
    });
  });

  it('reports revenue as unmeasured, not zero, when no revenue is known', async () => {
    mocks.readEconomicsSummary.mockResolvedValue(economics({ revenue: false }));
    const stats = await readOverviewStats(plan('analyst'), ['money'], null, NOW, db);
    expect(stats.money).toMatchObject({ state: 'value', value: { revenueUsd: null } });
  });

  it('says nothing to measure when the window has no money and no events', async () => {
    mocks.readEconomicsSummary.mockResolvedValue(economics({ events: 0, cash: 0, revenue: false }));
    const stats = await readOverviewStats(plan('analyst'), ['money'], null, NOW, db);
    expect(stats.money).toEqual({ state: 'empty' });
  });

  it('blanks one failed statistic and keeps the rest', async () => {
    mocks.readUsageBreakdown.mockImplementation(async (dimension: string) => {
      if (dimension === 'model') throw new Error('query failed');
      return { state: 'empty' };
    });
    mocks.readFreePaidSplit.mockRejectedValue(new Error('down'));
    const analyst = plan('analyst');
    const stats = await readOverviewStats(analyst, ['people', 'usage'], null, NOW, db);
    expect(stats.usage?.model).toEqual({ state: 'unavailable' });
    expect(stats.usage?.provider).toEqual({ state: 'empty' });
    expect(stats.people?.accounts).toEqual({ state: 'unavailable' });
    expect(stats.people?.active).toEqual({ state: 'unavailable' });
    expect(stats.people?.retention).toEqual({ state: 'empty' });
  });

  it('bounds the window it reads over', async () => {
    const analyst = plan('analyst');
    const stats = await readOverviewStats(analyst, ['usage'], 5000, NOW, db);
    expect(stats.windowDays).toBe(90);
    const [, window] = mocks.readUsageBreakdown.mock.calls[0] as [string, { from: Date; to: Date }];
    expect(NOW.getTime() - window.from.getTime()).toBe(90 * 86_400_000);
  });

  it('reads the device and operating-system breakdown only for a role that reads everything', async () => {
    const analyst = plan('analyst');
    const stats = await readOverviewStats(analyst, ['usage'], null, NOW, db);
    expect(Object.keys(stats.clientUsage ?? {})).toEqual(['deviceClass', 'os']);
    expect(mocks.readClientBreakdown).toHaveBeenCalledTimes(2);

    vi.clearAllMocks();
    mocks.readUsageBreakdown.mockResolvedValue({ state: 'empty' });
    const engineering = plan('engineering');
    const narrow = await readOverviewStats(engineering, ['usage'], null, NOW, db);
    expect(narrow.clientUsage).toBeUndefined();
    expect(JSON.stringify(narrow)).not.toMatch(/deviceClass|operating/i);
    expect(mocks.readClientBreakdown).not.toHaveBeenCalled();
  });

  it('blanks a failed device breakdown and keeps the other', async () => {
    mocks.readClientBreakdown.mockImplementation(async (dimension: string) => {
      if (dimension === 'os') throw new Error('query failed');
      return { state: 'empty' };
    });
    const stats = await readOverviewStats(plan('analyst'), ['usage'], null, NOW, db);
    expect(stats.clientUsage?.os).toEqual({ state: 'unavailable' });
    expect(stats.clientUsage?.deviceClass).toEqual({ state: 'empty' });
  });

  it('passes the parts a plan opens to the roll-up and nothing else', async () => {
    const operations = plan('operations');
    await readOverviewStats(operations, ['broken'], null, NOW, db);
    expect(mocks.readBrokenRollup).toHaveBeenCalledWith(operations.broken, NOW, db);
  });
});
