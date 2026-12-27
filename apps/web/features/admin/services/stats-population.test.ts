// @vitest-environment node
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

interface Captured {
  sql: string;
  params: readonly unknown[];
}

const captured = vi.hoisted(() => [] as Captured[]);

// A recording handle that, like the real one, refuses a nested transaction.
const fakeDb = vi.hoisted(() => ({
  query: async (sql: string, params: readonly unknown[] = []) => {
    captured.push({ sql: String(sql), params });
    return [];
  },
  execute: async (sql: string, params: readonly unknown[] = []) => {
    captured.push({ sql: String(sql), params });
    return 0;
  },
  transaction: async () => {
    throw new Error('Nested transactions are not supported by this handle');
  },
}));

vi.mock('@/lib/server/neon-db', () => ({ getNeonDb: () => fakeDb }));
vi.mock('@/lib/server/settings-registry', () => ({ readSettingStrict: async () => null }));

import type { DatabaseAdapter } from '@agiworkforce/data-layer';

import * as costRollups from '@/lib/services/cost-rollups';

import * as councilMetrics from './council-metrics';
import * as economicsSummary from './economics-summary';
import * as founderKpis from './founder-kpis';
import * as operatorMetrics from './operator-metrics';
import * as overviewStats from './overview-stats';
import { OVERVIEW_SECTIONS, planOverview } from './overview-stats-plan';
import * as productMetrics from './product-metrics';
import { COUNTED_ACCOUNT_MARKER, countedAccount, platformAdminIds } from './stats-population';
import * as usageBreakdown from './usage-breakdown';

const db = fakeDb as unknown as DatabaseAdapter;
const NOW = new Date('2026-12-10T12:00:00.000Z');
const WINDOW = { from: new Date('2026-11-10T12:00:00.000Z'), to: NOW };
const ADMIN_IDS = ['user_ceo', 'user_platform_admin'];

/**
 * Every file in the statistics services directory, sorted into one of three
 * lists. A new file fails the first test until someone decides which list it
 * belongs to, so a statistic cannot ship that counts staff and test accounts
 * by accident.
 */
const COUNTS_CUSTOMERS = [
  'council-metrics.ts',
  'economics-summary.ts',
  'founder-kpis.ts',
  'operator-metrics.ts',
  'overview-stats.ts',
  'product-metrics.ts',
  'usage-breakdown.ts',
] as const;

const NOT_A_POPULATION_STATISTIC: Record<string, string> = {
  'account-plans.ts': 'the plan of the accounts it is handed; counts nothing',
  'admin-security-client.ts': 'browser client; runs no query',
  'broken-rollup.ts': 'work queues (new feedback, open tickets): every row needs handling',
  'content-report-queue-client.ts': 'browser client; runs no query',
  'feedback-inbox.ts': 'the feedback queue: every report needs handling',
  'founder-accounts.ts': 'one account looked up by staff, staff and test accounts included',
  'founder-console-client.ts': 'browser client; runs no query',
  'founder-feedback.ts': 'the feedback queue: every report needs handling',
  'operator-counted-write.ts': 'write helper; counts nothing',
  'operator-field-filters.ts': 'response filter; runs no query',
  'operator-upgrade-access.ts': 'upgrade-access administration; counts nothing',
  'operator-waitlist.ts': 'waitlist entries are addresses waiting for access, not accounts',
  'overview-stats-plan.ts': 'which sections a role may read; runs no query',
  'route-economics.ts': 'route prices and health from the registry and in-process snapshots',
  'routing-health-metrics.ts': 'route health snapshots, not accounts',
  'service-health-metrics.ts': 'service failures: a failure is a failure whoever hit it',
  'stats-population.ts': 'the exclusion helper itself',
  'usage-promotions-switch.ts': 'a setting switch; counts nothing',
};

/**
 * Statistics that should count customers only and do not yet, with the reason.
 * Each entry is an open defect, not an exemption.
 */
const NOT_YET_EXCLUDED: Record<string, string> = {
  'operator-cost-metrics.ts':
    'STAFF-CONSOLE-MONEY-MISMATCH-01: Money reads the cogs_summary and task_economics database functions; excluding staff and test accounts there needs a migration',
};

