import { describe, expect, it } from 'vitest';
import { PLAN_CREDIT_ALLOWANCES, getPlanCreditAllowance } from '@agiworkforce/types';

describe('PLAN_CREDIT_ALLOWANCES', () => {
  it('pins the public free-tier allowance', () => {
    expect(getPlanCreditAllowance('free')).toEqual({
      monthly: 2_000,
      weekly: 1_800,
      fiveHour: 1_500,
      flagshipWeekly: null,
      unlimited: false,
    });
  });

  it('pins the public basic allowance', () => {
    expect(getPlanCreditAllowance('basic')).toEqual({
      monthly: 800,
      weekly: 200,
      fiveHour: 100,
      flagshipWeekly: 100,
      unlimited: false,
    });
  });

  it('pins the public pro allowance', () => {
    expect(getPlanCreditAllowance('premium')).toEqual({
      monthly: 2_000,
      weekly: 500,
      fiveHour: 250,
      flagshipWeekly: 250,
      unlimited: false,
    });
  });

  it('pins the public max allowance', () => {
    expect(getPlanCreditAllowance('max')).toEqual({
      monthly: 10_000,
      weekly: 2_500,
      fiveHour: 1_250,
      flagshipWeekly: 1_250,
      unlimited: false,
    });
  });

  it('pins the public ultra allowance', () => {
    expect(getPlanCreditAllowance('ultra')).toEqual({
      monthly: 20_000,
      weekly: 5_000,
      fiveHour: Infinity,
      flagshipWeekly: 2_500,
      unlimited: false,
    });
  });

  it('pins the public per-seat team allowance', () => {
    expect(getPlanCreditAllowance('team')).toEqual({
      monthly: 2_000,
      weekly: 500,
      fiveHour: 250,
      flagshipWeekly: 250,
      unlimited: false,
    });
  });

  it('grants nothing for local-only and byok', () => {
    expect(getPlanCreditAllowance('local-only')).toEqual({
      monthly: 0,
      weekly: 0,
      fiveHour: 0,
      flagshipWeekly: null,
      unlimited: false,
    });
    expect(getPlanCreditAllowance('byok')).toEqual({
      monthly: 0,
      weekly: 0,
      fiveHour: 0,
      flagshipWeekly: null,
      unlimited: false,
    });
  });

  it('gives an Enterprise member a finite allowance, never an unlimited one', () => {
    const enterprise = getPlanCreditAllowance('enterprise');
    expect(enterprise.unlimited).toBe(false);
    expect(Number.isFinite(enterprise.monthly)).toBe(true);
    expect(enterprise.monthly).toBe(getPlanCreditAllowance('team_premium').monthly);
  });

  it('covers every plan tier exactly once', () => {
    expect(Object.keys(PLAN_CREDIT_ALLOWANCES).sort()).toEqual(
      [
        'local-only',
        'byok',
        'free',
        'basic',
        'premium',
        'max',
        'ultra',
        'team',
        'team_premium',
        'enterprise',
      ].sort(),
    );
  });
});
