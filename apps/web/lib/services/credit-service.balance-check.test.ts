import { describe, expect, it } from 'vitest';
import { creditBalanceHasAvailableMicrousd, type CreditBalance } from './credit-service';

function balance(overrides: Partial<CreditBalance> = {}): CreditBalance {
  return {
    account_id: 'acct-1',
    period_start: '2026-11-21T00:00:00.000Z',
    period_end: '2026-12-21T00:00:00.000Z',
    credits_allocated_microusd: 4_000_000,
    credits_used_microusd: 1_290_000,
    credits_remaining_microusd: 2_710_000,
    // What get_credit_balance_microusd returns: 30% of the allocation, never counted into.
    daily_limit_microusd: 1_200_000,
    daily_used_microusd: 0,
    daily_remaining_microusd: 1_200_000,
    credits_allocated_cents: 400,
    credits_used_cents: 129,
    credits_remaining_cents: 271,
    ...overrides,
  };
}

describe('creditBalanceHasAvailableMicrousd', () => {
  it('holds what the period balance can hold, above the retired daily column', () => {
    expect(creditBalanceHasAvailableMicrousd(balance(), 1_638_680)).toBe(true);
  });

  it('refuses what the period balance cannot hold', () => {
    expect(creditBalanceHasAvailableMicrousd(balance(), 2_710_001)).toBe(false);
    expect(creditBalanceHasAvailableMicrousd(balance(), 2_710_000)).toBe(true);
  });

  it('refuses without a period account or for a negative amount', () => {
    expect(creditBalanceHasAvailableMicrousd(null, 1)).toBe(false);
    expect(creditBalanceHasAvailableMicrousd(balance({ account_id: '' }), 1)).toBe(false);
    expect(creditBalanceHasAvailableMicrousd(balance(), -1)).toBe(false);
  });
});
