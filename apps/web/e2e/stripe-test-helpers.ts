import { execFileSync } from 'node:child_process';

import { expect, type Page } from '@playwright/test';
import Stripe from 'stripe';

import { ensureDevAccountUser } from '../scripts/dev-accounts/clerk';
import { mintSignInTicketFor, signInWithTicket } from './qa-capability-harness';

/**
 * Shared steps for the Stripe test-mode billing journeys. Every helper refuses
 * to run unless the configured Stripe key is a test-mode key and the database
 * is the local one, so a journey can never touch a live customer.
 */

const STRIPE_TEST_KEY_PREFIXES = ['sk_test_', 'rk_test_'];
const LOCAL_DATABASE = /^postgres(ql)?:\/\/[^@]*@(localhost|127\.0\.0\.1)(:\d+)?\//;
const PSQL = process.env['AGI_QA_PSQL'] ?? 'psql';

/** Stripe's published test cards: https://docs.stripe.com/testing */
export const TEST_CARDS = {
  succeeds: '4242 4242 4242 4242',
  requires3ds: '4000 0027 6000 3184',
  declined: '4000 0000 0000 0002',
  attachesThenFailsLater: '4000 0000 0000 0341',
} as const;

export function stripeTestModeReady(): boolean {
  const key = process.env['STRIPE_SECRET_KEY'] ?? '';
  return (
    STRIPE_TEST_KEY_PREFIXES.some((prefix) => key.startsWith(prefix)) &&
    process.env['AGI_STRIPE_TEST_CHECKOUT'] === '1' &&
    LOCAL_DATABASE.test(process.env['DATABASE_URL'] ?? '')
  );
}

export const STRIPE_TEST_SKIP_REASON =
  'Runs only with a Stripe test-mode key, a local DATABASE_URL, AGI_STRIPE_TEST_CHECKOUT=1 and stripe listen forwarding to the server';

export function stripeTest(): Stripe {
  if (!stripeTestModeReady()) throw new Error(STRIPE_TEST_SKIP_REASON);
  return new Stripe(process.env['STRIPE_SECRET_KEY'] as string);
}

/** Rows from the local test database as JSON objects. */
export function localDb<T = Record<string, unknown>>(sql: string): T[] {
  if (!stripeTestModeReady()) throw new Error(STRIPE_TEST_SKIP_REASON);
  const wrapped = `select coalesce(json_agg(row_to_json(q)), '[]'::json) from (${sql}) q`;
  const out = execFileSync(PSQL, [process.env['DATABASE_URL'] as string, '-Atc', wrapped], {
    encoding: 'utf8',
  });
  return JSON.parse(out.trim() || '[]') as T[];
}

export async function waitForDb<T = Record<string, unknown>>(
  sql: string,
  accept: (rows: T[]) => boolean,
  timeoutMs = 60_000,
): Promise<T[]> {
  let rows: T[] = [];
  await expect
    .poll(
      () => {
        rows = localDb<T>(sql);
        return accept(rows);
      },
      { timeout: timeoutMs, intervals: [500, 1_000, 2_000] },
    )
    .toBe(true);
  return rows;
}

/**
 * A fresh development-instance account for one scenario, created on first use
 * with Clerk's +clerk_test address (no mail is sent), then signed in.
 */
export async function signInAsScenarioAccount(page: Page, scenario: string): Promise<string> {
  const secret = process.env['CLERK_SECRET_KEY'] ?? '';
  if (!secret.startsWith('sk_test_')) throw new Error('CLERK_SECRET_KEY must be a development key');
  const { userId } = await ensureDevAccountUser(secret, {
    name: `qa-billing-${scenario}`,
    purpose: `Stripe test-mode billing journey: ${scenario}`,
    plan: 'free',
    billing: 'none',
  });
  await signInWithTicket(page, await mintSignInTicketFor(userId));
  await completeAgeConfirmation(page);
  return userId;
}

/**
 * A new account finishes onboarding once, as a real user does after signing
 * up: it confirms its age, then accepts the terms, and lands in the app.
 */