/** Tables keyed by an account, whose rows a customer statistic must filter. */
const ACCOUNT_TABLES =
  /public\.(profiles|subscriptions|provider_cost_events|product_analytics_events|credit_transactions|cogs_adjustments|web_conversations|token_credits|mobile_iap_transactions|councils|council_agents|council_tasks)\b/;

/** Queries that read an account table on purpose without the filter, by a phrase they contain. */
const QUERY_EXEMPTIONS: ReadonlyArray<{ contains: string; reason: string }> = [
  {
    contains: 'provider_cost_reconciliation_days',
    reason: 'compared with provider reports, which include staff traffic',
  },
  {
    contains: 'coalesce(e.task_ref, e.session_id) as operation_id',
    reason: 'the cost loop alarm: a staff or test run that loops still needs stopping',
  },
];

function serviceFiles(): string[] {
  const directory = path.dirname(new URL(import.meta.url).pathname);
  return readdirSync(directory)
    .filter((name) => name.endsWith('.ts') && !/\.test\.ts$/.test(name))
    .sort();
}

beforeEach(() => {
  captured.length = 0;
  vi.stubEnv('AGI_PLATFORM_ADMIN_USER_IDS', ADMIN_IDS.join(', '));
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('countedAccount', () => {
  it('excludes active staff roles, registered test accounts and the admin allowlist, and keeps null', () => {
    const sql = countedAccount('e.user_id', '$7');
    expect(sql).toContain(COUNTED_ACCOUNT_MARKER);
    expect(sql).toContain('e.user_id is null or');
    expect(sql).toContain('e.user_id = any($7::text[])');
    expect(sql).toMatch(/public\.staff_roles[\s\S]*revoked_at is null/);
    expect(sql).toMatch(/public\.test_accounts[\s\S]*removed_at is null/);
  });

  it('refuses anything that is not a column reference or a placeholder', () => {
    expect(() => countedAccount('p.id; drop table profiles', '$1')).toThrow();
    // A bare column would bind to staff_roles.user_id inside the subquery.
    expect(() => countedAccount('user_id', '$1')).toThrow();
    expect(() => countedAccount('p.id', '1')).toThrow();
    expect(() => countedAccount('p.id', '$0')).toThrow();
  });

  it('reads the allowlist the platform admin guard reads', () => {
    expect(platformAdminIds()).toEqual(ADMIN_IDS);
    expect(platformAdminIds('')).toEqual([]);
  });
});

describe('every statistics service is classified', () => {
  it('lists each file in the services directory exactly once', () => {
    const classified = [
      ...COUNTS_CUSTOMERS,
      ...Object.keys(NOT_A_POPULATION_STATISTIC),
      ...Object.keys(NOT_YET_EXCLUDED),
    ].sort();
    expect(new Set(classified).size).toBe(classified.length);
    expect(serviceFiles()).toEqual(classified);
  });

  it('has every service that counts customers use the helper', () => {
    const directory = path.dirname(new URL(import.meta.url).pathname);
    for (const file of COUNTS_CUSTOMERS) {
      const source = readFileSync(path.join(directory, file), 'utf8');
      // founder-kpis and overview-stats compose the readers checked below.
      if (file === 'founder-kpis.ts' || file === 'overview-stats.ts') continue;
      expect(source, file).toContain('countedAccount(');
    }
  });
});

/** The modules whose readers count customers, by the name a reader is listed under. */
const COUNTED_MODULES: Record<string, Record<string, unknown>> = {
  'cost-rollups': costRollups,
  'council-metrics': councilMetrics,
  'economics-summary': economicsSummary,
  'founder-kpis': founderKpis,
  'operator-metrics': operatorMetrics,
  'overview-stats': overviewStats,
  'product-metrics': productMetrics,
  'usage-breakdown': usageBreakdown,
};

const READER_NAME = /^(read|summarize|detect|rollUp)[A-Z]/;

/** Every exported reader of a counted module, run against the recording handle. */
const READERS: Record<string, () => Promise<unknown>> = {
  'cost-rollups.readCostRollup': async () => {
    for (const dimension of costRollups.COST_ROLLUP_DIMENSIONS) {
      await costRollups.readCostRollup({ ...WINDOW, dimension, db });
    }
  },
  'cost-rollups.readCostOperations': () =>
    costRollups.readCostOperations({ ...WINDOW, dimension: 'capability', now: NOW, db }),
  'council-metrics.readCouncilReport': () =>
    councilMetrics.readCouncilReport({ ...WINDOW, now: NOW, db }),
  'economics-summary.readEconomicsSummary': async () => {
    for (const groupBy of economicsSummary.ECONOMICS_GROUPINGS) {
      await economicsSummary.readEconomicsSummary({ ...WINDOW, groupBy, db });
    }
  },
  'founder-kpis.readFounderKpis': () => founderKpis.readFounderKpis(NOW),
  'operator-metrics.readOperatorOverview': () => operatorMetrics.readOperatorOverview(db),
  'operator-metrics.readRecentUsers': () => operatorMetrics.readRecentUsers(50, db),
  'overview-stats.readOverviewStats': () =>
    overviewStats.readOverviewStats(
      planOverview(() => true, true),
      OVERVIEW_SECTIONS,
      30,
      NOW,
      db,
    ),
  'product-metrics.readActiveAccounts': () => productMetrics.readActiveAccounts(NOW, db),
  'product-metrics.readPaidPlanMix': () => productMetrics.readPaidPlanMix(db),
  'product-metrics.readProductMetrics': () => productMetrics.readProductMetrics({ ...WINDOW, db }),
  'product-metrics.rollUpProductMetrics': () => productMetrics.rollUpProductMetrics(NOW, db),
  'usage-breakdown.readUsageBreakdown': async () => {
    for (const dimension of usageBreakdown.USAGE_DIMENSIONS) {
      await usageBreakdown.readUsageBreakdown(dimension, WINDOW, db);
    }
  },
  'usage-breakdown.readClientBreakdown': async () => {
    for (const dimension of usageBreakdown.CLIENT_DIMENSIONS) {
      await usageBreakdown.readClientBreakdown(dimension, WINDOW, db);
    }
  },
  'usage-breakdown.readFreePaidSplit': () => usageBreakdown.readFreePaidSplit(WINDOW, db),
  'usage-breakdown.readRetentionByPlan': () => usageBreakdown.readRetentionByPlan(NOW, db),
};

/** Readers in a counted module that are not population statistics, with the reason. */
const EXEMPT_READERS: Record<string, string> = {
  'cost-rollups.detectCostLoops': 'the cost loop alarm, which reads every account',
};

describe('every account-keyed statistic query counts customers only', () => {
  it('runs every exported reader of the modules that count customers', () => {
    const exported = Object.entries(COUNTED_MODULES).flatMap(([name, module]) =>
      Object.entries(module)
        .filter(([key, value]) => typeof value === 'function' && READER_NAME.test(key))
        .map(([key]) => `${name}.${key}`),
    );
    const listed = [...Object.keys(READERS), ...Object.keys(EXEMPT_READERS)];
    expect(exported.sort()).toEqual(listed.sort());
  });

  it('applies the filter, bound to the allowlist, to each query that reads an account table', async () => {
    for (const read of Object.values(READERS)) await read();

    const accountQueries = captured.filter(
      ({ sql }) =>
        ACCOUNT_TABLES.test(sql) &&
        !QUERY_EXEMPTIONS.some((exemption) => sql.includes(exemption.contains)),
    );
    expect(accountQueries.length).toBeGreaterThan(20);

    const unfiltered = accountQueries.filter(({ sql }) => !sql.includes(COUNTED_ACCOUNT_MARKER));
    expect(unfiltered.map(({ sql }) => sql.replace(/\s+/g, ' ').slice(0, 160))).toEqual([]);

    for (const { sql, params } of accountQueries) {
      const placeholders = [...sql.matchAll(/= any\((\$\d+)::text\[\]\)\)\s*\n\s*and not exists/g)]
        .map((match) => Number(match[1]?.slice(1)))
        .filter((index) => Number.isInteger(index));
      expect(placeholders.length, sql).toBeGreaterThan(0);
      for (const index of placeholders) {
        expect(params[index - 1], `parameter $${index} in ${sql.slice(0, 120)}`).toEqual(ADMIN_IDS);
      }
    }
  });
});
