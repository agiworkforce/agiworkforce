import 'server-only';

import { MICROUSD_PER_USD } from '@agiworkforce/types';

import { logger } from '@/lib/logger';

import { readEconomicsSummary } from './economics-summary';
import { readOperatorOverview } from './operator-metrics';
import { readUpgradeWaitlistDemand } from './operator-waitlist';
import { readActiveAccounts, readPaidPlanMix } from './product-metrics';
import { readServiceHealth } from './service-health-metrics';

const MS_PER_DAY = 86_400_000;
export const FOUNDER_KPI_WINDOW_DAYS = 30;

/**
 * Three answers, kept apart: a measured number (zero included), nothing to
 * measure because the population is empty, and a read that failed. Folding the
 * last two together would show an outage as a quiet day.
 */
export type Kpi<T> = { state: 'value'; value: T } | { state: 'empty' } | { state: 'unavailable' };

export interface FounderKpis {
  windowDays: number;
  generatedAt: string;
  signups: Kpi<{ total: number; last7: number; last30: number }>;
  activeAccounts: Kpi<{ daily: number; weekly: number; monthly: number }>;
  paying: Kpi<{ total: number; byPlan: Array<{ plan: string; count: number }> }>;
  money: Kpi<{
    revenueUsd: number | null;
    creditsUsed: number;
    providerCostUsd: number;
    grossMargin: number | null;
  }>;
  toolErrors: Kpi<{ calls: number; failures: number; rate: number }>;
  queues: Kpi<{ queued: number; oldestQueuedAt: string | null }>;
  waitlist: Kpi<{ entries: number; people: number }>;
}

type Read<T> = { ok: true; value: T } | { ok: false };

const UNAVAILABLE = { state: 'unavailable' } as const;
const EMPTY = { state: 'empty' } as const;

async function settle<T>(label: string, read: () => Promise<T>): Promise<Read<T>> {
  try {
    return { ok: true, value: await read() };
  } catch (error) {
    logger.error({ error, kpi: label }, '[founder-kpis] one number could not be read');
    return { ok: false };
  }
}

function value<T>(found: T): Kpi<T> {
  return { state: 'value', value: found };
}

/**
 * The numbers checked every day, each read independently. A failed read blanks
 * its own number, and a failed account count also blanks active accounts and
 * paid plans, whose population it is.
 */
export async function readFounderKpis(now: Date = new Date()): Promise<FounderKpis> {
  const from = new Date(now.getTime() - FOUNDER_KPI_WINDOW_DAYS * MS_PER_DAY);
  const [overview, active, planMix, economics, service, waitlist] = await Promise.all([
    settle('signups', () => readOperatorOverview()),
    settle('active', () => readActiveAccounts(now)),
    settle('paying', () => readPaidPlanMix()),
    settle('money', () => readEconomicsSummary({ from, to: now, groupBy: 'total' })),
    settle('service', () => readServiceHealth(now)),
    settle('waitlist', () => readUpgradeWaitlistDemand()),
  ]);

  // Accounts are the population for signups, activity and paid plans: with
  // none, every one of those is "nothing to measure", not zero.
  const accounts = overview.ok ? overview.value.users.total : null;
  const perAccount = <T>(read: Read<T>): Kpi<T> => {
    if (!read.ok || accounts === null) return UNAVAILABLE;
    return accounts === 0 ? EMPTY : value(read.value);
  };

  let money: FounderKpis['money'] = UNAVAILABLE;
  if (economics.ok) {
    const totals = economics.value.totals;
    const cash = totals.revenue?.cashMicrousd ?? 0;
    money =
      totals.events === 0 && cash === 0
        ? EMPTY
        : value({
            revenueUsd: totals.revenue ? cash / MICROUSD_PER_USD : null,
            creditsUsed: totals.canonicalValueCredits,
            providerCostUsd: totals.cogs.totalMicrousd / MICROUSD_PER_USD,
            grossMargin: totals.contributionMargin,
          });
  }

  let toolErrors: FounderKpis['toolErrors'] = UNAVAILABLE;
  let queues: FounderKpis['queues'] = UNAVAILABLE;
  if (service.ok) {
    const calls = service.value.tools.reduce((sum, row) => sum + row.calls, 0);
    const failures = service.value.tools.reduce((sum, row) => sum + row.failures, 0);
    toolErrors = calls === 0 ? EMPTY : value({ calls, failures, rate: failures / calls });
    const waiting = service.value.queues
      .map((row) => row.oldestWaitingAt)
      .filter((at): at is string => at !== null)
      .sort();
    queues =
      service.value.queues.length === 0
        ? EMPTY
        : value({
            queued: service.value.queues.reduce((sum, row) => sum + row.depth, 0),
            oldestQueuedAt: waiting[0] ?? null,
          });
  }

  return {
    windowDays: FOUNDER_KPI_WINDOW_DAYS,
    generatedAt: now.toISOString(),
    signups: perAccount(
      overview.ok
        ? {
            ok: true,
            value: {
              total: overview.value.users.total,
              last7: overview.value.users.last7,
              last30: overview.value.users.last30,
            },
          }
        : overview,
    ),
    activeAccounts: perAccount(active),
    paying: perAccount(
      planMix.ok
        ? {
            ok: true,
            value: {
              total: planMix.value.reduce((sum, row) => sum + row.count, 0),
              byPlan: planMix.value,
            },
          }
        : planMix,
    ),
    money,
    toolErrors,
    queues,
    waitlist: waitlist.ok
      ? value({ entries: waitlist.value.total, people: waitlist.value.people })
      : UNAVAILABLE,
  };
}
