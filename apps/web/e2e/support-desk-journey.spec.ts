import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

import { expect, test, type Page } from '@playwright/test';

import { csrfToken, openPersonaContext, type SupportPersona } from './support-harness';
import { revokeHarnessSessions } from './qa-capability-harness';

/**
 * The mandatory desk journey in two browser contexts on a running dev server: a
 * customer asks for a person in the messenger, a specialist answers from the support
 * desk, and the reply appears in the customer's open messenger (by its poll, without a
 * reload) and again after the messenger is opened anew; the customer's answer then
 * appears in the desk by its poll. The specialist persona is the
 * CEO unless SUPPORT_DESK_JOURNEY_STAFF names `support`.
 *
 * Writes only into the conversation it starts. Clicks only the messenger's person
 * request and composer and the desk's reply composer.
 */

const BASE_URL = process.env['PLAYWRIGHT_BASE_URL'] ?? 'http://localhost:3200';
const STAFF: SupportPersona =
  process.env['SUPPORT_DESK_JOURNEY_STAFF'] === 'support' ? 'support' : 'ceo';
const COLOR_SCHEME = process.env['SUPPORT_DESK_COLOR_SCHEME'] === 'light' ? 'light' : 'dark';

/** Screenshots go to a private evidence directory, never into the repository. */
const SHOTS = process.env['SUPPORT_DESK_EVIDENCE_DIR'] ?? null;

test.describe.configure({ mode: 'serial' });
// Two signed-in contexts on a shared dev server that compiles routes on first use.
test.setTimeout(300_000);

function clientId(prefix: string): string {
  return `${prefix}-${randomUUID().replace(/-/g, '').slice(0, 16)}`;
}

async function post(
  page: Page,
  path: string,
  body: unknown,
): Promise<{ status: number; body: unknown }> {
  const csrf = await csrfToken(page);
  return page.evaluate(
    async ({ path, body, csrf }) => {
      const response = await fetch(path, {
        method: 'POST',
        credentials: 'include',
        headers: { 'content-type': 'application/json', 'x-csrf-token': csrf },
        body: JSON.stringify(body),
      });
      return {
        status: response.status,
        body: (await response.json().catch(() => null)) as unknown,
      };
    },
    { path, body, csrf },
  );
}

/** Declines optional cookies (the most private choice) so the banner does not cover the page. */
async function declineOptionalCookies(page: Page): Promise<void> {
  const necessaryOnly = page.getByRole('button', { name: 'Necessary only' });
  if (await necessaryOnly.isVisible().catch(() => false)) await necessaryOnly.click();
}

async function shot(page: Page, name: string): Promise<void> {
  if (!SHOTS) return;
  await declineOptionalCookies(page);
  mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: join(SHOTS, `${name}-${COLOR_SCHEME}.png`), fullPage: false });
}

test.afterAll(async () => {
  await revokeHarnessSessions();
});

test('the desk inbox refuses a signed-out caller', async ({ request }) => {
  const response = await request.fetch(`${BASE_URL}/api/support/staff/tickets`, {
    method: 'GET',
    headers: { 'content-type': 'application/json' },
  });
  expect([401, 403, 404]).toContain(response.status());
});

