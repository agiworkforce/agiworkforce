import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const query = vi.hoisted(() => vi.fn());
const execute = vi.hoisted(() => vi.fn());
vi.mock('@/lib/server/neon-db', () => ({
  getStripeWebhookDb: vi.fn(),
  getNeonDb: () => ({ query, execute }),
}));

import { resetUserUsage } from '@/features/admin/services/operator-metrics';

/**
 * Admission counts the 5-hour and weekly windows only from the account's latest
 * `reset` row (0396). A period counter at 0 does not mean the windows are
 * empty: a renewed period starts at 0 while last week's deductions still sit
 * in the weekly window. "Reset usage" must write the row either way.
 */
describe('resetUserUsage', () => {
  beforeEach(() => {
    query.mockReset();
    execute.mockReset();
    execute.mockResolvedValue(1);
  });

  const resetRows = () => execute.mock.calls.filter(([sql]) => String(sql).includes("'reset'"));

  it('writes the reset row the windows count from even when the period counter is 0', async () => {
    query.mockResolvedValue([{ id: 'tc-1', credits_used_cents: 0, credits_used_microusd: '0' }]);

    await expect(resetUserUsage('user_1', 'operator_1')).resolves.toEqual({
      reset: true,
      clearedCredits: 0,
    });

    expect(resetRows()).toHaveLength(1);
    expect(resetRows()[0]?.[1]).toEqual([
      'user_1',
      'tc-1',
      0,
      JSON.stringify({ reason: 'operator_dashboard_reset', actor_id: 'operator_1' }),
    ]);
  });

  it('records what it cleared from a used period', async () => {
    query.mockResolvedValue([
      { id: 'tc-1', credits_used_cents: 2386, credits_used_microusd: '23860000' },
    ]);

    const result = await resetUserUsage('user_1', 'operator_1');

    expect(result.reset).toBe(true);
    expect(result.clearedCredits).toBeGreaterThan(0);
    expect(resetRows()[0]?.[1]?.[2]).toBe(2386);
  });

  it('writes nothing for an account with no open period', async () => {
    query.mockResolvedValue([]);

    await expect(resetUserUsage('user_1', 'operator_1')).resolves.toEqual({
      reset: false,
      clearedCredits: 0,
    });
    expect(execute).not.toHaveBeenCalled();
  });
});

describe('resetUserUsage on a handed-in handle', () => {
  it('reads and writes through the handle it is given, so a limit can count in the same transaction', async () => {
    const handle = {
      query: vi
        .fn()
        .mockResolvedValue([{ id: 'tc-1', credits_used_cents: 5, credits_used_microusd: '50000' }]),
      execute: vi.fn().mockResolvedValue(1),
    };
    query.mockReset();
    execute.mockReset();

    await resetUserUsage('user_1', 'operator_1', handle as never);

    expect(handle.query).toHaveBeenCalledTimes(1);
    expect(handle.execute).toHaveBeenCalledTimes(2);
    expect(query).not.toHaveBeenCalled();
    expect(execute).not.toHaveBeenCalled();
  });
});
