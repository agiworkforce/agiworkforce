import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import {
  BILLING_PERIOD_NOT_RENEWED_CODE,
  billingPeriodLapsed,
  handleBillingPeriodLapsed,
} from './request-processor';
import { SubscriptionService } from '@/lib/services/subscription-service';

const NOW = new Date('2026-10-19T10:00:00.000Z');

describe('a paid period that ended without renewing', () => {
  it('is lapsed only when no credit account covers now and the period end has passed', () => {
    const ended = { current_period_end: new Date('2026-10-19T08:57:55.000Z') };
    expect(billingPeriodLapsed(ended, null, NOW)).toBe(true);
    expect(billingPeriodLapsed(ended, { account_id: null }, NOW)).toBe(true);
    expect(billingPeriodLapsed(ended, { account_id: 'acct-1' }, NOW)).toBe(false);
    expect(
      billingPeriodLapsed({ current_period_end: new Date('2026-11-19T00:00:00Z') }, null, NOW),
    ).toBe(false);
    expect(billingPeriodLapsed(undefined, null, NOW)).toBe(false);
  });

  it('refuses with the reason instead of claiming the budget was used up', async () => {
    const response = handleBillingPeriodLapsed({
      current_period_end: new Date('2026-10-19T08:57:55.000Z'),
      plan_tier: 'max_15x',
    } as Parameters<typeof handleBillingPeriodLapsed>[0]);

    expect(response.status).toBe(402);
    const body = JSON.stringify(await response.json());
    expect(body).toContain(BILLING_PERIOD_NOT_RENEWED_CODE);
    expect(body).toContain('billing period ended on Oct 19, 2026 and has not renewed yet');
    expect(body).not.toContain('Usage budget exhausted');
  });
});

function storedRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'subscription-1',
    user_id: 'user-1',
    plan_tier: 'basic',
    status: 'active',
    current_period_start: '2026-10-19T00:00:00.000Z',
    current_period_end: '2026-11-19T00:00:00.000Z',
    cancel_at_period_end: false,
    stripe_customer_id: null,
    stripe_subscription_id: null,
    stripe_price_id: null,
    apple_original_transaction_id: null,
    google_purchase_token: null,
    plan_catalog_version: null,
    ...overrides,
  };
}

async function gateAnswer(overrides: Record<string, unknown>) {
  const db = { query: vi.fn(async () => [storedRow(overrides)]) } as never;
  const subscription = await SubscriptionService.getSubscription(db, 'user-1');
  return {
    subscription,
    lapsed: billingPeriodLapsed(subscription ?? undefined, null),
  };
}

describe('the billing period gate on a plan read from the database', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-26T10:00:00.000Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('lets a hand-granted plan whose stored period ended on Nov 19 keep working', async () => {
    const { lapsed, subscription } = await gateAnswer({});
    expect(lapsed).toBe(false);
    expect(subscription?.current_period_end.toISOString()).toBe('2026-12-19T00:00:00.000Z');
  });

  it('lets a hand-granted plan with no period dates keep working', async () => {
    expect(
      (await gateAnswer({ current_period_start: null, current_period_end: null })).lapsed,
    ).toBe(false);
  });

  it('still refuses a Stripe plan whose period ended without renewing, naming the date', async () => {
    const { lapsed, subscription } = await gateAnswer({
      stripe_subscription_id: 'sub_1P0AbCdEfGhIjKlMnOpQrSt',
    });
    expect(lapsed).toBe(true);

    const response = handleBillingPeriodLapsed(subscription ?? undefined);
    expect(response.status).toBe(402);
    const body = JSON.stringify(await response.json());
    expect(body).toContain(BILLING_PERIOD_NOT_RENEWED_CODE);
    expect(body).toContain('billing period ended on Nov 19, 2026 and has not renewed yet');
  });

  it('still refuses a store plan, a hand-granted plan set to end and a cancelled one', async () => {
    expect((await gateAnswer({ apple_original_transaction_id: 'apple-tx-1' })).lapsed).toBe(true);
    expect((await gateAnswer({ google_purchase_token: 'play-token-1' })).lapsed).toBe(true);
    expect((await gateAnswer({ cancel_at_period_end: true })).lapsed).toBe(true);
    expect((await gateAnswer({ status: 'canceled' })).lapsed).toBe(true);
  });
});