test.describe('with signed-in personas', () => {
  // llm-guardrail-allow: an opt-in run; the personas and their private state exist only on a machine set up for it.
  test.skip(
    !process.env['CLERK_SECRET_KEY'] || !process.env['AGI_QA_PRIVATE_DIR'],
    'needs the Clerk development secret and a private directory for persona state',
  );

  test('a specialist reply from the desk reaches the customer’s open messenger and stays there', async ({
    browser,
  }) => {
    const customer = await openPersonaContext(browser, 'customer', BASE_URL);
    const staff = await openPersonaContext(browser, STAFF, BASE_URL);
    try {
      await customer.page.emulateMedia({ colorScheme: COLOR_SCHEME });
      await staff.page.emulateMedia({ colorScheme: COLOR_SCHEME });

      // The customer starts a conversation, opens it in the messenger and asks for a person there.
      const created = await post(customer.page, '/api/support/conversations', {
        clientConversationId: clientId('desk'),
        surface: 'app',
        message: { clientMessageId: clientId('msg'), body: 'Desk journey: I was charged twice.' },
      });
      expect(created.status, JSON.stringify(created.body)).toBe(201);
      const conversationId = (created.body as { conversation: { id: string } }).conversation.id;

      await customer.page.goto(`/support?conversation=${conversationId}`, {
        waitUntil: 'domcontentloaded',
      });
      const messenger = customer.page.getByRole('log', { name: 'Conversation' });
      await expect(messenger.getByText('Desk journey: I was charged twice.')).toBeVisible({
        timeout: 30_000,
      });
      await customer.page.getByRole('button', { name: 'Talk to a person', exact: true }).click();
      await customer.page.getByRole('button', { name: 'Request a person' }).click();
      await expect(
        messenger.getByText(/Request sent\. A support specialist will reply within/),
      ).toBeVisible({
        timeout: 30_000,
      });
      await shot(customer.page, 'customer-after-escalation');

      const read = await customer.page.evaluate(async (id) => {
        const response = await fetch(`/api/support/conversations/${id}`, {
          credentials: 'include',
        });
        return (await response.json()) as { conversation: { case: { ticketId: string } | null } };
      }, conversationId);
      const ticketId = read.conversation.case?.ticketId;
      expect(ticketId).toBeTruthy();

      // The specialist opens the case in the desk and replies.
      await staff.page.setViewportSize({ width: 1440, height: 900 });
      await staff.page.goto(`/admin/support?case=${ticketId}`, { waitUntil: 'domcontentloaded' });
      const thread = staff.page.getByRole('log', { name: 'Conversation with the customer' });
      await expect(thread.getByText('Desk journey: I was charged twice.')).toBeVisible({
        timeout: 30_000,
      });
      await shot(staff.page, 'desk-case-1440');

      const reply = `Desk journey reply ${randomUUID().slice(0, 8)}: I can see the duplicate charge.`;
      await staff.page.getByLabel('Reply to the customer').fill(reply);
      await staff.page.getByRole('button', { name: 'Send reply' }).click();
      await expect(thread.getByText(reply)).toBeVisible({ timeout: 15_000 });
      await shot(staff.page, 'desk-after-reply-1440');

      // It reaches the customer's open messenger by its poll, without a reload.
      await expect(messenger.getByText(reply)).toBeVisible({ timeout: 30_000 });
      await shot(customer.page, 'customer-after-reply');

      // And it is still there when the messenger is opened anew.
      await customer.page.goto(`/support?conversation=${conversationId}`, {
        waitUntil: 'domcontentloaded',
      });
      await expect(messenger.getByText(reply)).toBeVisible({ timeout: 30_000 });

      // The customer answers in the messenger, and the desk shows it by its poll.
      const answer = `Desk journey answer ${randomUUID().slice(0, 8)}: it was the March invoice.`;
      await customer.page.getByLabel('Message support').fill(answer);
      await customer.page.getByRole('button', { name: 'Send message' }).click();
      await expect(messenger.getByText(answer)).toBeVisible({ timeout: 15_000 });
      await expect(thread.getByText(answer)).toBeVisible({ timeout: 30_000 });
      await shot(staff.page, 'desk-after-customer-answer-1440');

      // The desk at phone width.
      await staff.page.setViewportSize({ width: 390, height: 844 });
      await staff.page.reload({ waitUntil: 'domcontentloaded' });
      await expect(thread.getByText(reply)).toBeVisible({ timeout: 30_000 });
      await shot(staff.page, 'desk-case-390');

      // The refund decisions page, read only (nothing is clicked). A Support role does not
      // decide refunds, so for it the page does not exist.
      await staff.page.setViewportSize({ width: 1440, height: 900 });
      await staff.page.goto('/admin/support/refunds', { waitUntil: 'domcontentloaded' });
      const refunds = staff.page.getByRole('heading', { name: 'Refund review' });
      if (STAFF === 'support') {
        await expect(staff.page.locator('[data-route-state="not-found"]')).toBeVisible({
          timeout: 30_000,
        });
        await expect(refunds).toHaveCount(0);
      } else {
        await expect(refunds).toBeVisible({ timeout: 30_000 });
        await expect(staff.page.getByText('Loading refund reviews')).toHaveCount(0, {
          timeout: 30_000,
        });
        await shot(staff.page, 'refund-review-1440');
      }
    } finally {
      await customer.context.close();
      await staff.context.close();
    }
  });
});
