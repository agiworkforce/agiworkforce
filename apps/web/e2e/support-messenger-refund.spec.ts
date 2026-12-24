import { expect, test } from '@playwright/test';
import { BILLING_PLAN_PRICING } from '@agiworkforce/types';

import { captureConsoleIssues } from './support-console-capture';
import { signInAsPersona, type SupportPersona } from './support-harness';
import {
  STRIPE_TEST_SKIP_REASON,
  dismissCookieBanner,
  localDb,
  payOnStripeCheckout,
  stripeTest,
  stripeTestModeReady,
  waitForDb,
} from './stripe-test-helpers';

/**
 * Journey 3: a customer who bought by mistake gets a refund through the
 * support messenger. It buys Premium in Stripe TEST mode with the published test
 * card, asks the assistant for a refund, checks that the card shows the
 * server's amount, charge and consequence and asks once more before it runs,
 * confirms, and reads the refund back from the local database and from
 * Stripe. It moves test money, so it runs only for the paid persona that
 * exists for it, only against a test-mode key and a local database, and only
 * when AGI_SUPPORT_ACCEPT_PAYMENT=1 is set by whoever holds the request to run
 * it. A run uses one to three assistant turns.
 */
const PERSONA = (process.env['SUPPORT_REFUND_PERSONA'] ?? 'customer-paid-a') as SupportPersona;
const ACCEPT_PAYMENT = process.env['AGI_SUPPORT_ACCEPT_PAYMENT'] === '1';
const OUT = process.env['SUPPORT_EVIDENCE_DIR'] ?? 'test-results/support-messenger-refund';
const REFUND_ASK = 'I bought Premium today by mistake and I want a refund.';
const DEV_ONLY_OVERLAYS = '.tsqd-open-btn-container{display:none!important}';

// llm-guardrail-allow: only the persona created for refunds may buy and be refunded; any other account is refused.
test.skip(
  PERSONA !== 'customer-paid-a',
  'The refund journey buys and refunds a test charge; only the customer-paid-a persona may run it',
);
// llm-guardrail-allow: opt-in acceptance journey that moves Stripe test money; it runs only when AGI_SUPPORT_ACCEPT_PAYMENT=1 is set on purpose, never in CI.
test.skip(
  !ACCEPT_PAYMENT,
  'Stops before the purchase: set AGI_SUPPORT_ACCEPT_PAYMENT=1 to buy in Stripe test mode and confirm the refund',
);
// llm-guardrail-allow: needs an sk_test key, a local database, AGI_STRIPE_TEST_CHECKOUT=1 and stripe listen; absent in CI by design.
test.skip(!stripeTestModeReady(), STRIPE_TEST_SKIP_REASON);
test.use({
  viewport: { width: 1440, height: 900 },
  colorScheme: 'dark',
  reducedMotion: 'reduce',
  storageState: { cookies: [], origins: [] },
});

test('a mistaken purchase is refunded through the messenger, verified in the database and in Stripe', async ({
  page,
}, testInfo) => {
  const reportIssues = captureConsoleIssues(page, testInfo);
  test.setTimeout(480_000);
  const plan = BILLING_PLAN_PRICING.premium.label;
  const userId = await signInAsPersona(page, PERSONA);

  await page.goto('/pricing');
  await dismissCookieBanner(page);
  await page.getByRole('button', { name: `Get ${plan}` }).click();
  await payOnStripeCheckout(page);
  await expect(page.getByRole('heading', { level: 1, name: `Welcome to ${plan}` })).toBeVisible({
    timeout: 120_000,
  });
  await waitForDb<{ plan_tier: string; status: string }>(
    `select plan_tier, status from subscriptions where user_id = '${userId}'`,
    (rows) => rows.some((row) => row.plan_tier === 'premium' && row.status === 'active'),
  );
  await page.screenshot({ path: `${OUT}/1-purchased.png` });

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
  await dialog.getByRole('textbox', { name: 'Message support' }).fill(REFUND_ASK);
  await dialog.getByRole('button', { name: 'Send message', exact: true }).click();

  const card = dialog.locator('[data-support-action]').last();
  await expect(card).toBeVisible({ timeout: 120_000 });
  await page.screenshot({ path: `${OUT}/2-card-offered.png` });

  await card.getByRole('button', { name: 'Review and confirm' }).click();
  const confirm = card.getByRole('button', { name: /^Confirm: / });
  await expect(confirm).toBeVisible({ timeout: 30_000 });
  // What the customer confirms is the server's: the amount, the charge and what happens next.
  const facts = await card.locator('dt').allInnerTexts();
  expect(facts.length, 'the card names the facts it rests on').toBeGreaterThan(0);
  await expect(card.locator('dl')).toContainText(/\$\s?\d/u);
  await expect(card.locator('ul')).not.toBeEmpty();
  await expect(card).toContainText('This cannot be undone once it runs.');
  await page.screenshot({ path: `${OUT}/3-card-confirming.png` });

  await confirm.click();
  const sure = page.getByRole('alertdialog');
  await expect(sure).toBeVisible();
  for (const effect of await card.locator('ul li').allInnerTexts()) {
    await expect(sure).toContainText(effect);
  }
  await page.screenshot({ path: `${OUT}/4-irreversible-confirmation.png` });
  await sure.getByRole('button').filter({ hasNotText: 'Cancel' }).click();

  const refunded = dialog.locator('[data-event="refund_update"]').last();
  await expect(refunded).toBeVisible({ timeout: 120_000 });
  await page.screenshot({ path: `${OUT}/5-refund-event.png` });

  const [request] = await waitForDb<{
    status: string;
    requested_via: string;
    stripe_refund_id: string | null;
    charge_id: string;
    refund_amount_cents: number | null;
  }>(
    `select status, requested_via, stripe_refund_id, charge_id, refund_amount_cents
       from billing_refund_requests where user_id = '${userId}'
      order by created_at desc limit 1`,
    (rows) => rows[0]?.status === 'refunded',
    120_000,
  );
  expect(request?.requested_via).toBe('support_assistant');
  expect(request?.stripe_refund_id).toBeTruthy();
  const refunds = await stripeTest().refunds.list({ charge: request?.charge_id ?? '', limit: 10 });
  const stripeRefund = refunds.data.find((refund) => refund.id === request?.stripe_refund_id);
  expect(stripeRefund?.status).toBe('succeeded');
  expect(stripeRefund?.amount).toBe(request?.refund_amount_cents);
  test.info().annotations.push({
    type: 'refund',
    description: JSON.stringify({
      refund: request?.stripe_refund_id,
      amount: stripeRefund?.amount,
      currency: stripeRefund?.currency,
      consoleIssues: reportIssues(),
      remaining: localDb<{ status: string }>(
        `select status from subscriptions where user_id = '${userId}'`,
      ),
    }),
  });
});
