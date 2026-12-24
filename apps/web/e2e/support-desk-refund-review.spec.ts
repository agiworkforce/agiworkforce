import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

import { expect, test, type Page } from '@playwright/test';
import { BILLING_PLAN_PRICING } from '@agiworkforce/types';

import {
  csrfToken,
  openPersonaContext,
  signInAsPersona,
  completeStepUpDialog,
  stepUp,
  type SupportPersona,
} from './support-harness';
import { refundDecisionStepUpTarget } from '../lib/support/tickets/step-up-targets';
import { revokeHarnessSessions } from './qa-capability-harness';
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
 * J7, refund review, in two browser contexts on a running dev server. customer-paid-a
 * has used its discretionary refund for the day, so a second mistaken purchase is
 * assessed as needing review: the customer buys Premium in Stripe TEST mode, asks the
 * assistant for a refund and confirms the card, and the conversation says the request
 * is awaiting review (never "refunded") while a refund_review case opens. The CEO then
 * reads the request in the desk's refund review and approves it with a fresh step-up,
 * ending the plan. The customer's thread gets the refund_update; the request is
 * refunded by an operator; Stripe holds exactly one succeeded refund for the charge; a
 * second approval changes nothing; the outbox holds one refund_update row.
 *
 * It moves test money: only customer-paid-a, only a test-mode key and a local database,
 * and only when AGI_SUPPORT_ACCEPT_PAYMENT=1 is set by whoever holds the request to run
 * it. Uses one to three assistant turns.
 */

const BASE_URL = process.env['PLAYWRIGHT_BASE_URL'] ?? 'http://localhost:3200';
const PERSONA = (process.env['SUPPORT_REFUND_PERSONA'] ?? 'customer-paid-a') as SupportPersona;
const ACCEPT_PAYMENT = process.env['AGI_SUPPORT_ACCEPT_PAYMENT'] === '1';
// Rerun from a refund request a previous run left awaiting review, without buying again.
const REUSE_PENDING = process.env['SUPPORT_J7_REUSE_PENDING'] === '1';
/** ui (default): the CEO clicks Refund in the desk; api: the decision route is called directly. */
const DECIDE_IN_UI = process.env['SUPPORT_J7_DECIDE'] !== 'api';
const OUT = process.env['SUPPORT_EVIDENCE_DIR'] ?? null;
const REFUND_ASK = 'I bought Premium again today by mistake. Please refund it.';
const DEV_ONLY_OVERLAYS = '.tsqd-open-btn-container{display:none!important}';

test.describe.configure({ mode: 'serial' });

async function shot(page: Page, name: string): Promise<void> {
  if (!OUT) return;
  mkdirSync(OUT, { recursive: true });
  await page.screenshot({ path: join(OUT, `${name}.png`) });
}

async function postWithStepUp(
  page: Page,
  path: string,
  body: unknown,
  stepUpToken: string,
): Promise<{ status: number; json: unknown }> {
  const csrf = await csrfToken(page);
  return page.evaluate(
    async ({ path, body, csrf, stepUpToken }) => {
      const response = await fetch(path, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'content-type': 'application/json',
          'x-csrf-token': csrf,
          'x-step-up-token': stepUpToken,
        },
        body: JSON.stringify(body),
      });
      return {
        status: response.status,
        json: (await response.json().catch(() => null)) as unknown,
      };
    },
    { path, body, csrf, stepUpToken },
  );
}

test('the signed-out refund review page and decision route refuse a visitor', async ({
  request,
}) => {
  const page = await request.fetch(`${BASE_URL}/api/support/staff/refund-reviews`);
  expect([401, 403, 404]).toContain(page.status());
  const decision = await request.fetch(
    `${BASE_URL}/api/support/staff/refund-reviews/00000000-0000-4000-8000-000000000000/decision`,
    { method: 'POST', headers: { 'content-type': 'application/json' }, data: {} },
  );
  expect([401, 403, 404]).toContain(decision.status());
});

