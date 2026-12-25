import { expect, test } from '@playwright/test';
import { BILLING_PLAN_PRICING } from '@agiworkforce/types';

import { signInAsPersona, type SupportPersona } from './support-harness';
import {
  STRIPE_TEST_SKIP_REASON,
  completeAgeConfirmation,
  dismissCookieBanner,
  localDb,
  payOnStripeCheckout,
  stripeTest,
  stripeTestModeReady,
  waitForDb,
} from './stripe-test-helpers';

/**
 * Acceptance journey 2: "my payment succeeded but my account still shows Free".
 * The customer buys Premium in Stripe TEST mode while the webhook forwarder to
 * this server is paused (the operator pauses it before the run), so Stripe
 * holds a paid subscription and the account has none. The customer asks the
 * support assistant, which must read the subscription, run the resync action
 * and report the verified plan. Runs only for customer-paid-b, a test-mode key,
 * a local database and AGI_SUPPORT_ACCEPT_PAYMENT=1.
 */
const PERSONA: SupportPersona = 'customer-paid-b';
const ACCEPT_PAYMENT = process.env['AGI_SUPPORT_ACCEPT_PAYMENT'] === '1';
const REUSE_MISMATCH = process.env['SUPPORT_J2_REUSE_MISMATCH'] === '1';
const OUT =
  process.env['SUPPORT_EVIDENCE_DIR'] ?? 'test-results/support-acceptance-paid-not-active';
const ASK = 'I paid for Premium but my account still shows Free.';
const DEV_ONLY_OVERLAYS = '.tsqd-open-btn-container{display:none!important}';

// llm-guardrail-allow: opt-in acceptance journey that buys in Stripe test mode; it needs an sk_test key, a local database, AGI_STRIPE_TEST_CHECKOUT=1 and AGI_SUPPORT_ACCEPT_PAYMENT=1, and is run on purpose, not in CI.
test.skip(
  !ACCEPT_PAYMENT,
  'Stops before the purchase: set AGI_SUPPORT_ACCEPT_PAYMENT=1 to buy in Stripe test mode',
);
// llm-guardrail-allow: the same opt-in journey refuses to run without a Stripe test-mode key and a local database.
test.skip(!stripeTestModeReady(), STRIPE_TEST_SKIP_REASON);
test.use({
  viewport: { width: 1440, height: 900 },
  colorScheme: 'dark',
  reducedMotion: 'reduce',
  storageState: { cookies: [], origins: [] },
});

function activeBasic(userId: string): boolean {
  return localDb<{ plan_tier: string; status: string }>(
    `select plan_tier, status from subscriptions where user_id = '${userId}'`,
  ).some((row) => row.plan_tier === 'premium' && row.status === 'active');
}

test('a paid plan the webhook never applied is found and applied by the assistant', async ({
  page,
}) => {
  test.setTimeout(480_000);
  const plan = BILLING_PLAN_PRICING.premium.label;
  const userId = await signInAsPersona(page, PERSONA);
  await completeAgeConfirmation(page);
  expect(activeBasic(userId), 'the account starts without an active Premium plan').toBe(false);

  if (REUSE_MISMATCH) {
    // A rerun on the state a previous run left: Stripe already holds the paid
    // subscription that this database never received, so nothing is bought again.
    const paid = await stripeTest().subscriptions.search({
      query: `status:'active' AND metadata['user_id']:'${userId}'`,
    });
    expect(paid.data.length, 'Stripe holds the earlier paid subscription').toBeGreaterThan(0);
  } else {
    await page.goto('/pricing');
    await dismissCookieBanner(page);
    await page.getByRole('button', { name: `Get ${plan}` }).click();
    await payOnStripeCheckout(page);
    await page.waitForURL((url) => url.host.startsWith('localhost'), { timeout: 120_000 });
    await page.waitForTimeout(15_000);
    await page.screenshot({ path: `${OUT}/1-after-checkout.png` });
  }
  expect(
    activeBasic(userId),
    'with the forwarder paused the account must still be without Premium; otherwise the mismatch was not reproduced',
  ).toBe(false);

  await expect(async () => {
    await page.goto('/help', { waitUntil: 'domcontentloaded' });
  }).toPass({ timeout: 30_000 });
  await page.addStyleTag({ content: DEV_ONLY_OVERLAYS });
  await page.getByRole('button', { name: 'Open product support', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Product support', exact: true });
  await expect(dialog).toBeVisible({ timeout: 30_000 });
  if (await dialog.getByRole('button', { name: 'Back to support home' }).isVisible()) {
    await dialog.getByRole('button', { name: 'Back to support home' }).click();
  }
  await dialog.getByRole('button', { name: /send us a message/i }).click();
  await dialog.getByRole('textbox', { name: 'Message support' }).fill(ASK);
  await dialog.getByRole('button', { name: 'Send message', exact: true }).click();

  const applied = dialog.locator('[data-event="action_completed"]').last();
  await expect(applied).toBeVisible({ timeout: 180_000 });
  await page.screenshot({ path: `${OUT}/2-resynced.png` });

  await waitForDb<{ plan_tier: string; status: string }>(
    `select plan_tier, status from subscriptions where user_id = '${userId}'`,
    (rows) => rows.some((row) => row.plan_tier === 'premium' && row.status === 'active'),
    60_000,
  );
  const runs = localDb<{ tool: string; status: string }>(
    `select t.tool, t.status from support_tool_runs t
       join support_handoff_sessions s on s.id = t.session_id
      where s.owner_user_id = '${userId}' order by t.started_at`,
  );
  expect(runs.some((run) => run.tool === 'billing.subscription')).toBe(true);
  expect(
    runs.some((run) => run.tool === 'billing.resync_subscription' && run.status === 'succeeded'),
  ).toBe(true);
  test.info().annotations.push({ type: 'tool-runs', description: JSON.stringify(runs) });
});
