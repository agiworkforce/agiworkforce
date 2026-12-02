import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { MANAGED_USAGE_LIMITS } from '@agiworkforce/types';

const MICROUSD_PER_CREDIT = 5_000;

const sql = readFileSync(join(__dirname, '0462_free_plan_open_to_every_account.sql'), 'utf8');

function setValue(column: string): number {
  const match = new RegExp(`${column}\\s*=\\s*(\\d+)`).exec(sql);
  if (!match?.[1]) throw new Error(`0462 does not set ${column}`);
  return Number(match[1]);
}

describe('0462 free plan open to every account', () => {
  it('gives every Free account exactly the Free plan windows the plan table owns', () => {
    const free = MANAGED_USAGE_LIMITS.free;
    expect(setValue('provisional_five_hour_microusd')).toBe(
      (free.fiveHourCredits ?? 0) * MICROUSD_PER_CREDIT,
    );
    expect(setValue('provisional_weekly_microusd')).toBe(free.weeklyCredits * MICROUSD_PER_CREDIT);
    expect(setValue('provisional_monthly_microusd')).toBe(
      free.monthlyCredits * MICROUSD_PER_CREDIT,
    );
  });

  it('opens the outside-cohort path and turns the cohort off', () => {
    expect(sql).toMatch(/outside_cohort_mode\s*=\s*'provisional_free'/);
    expect(sql).toMatch(/cohort_enabled\s*=\s*false/);
  });
});
