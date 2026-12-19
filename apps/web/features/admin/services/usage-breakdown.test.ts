import { describe, expect, it, vi } from 'vitest';
type ImportedModuleType0 = typeof import('@/lib/logger');

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<ImportedModuleType0>()),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import type { DatabaseAdapter } from '@agiworkforce/data-layer';

import { ACTIVE_SUBSCRIPTION_STATUSES } from '@/lib/constants';

import { INFRASTRUCTURE_CAPABILITIES } from './economics-summary';
import {
  MAX_STATISTICS_WINDOW_DAYS,
  readClientBreakdown,
  readFreePaidSplit,
  readRetentionByPlan,
  readUsageBreakdown,
  statisticsWindow,
} from './usage-breakdown';

const NOW = new Date('2026-12-08T12:00:00.000Z');
const WINDOW = { from: new Date('2026-11-08T12:00:00.000Z'), to: NOW };

function adapter(answer: (sql: string, params: unknown[]) => unknown[]) {
  const query = vi.fn(async (sql: string, params: unknown[] = []) => answer(sql, params));
  return { db: { query, execute: vi.fn() } as unknown as DatabaseAdapter, query };
}

describe('statisticsWindow', () => {
  it('defaults to 30 days and clamps to the maximum', () => {
    expect(statisticsWindow(null, NOW).days).toBe(30);
    expect(statisticsWindow(Number.NaN, NOW).days).toBe(30);
    expect(statisticsWindow(0, NOW).days).toBe(30);
    expect(statisticsWindow(-4, NOW).days).toBe(30);
    expect(statisticsWindow(7.9, NOW).days).toBe(7);
    expect(statisticsWindow(100_000, NOW).days).toBe(MAX_STATISTICS_WINDOW_DAYS);
  });

  it('ends at now and spans exactly the days asked for', () => {
    const window = statisticsWindow(7, NOW);
    expect(window.to).toEqual(NOW);
    expect(NOW.getTime() - window.from.getTime()).toBe(7 * 86_400_000);
  });
});

describe('readUsageBreakdown', () => {
  it('excludes infrastructure allocation rows from every dimension', async () => {
    const { db, query } = adapter((sql) =>
      sql.includes('group by group_key')
        ? [{ group_key: 'anthropic', requests: '4', users: '2' }]
        : [{ requests: '4', users: '2' }],
    );
    await readUsageBreakdown('provider', WINDOW, db);
    for (const [sql, params] of query.mock.calls) {
      expect(sql).toContain('capability <> all($3::text[])');
      expect((params as unknown[])[2]).toEqual(INFRASTRUCTURE_CAPABILITIES);
    }
  });

  it('reads the plan from an entitled subscription only', async () => {
    const { db, query } = adapter((sql) =>
      sql.includes('group by group_key')
        ? [{ group_key: 'free', requests: '1', users: '1' }]
        : [{ requests: '1', users: '1' }],
    );
    await readUsageBreakdown('plan', WINDOW, db);
    const [sql, params] = query.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain('s.status = any($4::text[])');
    expect(params[3]).toEqual(ACTIVE_SUBSCRIPTION_STATUSES);
  });

  it('says there is nothing to measure when no request was made', async () => {
    const { db } = adapter((sql) =>
      sql.includes('group by group_key') ? [] : [{ requests: '0', users: '0' }],
    );
    expect(await readUsageBreakdown('model', WINDOW, db)).toEqual({ state: 'empty' });
  });

  it('keeps the totals of the whole window apart from the rows, and flags a cut list', async () => {
    const many = Array.from({ length: 26 }, (_, i) => ({
      group_key: `model-${i}`,
      requests: String(30 - i),
      users: '1',
    }));
    const { db } = adapter((sql) =>
      sql.includes('group by group_key') ? many : [{ requests: '900', users: '12' }],
    );
    const result = await readUsageBreakdown('model', WINDOW, db);
    if (result.state !== 'value') throw new Error('expected a value');
    expect(result.value.rows).toHaveLength(25);
    expect(result.value.truncated).toBe(true);
    expect(result.value.totalRequests).toBe(900);
    expect(result.value.totalUsers).toBe(12);
  });

  it('names a row with no group "unknown"', async () => {
    const { db } = adapter((sql) =>
      sql.includes('group by group_key')
        ? [{ group_key: null, requests: '2', users: '1' }]
        : [{ requests: '2', users: '1' }],
    );
    const result = await readUsageBreakdown('surface', WINDOW, db);
    if (result.state !== 'value') throw new Error('expected a value');
    expect(result.value.rows[0]?.key).toBe('unknown');
    expect(result.value.truncated).toBe(false);
  });
});

