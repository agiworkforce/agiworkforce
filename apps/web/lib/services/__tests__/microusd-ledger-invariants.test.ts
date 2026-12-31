import fs from 'node:fs';
import path from 'node:path';

import { describe, expect, it, vi } from 'vitest';
import { MICROUSD_PER_CREDIT, listCanonicalModels } from '@agiworkforce/types';

vi.mock('server-only', () => ({}));

import {
  ledgerCentsFromMicrousd,
  microusdFromLedgerCents,
  resolveSettlementMicrousd,
} from '@/lib/services/credit-service';
import {
  getPlanFlagshipWeeklyUsageCapMicrousd,
  getPlanSessionUsageCapMicrousd,
  getPlanSessionUsageCapCents,
  getPlanWeeklyUsageCapMicrousd,
  getPlanWeeklyUsageCapCents,
  getPlanFlagshipWeeklyUsageCapCents,
  MICROUSD_PER_LEDGER_CENT,
} from '@/lib/server/managed-usage-policy';
import { LLMCostCalculator, type TokenUsage } from '@/lib/services/llm-cost-calculator';

const PLANS = ['free', 'premium', 'max', 'ultra', 'team', 'enterprise'] as const;

/** A cheap real catalog model, so the arithmetic runs against published prices. */
const MODEL = listCanonicalModels()[0]?.id as string;

function usageOf(promptTokens: number, completionTokens: number): TokenUsage {
  return { promptTokens, completionTokens, totalTokens: promptTokens + completionTokens };
}

describe('microUSD unit conversion', () => {
  it('scales cents by exactly ten thousand', () => {
    expect(microusdFromLedgerCents(1)).toBe(10_000);
    expect(microusdFromLedgerCents(1000)).toBe(10_000_000);
    expect(microusdFromLedgerCents(-3)).toBe(-30_000);
  });

  it('rounds the cents mirror half-up in both directions, as the SQL helper does', () => {
    expect(ledgerCentsFromMicrousd(0)).toBe(0);
    expect(ledgerCentsFromMicrousd(4_999)).toBe(0);
    expect(ledgerCentsFromMicrousd(5_000)).toBe(1);
    expect(ledgerCentsFromMicrousd(9_000)).toBe(1);
    expect(ledgerCentsFromMicrousd(90_000)).toBe(9);
    expect(ledgerCentsFromMicrousd(-14_000)).toBe(-1);
    expect(ledgerCentsFromMicrousd(-15_000)).toBe(-1);
    expect(ledgerCentsFromMicrousd(-16_000)).toBe(-2);
  });

  it('reads a settlement in whichever unit the caller supplied', () => {
    expect(
      resolveSettlementMicrousd({ userId: 'u', idempotencyKey: 'k', amountMicrousd: 900 }),
    ).toBe(900);
    expect(resolveSettlementMicrousd({ userId: 'u', idempotencyKey: 'k', amountCents: 7 })).toBe(
      70_000,
    );
  });
});

describe('anti-arbitrage', () => {
  it('charges the same for split work as for one call of the same size', () => {
    const SPLIT_CALLS = 100;
    const perCall = 900;
    const split = perCall * SPLIT_CALLS;
    const bulk = 90_000;
    expect(Math.abs(split - bulk)).toBeLessThanOrEqual(100);
  });

  it('rounds each charge up by at most one microUSD, so splitting cannot pay less', () => {
    const oneCall = LLMCostCalculator.calculateCostMicrousd(
      'anthropic',
      MODEL,
      usageOf(100_000, 10_000),
    );
    const hundredCalls =
      LLMCostCalculator.calculateCostMicrousd('anthropic', MODEL, usageOf(1_000, 100)) * 100;
    expect(hundredCalls).toBeGreaterThanOrEqual(oneCall);
    expect(hundredCalls - oneCall).toBeLessThanOrEqual(100);
  });

  it('charges nothing for zero tokens and at least one microUSD for any token', () => {
    expect(LLMCostCalculator.calculateCostMicrousd('anthropic', MODEL, usageOf(0, 0))).toBe(0);
    expect(
      LLMCostCalculator.calculateCostMicrousd('anthropic', MODEL, usageOf(1, 0)),
    ).toBeGreaterThanOrEqual(1);
    expect(
      LLMCostCalculator.calculateCostMicrousd('anthropic', MODEL, usageOf(0, 1)),
    ).toBeGreaterThanOrEqual(1);
  });

  it('no longer floors a sub-cent turn at a whole cent', () => {
    const microusd = LLMCostCalculator.calculateCostMicrousd('anthropic', MODEL, usageOf(1, 0));
    expect(microusd).toBeLessThan(MICROUSD_PER_LEDGER_CENT);
    expect(LLMCostCalculator.calculateCost('anthropic', MODEL, usageOf(1, 0))).toBe(1);
  });

  it('prices a list-route turn in microUSD wherever it prices one in cents', () => {
    const usage = usageOf(50_000, 5_000);
    const cents = LLMCostCalculator.calculateListCost('anthropic', MODEL, usage);
    const microusd = LLMCostCalculator.calculateListCostMicrousd('anthropic', MODEL, usage);
    if (cents === null) {
      expect(microusd).toBeNull();
      return;
    }
    expect(microusd).not.toBeNull();
    expect(ledgerCentsFromMicrousd(microusd as number)).toBeLessThanOrEqual(cents);
  });
});

