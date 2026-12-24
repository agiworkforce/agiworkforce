import { expect, test } from '@playwright/test';
import { BILLING_PLAN_PRICING } from '@agiworkforce/types';

import { revokeHarnessSessions } from './qa-capability-harness';
import {
  STRIPE_TEST_SKIP_REASON,
  dismissCookieBanner,
  payOnStripeCheckout,
  signInAsScenarioAccount,
  stripeTest,
  stripeTestModeReady,
  waitForDb,
} from './stripe-test-helpers';

test.describe('paid checkout in Stripe test mode', () => {
  // llm-guardrail-allow: opt-in Stripe test-mode billing QA; it needs an sk_test key, a local database and AGI_STRIPE_TEST_CHECKOUT=1, and is run on purpose, not in CI.
  test.skip(!stripeTestModeReady(), STRIPE_TEST_SKIP_REASON);
  test.afterAll(revokeHarnessSessions);

  test('a Free account buys Premium and comes back on Premium', async ({ page }) => {
    test.setTimeout(300_000);
    const plan = BILLING_PLAN_PRICING.premium.label;
    const userId = await signInAsScenarioAccount(page, 'free-to-basic-8');

    await page.goto('/pricing');
    await dismissCookieBanner(page);
    await page.getByRole('button', { name: `Get ${plan}` }).click();
    await payOnStripeCheckout(page);

    await expect(page.getByRole('heading', { level: 1, name: `Welcome to ${plan}` })).toBeVisible({
      timeout: 120_000,
    });
    await page.screenshot({
      path: test.info().outputPath('billing-after-purchase.png'),
      fullPage: true,
    });

    const [row] = await waitForDb<{
      plan_tier: string;
      status: string;
      stripe_subscription_id: string;
    }>(
      `select plan_tier, status, stripe_subscription_id from subscriptions where user_id = '${userId}'`,
      (rows) => rows.some((r) => r.plan_tier === 'premium' && r.status === 'active'),
    );
    const subscription = await stripeTest().subscriptions.retrieve(row!.stripe_subscription_id);
    expect(subscription.status).toBe('active');
    expect(subscription.items.data[0]?.price.lookup_key).toBe('agi_premium_monthly');
    await expect(page.getByText(plan).first()).toBeVisible();
  });
});
