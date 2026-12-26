import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { FREE_ALLOWANCE_CHANGES_AT, freeManagedUsageLimit } from '@agiworkforce/types';

const MICROUSD_PER_CREDIT = 5_000;

const sql = readFileSync(join(__dirname, '0462_free_plan_open_to_every_account.sql'), 'utf8');

function setValue(column: string): number {
  const match = new RegExp(`${column}\\s*=\\s*(\\d+)`).exec(sql);
  if (!match?.[1]) throw new Error(`0462 does not set ${column}`);
  return Number(match[1]);
}

describe('0462 free plan open to every account', () => {
  it('seeds the Free windows the plan table had until its allowance changed', () => {
    const free = freeManagedUsageLimit(new Date(Date.parse(FREE_ALLOWANCE_CHANGES_AT) - 1));
    expect(setValue('provisional_five_hour_microusd')).toBe(
      (free.fiveHourCredits ?? 0) * MICROUSD_PER_CREDIT,
    );
    expect(setValue('provisional_weekly_microusd')).toBe(free.weeklyCredits * MICROUSD_PER_CREDIT);
    expect(setValue('provisional_monthly_microusd')).toBe(
      free.monthlyCredits * MICROUSD_PER_CREDIT,
    );
  });

  it('seeds a shared daily stop that scales under the owner ceiling (D-2026-12-02-08)', () => {
    const OWNER_CEILING_MICROUSD = 25_000_000;
    const ceiling = setValue('limit_microusd');
    const perAccount = setValue('per_active_account_microusd');
    const floor = setValue('floor_microusd');
    expect(ceiling).toBeLessThanOrEqual(OWNER_CEILING_MICROUSD);
    expect(perAccount).toBeGreaterThan(0);
    expect(floor).toBeLessThanOrEqual(ceiling);
    // No single account can trip the stop alone: the floor is above one
    // account's short Free window.
    expect(floor).toBeGreaterThan(setValue('provisional_five_hour_microusd'));
    expect(sql).toMatch(
      /public_free_day_ceiling\s+check \(funding_class <> 'public_free' or period <> 'day' or limit_microusd <= 25000000\)/,
    );
  });

  it('rolls back to refusing every account outside the cohort under the release code', () => {
    const down = readFileSync(
      join(__dirname, 'down', '0462_free_plan_open_to_every_account.down.sql'),
      'utf8',
    );
    // A null mode reads as OUTSIDE_COHORT_DEFAULT_MODE, 'provisional_free', in
    // the code that ships with 0462, so the reversal must name the mode.
    expect(down).toMatch(/outside_cohort_mode = 'waitlist_only'/);
    expect(down).not.toMatch(/outside_cohort_mode = null/);
  });

  it('opens the outside-cohort path and turns the cohort off', () => {
    expect(sql).toMatch(/outside_cohort_mode\s*=\s*'provisional_free'/);
    expect(sql).toMatch(/cohort_enabled\s*=\s*false/);
  });
});