export async function completeAgeConfirmation(page: Page): Promise<void> {
  await page.goto('/chat');
  const age = page.getByRole('heading', { name: 'Confirm your age' });
  const terms = page.getByRole('heading', { name: 'Finish signing in' });
  const deadline = Date.now() + 120_000;
  while (Date.now() < deadline) {
    await page.waitForLoadState('domcontentloaded');
    if (!new URL(page.url()).pathname.startsWith('/login/complete')) {
      if (await age.isVisible().catch(() => false)) continue;
      return;
    }
    if (await age.isVisible().catch(() => false)) {
      await page
        .getByRole('textbox', { name: 'Your age' })
        .or(page.getByRole('spinbutton', { name: 'Your age' }))
        .first()
        .fill('30');
      await page.getByRole('button', { name: 'Continue' }).click();
      await expect(age).toBeHidden({ timeout: 30_000 });
    } else if (await terms.isVisible().catch(() => false)) {
      const agree = page.getByRole('checkbox', { name: /I agree to the/ });
      if (!(await agree.isChecked())) await agree.check();
      await page.getByRole('button', { name: 'Continue' }).click();
      await page.waitForURL((url) => !url.pathname.startsWith('/login/complete'), {
        timeout: 60_000,
      });
    } else {
      await page.waitForTimeout(1_000);
    }
  }
  throw new Error('Onboarding did not finish within two minutes');
}

export async function dismissCookieBanner(page: Page): Promise<void> {
  const necessaryOnly = page.getByRole('button', { name: 'Necessary only' });
  if (await necessaryOnly.isVisible().catch(() => false)) await necessaryOnly.click();
}

export const STRIPE_CHECKOUT_URL = /^https:\/\/checkout\.stripe\.com\//;

/**
 * Fills Stripe's hosted checkout with a test card and a test address, then
 * submits it. The payment form renders inside Stripe's embedded Elements frame.
 */
export async function payOnStripeCheckout(page: Page, card: string = TEST_CARDS.succeeds) {
  await page.waitForURL(STRIPE_CHECKOUT_URL, { timeout: 90_000, waitUntil: 'commit' });
  const withoutLink = page.getByText('Pay without Link');
  if (await withoutLink.isVisible({ timeout: 3_000 }).catch(() => false)) await withoutLink.click();
  const form = page.frameLocator('iframe[src*="elements-inner-habanero"]');
  const number = form.locator('#payment-numberInput');
  if (!(await number.isVisible({ timeout: 5_000 }).catch(() => false))) {
    await form.getByText('Card', { exact: true }).first().click();
  }
  await number.fill(card);
  await form.locator('#payment-expiryInput').fill('12 / 34');
  await form.locator('#payment-cvcInput').fill('123');
  const linkOptIn = form.locator('#payment-linkOptInInput');
  if (await linkOptIn.isChecked().catch(() => false)) await linkOptIn.uncheck();
  // A returning customer's saved billing details show as a summary, not a form.
  const name = form.locator('#billingAddress-nameInput');
  if (await name.isVisible({ timeout: 5_000 }).catch(() => false)) {
    await name.fill('QA Test');
    await form.locator('#billingAddress-countryInput').selectOption('US');
    await form.locator('#billingAddress-addressLine1Input').fill('354 Oyster Point Blvd');
    await form.locator('#billingAddress-addressLine1Input').press('Escape');
    await form.locator('#billingAddress-localityInput').fill('South San Francisco');
    await form.locator('#billingAddress-administrativeAreaInput').selectOption('CA');
    await form.locator('#billingAddress-postalCodeInput').fill('94080');
  }
  const terms = form.locator('#paymentForm-termsOfServiceConsentInput');
  if (await terms.count()) {
    // The consent input is visually hidden over the wallet list, so a pointer click can select a
    // wallet such as Amazon Pay instead; the keyboard toggles the input itself.
    if (!(await terms.isChecked())) await terms.press('Space');
    await expect(terms).toBeChecked();
  }
  await form.getByTestId('payment-form-submit-button').click();
  if (process.env['AGI_STRIPE_DEBUG_SHOTS']) {
    for (const second of [3, 8, 15]) {
      await page.waitForTimeout(second === 3 ? 3_000 : 5_000);
      await page.screenshot({
        path: `${process.env['AGI_STRIPE_DEBUG_SHOTS']}/after-submit-${second}s.png`,
      });
    }
  }
}

/** Completes Stripe's test-mode 3D Secure challenge when one appears. */
export async function completeTestAuthentication(page: Page, approve = true): Promise<void> {
  const challenge = page
    .frameLocator('iframe[name^="__privateStripeFrame"]')
    .frameLocator('iframe#challengeFrame')
    .getByRole('button', { name: approve ? /complete/i : /fail/i });
  await challenge.click({ timeout: 60_000 });
}
