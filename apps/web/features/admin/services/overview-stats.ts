import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { MICROUSD_PER_USD } from '@agiworkforce/types';

import { getNeonDb } from '@/lib/server/neon-db';
import { logger } from '@/lib/logger';

import { readBrokenRollup, type BrokenRollup } from './broken-rollup';
import { readEconomicsSummary } from './economics-summary';
import type { Kpi } from './founder-kpis';
import type { OverviewPlan, OverviewSection } from './overview-stats-plan';
import {
  readClientBreakdown,
  readFreePaidSplit,
  readRetentionByPlan,
  readUsageBreakdown,
  statisticsWindow,
  type ClientBreakdown,
  type ClientDimension,
  type FreePaidCounts,
  type PlanRetention,
  type UsageBreakdown,
  type UsageDimension,
} from './usage-breakdown';

/**
 * The statistics a viewer's plan opens, in one answer: who uses the product, what
 * they use, what it earns and costs, and what is broken. All of it is aggregate.
 * Each statistic is read on its own and says "nothing to measure" when it has no
 * population, or "could not be read" when its reader failed.
 */
export interface PeopleStats {
  readonly accounts?: Kpi<FreePaidCounts>;
  readonly active?: Kpi<FreePaidCounts>;
  readonly retention?: Kpi<PlanRetention[]>;
}

export interface MoneyStats {
  /** Present only for a viewer who reads revenue. */
  readonly revenueUsd?: number | null;
  readonly grossMargin?: number | null;
  /** Present only for a viewer who reads provider cost. */
  readonly providerCostUsd?: number;
  readonly creditsUsed?: number;
}

export interface OverviewStats {
  readonly generatedAt: string;
  readonly windowDays: number;
  readonly sections: readonly OverviewSection[];
  readonly people?: PeopleStats;
  readonly usage?: Partial<Record<UsageDimension, Kpi<UsageBreakdown>>>;
  /** Advisory device class and operating system, from consented analytics events only. */
  readonly clientUsage?: Partial<Record<ClientDimension, Kpi<ClientBreakdown>>>;
  readonly money?: Kpi<MoneyStats>;
  /** Which money figures the viewer may read, so a page draws a card only for those. */
  readonly moneyView?: { readonly revenue: boolean; readonly providerCost: boolean };
  readonly broken?: BrokenRollup;
}

async function measured<T>(label: string, read: () => Promise<Kpi<T>>): Promise<Kpi<T>> {
  try {
    return await read();
  } catch (error) {
    logger.error({ error, statistic: label }, '[overview-stats] one statistic could not be read');
    return { state: 'unavailable' };
  }
}

async function readMoney(
  plan: OverviewPlan['money'],
  window: { from: Date; to: Date },
  db: DatabaseAdapter,
): Promise<Kpi<MoneyStats>> {
  const { totals } = await readEconomicsSummary({ ...window, groupBy: 'total', db });
  const cash = totals.revenue?.cashMicrousd ?? 0;
  if (totals.events === 0 && cash === 0) return { state: 'empty' };
  return {
    state: 'value',
    value: {
      ...(plan.revenue
        ? {
            revenueUsd: totals.revenue ? cash / MICROUSD_PER_USD : null,
            grossMargin: totals.contributionMargin,
          }
        : {}),
      ...(plan.providerCost
        ? {
            providerCostUsd: totals.cogs.totalMicrousd / MICROUSD_PER_USD,
            creditsUsed: totals.canonicalValueCredits,
          }
        : {}),
    },
  };
}

/** Reads exactly what `plan` opens, over the `days` window ending at `now`. */
export async function readOverviewStats(
  plan: OverviewPlan,
  sections: readonly OverviewSection[],
  requestedDays: number | null,
  now: Date = new Date(),
  db: DatabaseAdapter = getNeonDb(),
): Promise<OverviewStats> {
  const window = statisticsWindow(requestedDays, now);
  const wants = (section: OverviewSection) => sections.includes(section);

  const needsSplit = wants('people') && (plan.people.accounts || plan.people.active);
  const [split, retention, usage, clientUsage, money, broken] = await Promise.all([
    needsSplit
      ? readFreePaidSplit(window, db).catch((error: unknown) => {
          logger.error({ error }, '[overview-stats] the free and paid split could not be read');
          return null;
        })
      : undefined,
    wants('people') && plan.people.retention
      ? measured('retention', () => readRetentionByPlan(window.to, db))
      : undefined,
    wants('usage')
      ? Promise.all(
          plan.usage.map(
            async (dimension) =>
              [
                dimension,
                await measured(`usage-${dimension}`, () =>
                  readUsageBreakdown(dimension, window, db),
                ),
              ] as const,
          ),
        )
      : undefined,
    wants('usage')
      ? Promise.all(
          plan.clientUsage.map(
            async (dimension) =>
              [
                dimension,
                await measured(`usage-${dimension}`, () =>
                  readClientBreakdown(dimension, window, db),
                ),
              ] as const,
          ),
        )
      : undefined,
    wants('money') && (plan.money.revenue || plan.money.providerCost)
      ? measured('money', () => readMoney(plan.money, window, db))
      : undefined,
    wants('broken') ? readBrokenRollup(plan.broken, now, db) : undefined,
  ]);

  const unavailable = { state: 'unavailable' } as const;
  const people: PeopleStats | undefined = wants('people')
    ? {
        ...(plan.people.accounts ? { accounts: split ? split.accounts : unavailable } : {}),
        ...(plan.people.active ? { active: split ? split.active : unavailable } : {}),
        ...(retention ? { retention } : {}),
      }
    : undefined;

  return {
    generatedAt: now.toISOString(),
    windowDays: window.days,
    sections: sections.filter((section) => wants(section)),
    ...(people ? { people } : {}),
    ...(usage ? { usage: Object.fromEntries(usage) as OverviewStats['usage'] } : {}),
    ...(clientUsage && clientUsage.length > 0
      ? { clientUsage: Object.fromEntries(clientUsage) as OverviewStats['clientUsage'] }
      : {}),
    ...(money ? { money, moneyView: { ...plan.money } } : {}),
    ...(broken ? { broken } : {}),
  };
}