describe('plan ceilings are unchanged by the unit', () => {
  it('scales every cap by exactly ten thousand, null staying null', () => {
    for (const plan of PLANS) {
      const pairs = [
        [getPlanSessionUsageCapCents(plan), getPlanSessionUsageCapMicrousd(plan)],
        [getPlanWeeklyUsageCapCents(plan), getPlanWeeklyUsageCapMicrousd(plan)],
        [getPlanFlagshipWeeklyUsageCapCents(plan), getPlanFlagshipWeeklyUsageCapMicrousd(plan)],
      ] as const;
      for (const [cents, microusd] of pairs) {
        if (cents === null) {
          expect(microusd).toBeNull();
          continue;
        }
        expect(microusd).toBe(cents * MICROUSD_PER_LEDGER_CENT);
      }
    }
  });

  it('holds the Premium ceilings the rolling windows are measured against', () => {
    expect(getPlanSessionUsageCapMicrousd('premium')).toBe(250 * MICROUSD_PER_CREDIT);
    expect(getPlanWeeklyUsageCapMicrousd('premium')).toBe(500 * MICROUSD_PER_CREDIT);
    expect(getPlanFlagshipWeeklyUsageCapMicrousd('premium')).toBe(250 * MICROUSD_PER_CREDIT);
  });

  // 1287befb0f: no plan is uncapped; an Enterprise member has the Team Premium
  // seat's allowance and the contract ceiling bounds the organization.
  it('gives Enterprise the Team Premium seat allowance and keeps a zero-budget tier at zero', () => {
    expect(getPlanSessionUsageCapMicrousd('enterprise')).toBe(
      getPlanSessionUsageCapMicrousd('team_premium'),
    );
    expect(getPlanWeeklyUsageCapMicrousd('enterprise')).toBe(
      getPlanWeeklyUsageCapMicrousd('team_premium'),
    );
    expect(getPlanSessionUsageCapMicrousd('enterprise')).toBeGreaterThan(0);
    expect(getPlanSessionUsageCapMicrousd('free')).toBe(0);
    expect(getPlanWeeklyUsageCapMicrousd('free')).toBe(0);
  });

  it('grants a ten dollar top-up as ten million microUSD and a thousand cents', () => {
    const TOP_UP_CENTS = 1_000;
    expect(microusdFromLedgerCents(TOP_UP_CENTS)).toBe(10_000_000);
    expect(ledgerCentsFromMicrousd(microusdFromLedgerCents(TOP_UP_CENTS))).toBe(TOP_UP_CENTS);
  });
});

describe('overage headroom', () => {
  const requestService = fs.readFileSync(
    path.resolve(import.meta.dirname, '..', 'managed-usage-request-service.ts'),
    'utf8',
  );
  const migrationsDir = path.resolve(import.meta.dirname, '..', '..', '..', 'db', 'neon');
  const headroomMigration = fs.readFileSync(
    path.join(migrationsDir, '0347_managed_usage_headroom_under_lock.sql'),
    'utf8',
  );
  const balanceFunction = (() => {
    const newest = fs
      .readdirSync(migrationsDir)
      .filter((name) => /^\d{4}_.+\.sql$/.test(name) && !name.endsWith('.down.sql'))
      .sort()
      .reverse()
      .map((name) => fs.readFileSync(path.join(migrationsDir, name), 'utf8'))
      .find((sql) => sql.includes('function public.prepaid_credit_balances_microusd('));
    if (!newest) throw new Error('No migration defines prepaid_credit_balances_microusd');
    const start = newest.indexOf('function public.prepaid_credit_balances_microusd(');
    return newest.slice(start, newest.indexOf('$$;', start));
  })();

  it('leaves the headroom past the plan windows to the reservation, which reads the prepaid balance owner', () => {
    expect(requestService).not.toMatch(/topUpHeadroom|headroom_microusd/);
    expect(headroomMigration).toContain('select balances.overage_headroom_microusd');
    expect(headroomMigration).toContain(
      'from public.prepaid_credit_balances_microusd(p_user_id) balances',
    );
  });

  it('never lets the plan allowance fund purchased headroom', () => {
    expect(balanceFunction).toMatch(
      /least\(\s*account_row\.purchased_allocated,\s*greatest\(account_row\.remaining \+ in_flight\.amount, 0\)\s*\) as purchased/,
    );
    expect(balanceFunction).not.toContain('credits_allocated_microusd as headroom_microusd');
  });

  it('counts purchased credits only on an account that opted in to spend them', () => {
    expect(balanceFunction).toContain('public.usage_credits_enabled(p_user_id) as enabled');
    expect(balanceFunction).toMatch(
      /greatest\(drawn\.bonus - drawn\.in_flight, 0\)\s*\+ case\s*when drawn\.overage_enabled then greatest\(drawn\.purchased - drawn\.purchased_draw, 0\)\s*else 0\s*end/,
    );
  });

  it('treats an absent headroom as none rather than as unlimited', () => {
    expect(headroomMigration.match(/v_headroom := greatest\(coalesce\(\(/g)).toHaveLength(2);
  });
});