describe('readFreePaidSplit', () => {
  it('derives free from the accounts that are not paid', async () => {
    const { db } = adapter(() => [
      { accounts: '10', paid_accounts: '3', active_total: '6', active_paid: '2' },
    ]);
    const split = await readFreePaidSplit(WINDOW, db);
    expect(split.accounts).toEqual({ state: 'value', value: { free: 7, paid: 3 } });
    expect(split.active).toEqual({ state: 'value', value: { free: 4, paid: 2 } });
  });

  it('says nothing to measure for each population that is empty', async () => {
    const { db } = adapter(() => [
      { accounts: '4', paid_accounts: '0', active_total: '0', active_paid: '0' },
    ]);
    const split = await readFreePaidSplit(WINDOW, db);
    expect(split.accounts.state).toBe('value');
    expect(split.active).toEqual({ state: 'empty' });
    const none = await readFreePaidSplit(
      WINDOW,
      adapter(() => [{ accounts: '0', paid_accounts: '0', active_total: '0', active_paid: '0' }])
        .db,
    );
    expect(none.accounts).toEqual({ state: 'empty' });
  });
});

describe('readRetentionByPlan', () => {
  it('reports no rate for an empty cohort rather than zero', async () => {
    const { db } = adapter((_sql, params) =>
      // Only the D7 cohort (cohort start 8 days before `to`) has accounts.
      new Date(params[0] as string).getTime() === NOW.getTime() - 8 * 86_400_000
        ? [{ plan: 'premium', cohort_size: '2', returned_users: '1' }]
        : [],
    );
    const result = await readRetentionByPlan(NOW, db);
    if (result.state !== 'value') throw new Error('expected a value');
    expect(result.value).toEqual([
      {
        plan: 'premium',
        d1: { cohort: 0, returned: 0, rate: null },
        d7: { cohort: 2, returned: 1, rate: 0.5 },
        d30: { cohort: 0, returned: 0, rate: null },
      },
    ]);
  });

  it('is empty when no cohort has an account', async () => {
    expect(await readRetentionByPlan(NOW, adapter(() => []).db)).toEqual({ state: 'empty' });
  });

  it('measures the same cohort days as the headline retention', async () => {
    const { query, db } = adapter(() => []);
    await readRetentionByPlan(NOW, db);
    const starts = query.mock.calls.map(
      ([, params]) => new Date((params as string[])[0] as string),
    );
    expect(
      starts.map((s) => (NOW.getTime() - s.getTime()) / 86_400_000).sort((a, b) => a - b),
    ).toEqual([2, 8, 31]);
  });
});

describe('readClientBreakdown', () => {
  it('counts consented analytics events by the stored label, older rows as unknown', async () => {
    const { db, query } = adapter((sql) =>
      sql.includes('group by 1')
        ? [
            { group_key: 'mobile', events: '6', users: '2' },
            { group_key: 'unknown', events: '3', users: '3' },
          ]
        : [{ events: '9', users: '4' }],
    );
    const result = await readClientBreakdown('deviceClass', WINDOW, db);
    expect(result).toEqual({
      state: 'value',
      value: {
        dimension: 'deviceClass',
        rows: [
          { key: 'mobile', users: 2, events: 6 },
          { key: 'unknown', users: 3, events: 3 },
        ],
        totalUsers: 4,
        totalEvents: 9,
      },
    });
    const [sql, params] = query.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain("coalesce(client_device_class, 'unknown')");
    expect(sql).toContain('from public.product_analytics_events');
    // The third parameter is the platform admin allowlist, empty here (stats-population.ts).
    expect(params).toEqual([WINDOW.from.toISOString(), WINDOW.to.toISOString(), []]);
  });

  it('reads the operating-system column for the os dimension and returns counts only', async () => {
    const { db, query } = adapter((sql) =>
      sql.includes('group by 1')
        ? [{ group_key: 'macos', events: '1', users: '1' }]
        : [{ events: '1', users: '1' }],
    );
    const result = await readClientBreakdown('os', WINDOW, db);
    expect((query.mock.calls[0] as [string])[0]).toContain("coalesce(client_os, 'unknown')");
    expect(JSON.stringify(result)).not.toMatch(/user_id|email|"id"/);
  });

  it('says there is nothing to measure when no event exists', async () => {
    const { db } = adapter((sql) =>
      sql.includes('group by 1') ? [] : [{ events: '0', users: '0' }],
    );
    expect(await readClientBreakdown('os', WINDOW, db)).toEqual({ state: 'empty' });
  });
});