test.describe('the paid refund review journey', () => {
  // llm-guardrail-allow: opt-in acceptance journey that buys and refunds in Stripe test mode; it needs an sk_test key, a local database and AGI_SUPPORT_ACCEPT_PAYMENT=1, and is run on purpose, not in CI.
  test.skip(
    PERSONA !== 'customer-paid-a',
    'The refund review journey buys and refunds a test charge; only customer-paid-a may run it',
  );
  // llm-guardrail-allow: the purchase is made only when the person running the journey says so.
  test.skip(
    !ACCEPT_PAYMENT,
    'Stops before the purchase: set AGI_SUPPORT_ACCEPT_PAYMENT=1 to buy in Stripe test mode',
  );
  // llm-guardrail-allow: Stripe test mode must be configured locally; the journey never runs against a live key.
  test.skip(!stripeTestModeReady(), STRIPE_TEST_SKIP_REASON);
  test.use({
    viewport: { width: 1440, height: 900 },
    colorScheme: 'dark',
    reducedMotion: 'reduce',
  });

  test.afterAll(async () => {
    await revokeHarnessSessions();
  });

  test('a refund that needs review is approved once by the CEO and reaches the customer', async ({
    browser,
  }) => {
    test.setTimeout(600_000);
    const plan = BILLING_PLAN_PRICING.premium.label;

    // The customer buys Premium in test mode.
    const customerContext = await browser.newContext({
      baseURL: BASE_URL,
      storageState: { cookies: [], origins: [] },
    });
    const page = await customerContext.newPage();
    const staff = await openPersonaContext(browser, 'ceo', BASE_URL);
    try {
      const userId = await signInAsPersona(page, PERSONA);
      await completeAgeConfirmation(page);
      if (!REUSE_PENDING) {
        if (process.env['SUPPORT_J7_PURCHASE'] === 'api') {
          // The checkout page is journey 3's subject; here a returning customer's checkout
          // layout is not what is under test, so the plan is bought through the Stripe test
          // API with Stripe's test card, and the webhook applies it as it would after checkout.
          const stripe = stripeTest();
          const [owner] = localDb<{ customer: string | null }>(
            `select coalesce(p.stripe_customer_id, s.stripe_customer_id) as customer
               from profiles p left join subscriptions s on s.user_id = p.id
              where p.id = '${userId}'`,
          );
          const customer = owner?.customer;
          expect(customer, 'the persona has a Stripe test customer from journey 3').toBeTruthy();
          const prices = await stripe.prices.list({
            lookup_keys: ['agi_premium_monthly'],
            active: true,
            limit: 1,
          });
          const method = await stripe.paymentMethods.attach('pm_card_visa', {
            customer: customer as string,
          });
          await stripe.customers.update(customer as string, {
            invoice_settings: { default_payment_method: method.id },
          });
          await stripe.subscriptions.create({
            customer: customer as string,
            items: [{ price: prices.data[0]!.id }],
            metadata: { user_id: userId, plan_tier: 'premium', qa: 'support-j7' },
          });
        } else {
          await page.goto('/pricing');
          await dismissCookieBanner(page);
          await page.getByRole('button', { name: `Get ${plan}` }).click();
          await payOnStripeCheckout(page);
          await expect(
            page.getByRole('heading', { level: 1, name: `Welcome to ${plan}` }),
          ).toBeVisible({
            timeout: 120_000,
          });
        }
        await waitForDb<{ plan_tier: string; status: string }>(
          `select plan_tier, status from subscriptions where user_id = '${userId}'`,
          (rows) => rows.some((row) => row.plan_tier === 'premium' && row.status === 'active'),
        );
        await shot(page, '1-purchased');

        // The customer asks the assistant for a refund and confirms the card.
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
        await card.getByRole('button', { name: 'Review and confirm' }).click();
        const confirm = card.getByRole('button', { name: /^Confirm: / });
        await expect(confirm).toBeVisible({ timeout: 30_000 });
        await shot(page, '2-card-confirming');
        await confirm.click();
        const sure = page.getByRole('alertdialog');
        await expect(sure).toBeVisible();
        await sure.getByRole('button').filter({ hasNotText: 'Cancel' }).click();

        // Awaiting review, never "refunded"; a refund_review case opens.
        const update = dialog.locator('[data-event="refund_update"]').last();
        await expect(update).toBeVisible({ timeout: 120_000 });
        await expect(update).toContainText(/review|billing team decides/i);
        await expect(update).not.toContainText(/refunded/i);
        await shot(page, '3-awaiting-review');
      }

      const [request] = await waitForDb<{
        id: string;
        status: string;
        assessment: string;
        charge_id: string;
        support_ticket_id: string | null;
        support_session_id: string | null;
      }>(
        `select id, status, assessment, charge_id, support_ticket_id, support_session_id
           from billing_refund_requests where user_id = '${userId}'
          order by created_at desc limit 1`,
        (rows) => rows[0]?.support_ticket_id !== null && rows[0]?.status === 'pending',
        120_000,
      );
      expect(request?.assessment).toBe('needs_review');
      const ticketId = request?.support_ticket_id as string;
      const conversationId = request?.support_session_id as string;
      const [ticket] = localDb<{ escalation_reason: string; category: string }>(
        `select escalation_reason, category from support_tickets where id = '${ticketId}'`,
      );
      expect(ticket?.escalation_reason).toBe('refund_review');

      // The CEO reads it in the desk: assessment, transaction and history.
      await staff.page.emulateMedia({ colorScheme: 'dark' });
      await staff.page.goto('/admin/support/refunds', { waitUntil: 'domcontentloaded' });
      await expect(staff.page.getByText('Loading refund reviews')).toHaveCount(0, {
        timeout: 60_000,
      });
      const [session] = localDb<{ reference_id: string }>(
        `select reference_id from support_handoff_sessions where id = '${conversationId}'`,
      );
      const reviewCard = staff.page
        .locator('article')
        .filter({ hasText: session?.reference_id ?? ticketId })
        .first();
      await expect(reviewCard).toBeVisible({ timeout: 60_000 });
      // Staff read labels, not stored codes.
      await expect(reviewCard).toContainText("Needs a person's decision");
      await expect(reviewCard).not.toContainText('needs_review');
      await shot(staff.page, '4-desk-refund-review');
      await staff.page.goto(`/admin/support?case=${ticketId}`, { waitUntil: 'domcontentloaded' });
      await expect(staff.page.getByRole('heading', { name: 'Refunds' })).toBeVisible({
        timeout: 60_000,
      });
      await shot(staff.page, '5-desk-case-history');

      // Approve, ending the plan, with a fresh step-up bound to the request.
      const decisionPath = `/api/support/staff/refund-reviews/${ticketId}/decision`;
      const note = 'Refunded: the second purchase was a mistake.';
      if (DECIDE_IN_UI) {
        // As a reviewer does it: the note, the end-plan box, Refund, the confirmation
        // naming the consequence, then the product's own identity check.
        await staff.page.goto('/admin/support/refunds', { waitUntil: 'domcontentloaded' });
        const card = staff.page
          .locator('article')
          .filter({ hasText: session?.reference_id ?? ticketId })
          .first();
        await expect(card).toBeVisible({ timeout: 60_000 });
        await card.getByLabel('Note to the customer').fill(note);
        await card.getByLabel('Also end the plan this payment covers, at once').check();
        await card.getByRole('button', { name: 'Refund', exact: true }).click();
        const sure = staff.page.getByRole('alertdialog');
        await expect(sure).toContainText('A refund cannot be undone.');
        await expect(sure).toContainText('Their plan ends at once.');
        await shot(staff.page, '5b-desk-refund-confirm');
        await sure.getByRole('button', { name: 'Refund', exact: true }).click();
        // The identity check appears only when the CEO's sign-in is older than the
        // action's freshness window; either way the decision must then land.
        const decided = card.getByText(/^Refund(ed\.| sent\.)/);
        const stepUpPath = await completeStepUpDialog(staff.page, 'ceo', { done: decided });
        test.info().annotations.push({ type: 'step-up', description: stepUpPath });
        await expect(decided).toBeVisible({ timeout: 120_000 });
        await shot(staff.page, '5c-desk-refund-decided');
        // A decided request offers no second Refund.
        await expect(card.getByRole('button', { name: 'Refund', exact: true })).toHaveCount(0);
      } else {
        const decision = {
          requestId: request?.id,
          decision: 'approve',
          amountCents: null,
          note,
          statutoryOverride: null,
          endPlan: true,
          idempotencyKey: `j7-${randomUUID().replace(/-/g, '').slice(0, 20)}`,
        };
        const first = await postWithStepUp(
          staff.page,
          decisionPath,
          decision,
          await stepUp(
            staff.page,
            'ceo',
            'admin.refund',
            refundDecisionStepUpTarget({
              requestId: request?.id ?? '',
              decision: 'approve',
              amountCents: null,
            }),
          ),
        );
        expect(first.status, JSON.stringify(first.json)).toBe(200);
        expect(['refunded', 'processing']).toContain((first.json as { outcome: string }).outcome);
        // The same key replays rather than refunding again.
        const replay = await postWithStepUp(
          staff.page,
          decisionPath,
          decision,
          await stepUp(
            staff.page,
            'ceo',
            'admin.refund',
            refundDecisionStepUpTarget({
              requestId: request?.id ?? '',
              decision: 'approve',
              amountCents: null,
            }),
          ),
        );
        expect(replay.status).toBe(200);
        expect((replay.json as { replayed: boolean }).replayed).toBe(true);
      }

      // Another approval with a new key refunds nothing new, whichever path decided.
      const second = await postWithStepUp(
        staff.page,
        decisionPath,
        {
          requestId: request?.id,
          decision: 'approve',
          amountCents: null,
          note,
          statutoryOverride: null,
          endPlan: true,
          idempotencyKey: `j7-${randomUUID().replace(/-/g, '').slice(0, 20)}`,
        },
        await stepUp(
          staff.page,
          'ceo',
          'admin.refund',
          refundDecisionStepUpTarget({
            requestId: request?.id ?? '',
            decision: 'approve',
            amountCents: null,
          }),
        ),
      );
      expect([200, 409]).toContain(second.status);
      if (second.status === 200) expect((second.json as { replayed: boolean }).replayed).toBe(true);

      // Refunded by an operator, once in Stripe.
      const [decided] = await waitForDb<{ status: string; decided_by: string | null }>(
        `select status, decided_by from billing_refund_requests where id = '${request?.id}'`,
        (rows) => rows[0]?.status === 'refunded',
        120_000,
      );
      expect(decided?.decided_by).toBe('operator');
      const refunds = await stripeTest().refunds.list({
        charge: request?.charge_id ?? '',
        limit: 10,
      });
      expect(refunds.data.filter((refund) => refund.status === 'succeeded')).toHaveLength(1);

      // The customer's thread has the outcome; the outbox one refund_update row.
      await waitForDb<{ count: string }>(
        `select count(*) from support_handoff_messages
          where session_id = '${conversationId}' and event_type = 'refund_update'
            and payload ->> 'state' = 'refunded'`,
        (rows) => Number(rows[0]?.count) >= 1,
        120_000,
      );
      const outbox = localDb<{ count: string }>(
        `select count(*) from support_notifications
          where ticket_id = '${ticketId}' and event_type = 'refund_update'
            and dedupe_key like '%:refunded'`,
      );
      expect(Number(outbox[0]?.count)).toBe(1);
      if (REUSE_PENDING) {
        await page.goto(`/support?conversation=${conversationId}`, {
          waitUntil: 'domcontentloaded',
        });
      } else {
        await page.reload({ waitUntil: 'domcontentloaded' });
      }
      await shot(page, '6-customer-refunded');
    } finally {
      await customerContext.close();
      await staff.context.close();
    }
  });
});
