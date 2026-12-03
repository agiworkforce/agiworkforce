import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  sendBillingNotice: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', () => ({
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/services/billing-notice-service', () => ({
  sendBillingNotice: mocks.sendBillingNotice,
}));

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import {
  PURCHASED_CREDIT_EXPIRY_RULES,
  WEB_PURCHASED_CREDIT_EXPIRY_RULE,
} from '@agiworkforce/types';
import { remindExpiringPurchasedCredits } from '../purchased-credit-expiry-service';

const PURCHASE_ID = '11111111-1111-4111-8111-111111111111';

/** A due purchase under the schedule whose first parameter is `country` (or the web default's country list). */
function database(due: 'JP' | 'web' = 'JP'): DatabaseAdapter {
  const query = vi.fn(async (sql: string, params?: unknown[]) => {
    if (sql.includes('from public.expiring_credit_purchases')) {
      const isWebSchedule = Array.isArray(params?.[0]);
      if ((due === 'web') !== isWebSchedule) return [];
      return [
        {
          id: PURCHASE_ID,
          user_id: 'user-1',
          expires_at: '2026-11-01T00:00:00.000Z',
          created_at: '2026-05-01T00:00:00.000Z',
        },
      ];
    }
    if (sql.includes('prepaid_credit_lots_microusd')) {
      return [{ lot_id: PURCHASE_ID, remaining_microusd: '5000000' }];
    }
    return [];
  });
  return { query, execute: vi.fn(async () => undefined) } as unknown as DatabaseAdapter;
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.sendBillingNotice.mockResolvedValue({ recorded: true, emailed: true, settled: true });
});

describe('remindExpiringPurchasedCredits', () => {
  it('states the expiry period of the rule that matched the purchase', async () => {
    expect(PURCHASED_CREDIT_EXPIRY_RULES.find((rule) => rule.country === 'JP')?.months).toBe(6);

    const summary = await remindExpiringPurchasedCredits(database(), 10);

    expect(summary.reminded).toBeGreaterThan(0);
    expect(mocks.sendBillingNotice).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        message: expect.stringContaining(
          'Credits bought in Japan expire 6 months after purchase, so use them before that date.',
        ),
      }),
    );
  });

  it('reminds a web pack 30 days ahead, naming the 12-month web rule (owner decision 2026-12-02)', async () => {
    const db = database('web');

    const summary = await remindExpiringPurchasedCredits(db, 10);

    expect(summary).toMatchObject({ reminded: 1, failed: 0 });
    const webQuery = vi
      .mocked(db.query)
      .mock.calls.find(([, params]) => Array.isArray((params as unknown[] | undefined)?.[0]));
    expect(webQuery?.[0]).toContain('purchase_row.purchase_country <> all($1::text[])');
    expect(webQuery?.[1]).toEqual([['JP'], WEB_PURCHASED_CREDIT_EXPIRY_RULE.reminderDays, 11]);
    expect(WEB_PURCHASED_CREDIT_EXPIRY_RULE.reminderDays).toBe(30);
    expect(mocks.sendBillingNotice).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        message: expect.stringContaining(
          'Credits bought on the web expire 12 months after purchase, so use them before that date.',
        ),
      }),
    );
  });

  it('reminds a Japanese pack 7 days ahead', async () => {
    const db = database('JP');

    await remindExpiringPurchasedCredits(db, 10);

    const japanQuery = vi.mocked(db.query).mock.calls.find(([, params]) => params?.[0] === 'JP');
    expect(japanQuery?.[1]).toEqual(['JP', 7, 11]);
  });

  it('marks the purchases reminded once the notice is settled', async () => {
    const db = database();

    const summary = await remindExpiringPurchasedCredits(db, 10);

    expect(summary).toMatchObject({ reminded: 1, failed: 0 });
    expect(db.execute).toHaveBeenCalledTimes(1);
    expect(vi.mocked(db.execute).mock.calls[0]?.[0]).toContain('set reminded_at = now()');
  });

  it('leaves the purchases unreminded and counts the failure while a configured email can still be retried', async () => {
    mocks.sendBillingNotice.mockResolvedValue({ recorded: true, emailed: false, settled: false });
    const db = database();

    const summary = await remindExpiringPurchasedCredits(db, 10);

    expect(summary).toMatchObject({ reminded: 0, failed: 1 });
    expect(db.execute).not.toHaveBeenCalled();
  });
});
