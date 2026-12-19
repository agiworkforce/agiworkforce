import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

import { expect, test, type Page } from '@playwright/test';

import { csrfToken, openPersonaContext, type SupportPersona } from './support-harness';
import { revokeHarnessSessions } from './qa-capability-harness';

/**
 * The desk's Review area on a running dev server: a customer says the assistant did not
 * resolve their question, the server raises a review item, and the CEO finds it under
 * its kind, reads the conversation read-only (it has no case), notes what was missing
 * and marks it reviewed after the confirmation. A second decision is refused.
 *
 * One assistant turn. Marks reviewed only the item this run raised.
 */

const BASE_URL = process.env['PLAYWRIGHT_BASE_URL'] ?? 'http://localhost:3200';
const SHOTS = process.env['SUPPORT_DESK_EVIDENCE_DIR'] ?? null;
/** The paid personas are reserved for the payment journeys, whose limits they need. */
const CUSTOMER_PERSONAS: readonly SupportPersona[] = ['customer', 'customer2'];
const CUSTOMER: SupportPersona =
  CUSTOMER_PERSONAS.find((persona) => persona === process.env['SUPPORT_JOURNEY_CUSTOMER']) ??
  'customer2';

function clientId(prefix: string): string {
  return `${prefix}-${randomUUID().replace(/-/g, '').slice(0, 16)}`;
}

async function call(
  page: Page,
  method: 'GET' | 'POST',
  path: string,
  body?: unknown,
): Promise<{ status: number; text: string; json: unknown }> {
  const csrf = method === 'GET' ? null : await csrfToken(page);
  return page.evaluate(
    async ({ method, path, body, csrf }) => {
      const response = await fetch(path, {
        method,
        credentials: 'include',
        headers: {
          ...(body === undefined ? {} : { 'content-type': 'application/json' }),
          ...(csrf ? { 'x-csrf-token': csrf } : {}),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      const text = await response.text();
      let json: unknown = null;
      try {
        json = JSON.parse(text);
      } catch {
        json = null;
      }
      return { status: response.status, text, json };
    },
    { method, path, body, csrf },
  );
}

test('the review list and a conversation read refuse a signed-out caller', async ({ request }) => {
  expect([401, 403, 404]).toContain(
    (await request.fetch(`${BASE_URL}/api/support/staff/review`)).status(),
  );
  expect([401, 403, 404]).toContain(
    (
      await request.fetch(
        `${BASE_URL}/api/support/staff/conversations/00000000-0000-4000-8000-000000000000`,
      )
    ).status(),
  );
});

test.describe('with signed-in personas', () => {
  // llm-guardrail-allow: an opt-in run; the personas and their private state exist only on a machine set up for it.
  test.skip(
    !process.env['CLERK_SECRET_KEY'] || !process.env['AGI_QA_PRIVATE_DIR'],
    'needs the Clerk development secret and a private directory for persona state',
  );
  test.describe.configure({ mode: 'serial' });
  test.setTimeout(300_000);

  test.afterAll(async () => {
    await revokeHarnessSessions();
  });

  test('an unresolved conversation reaches Review and is marked reviewed once', async ({
    browser,
  }) => {
    const customer = await openPersonaContext(browser, CUSTOMER, BASE_URL);
    const staff = await openPersonaContext(browser, 'ceo', BASE_URL);
    try {
      const question = `Review check ${randomUUID().slice(0, 8)}: can I pay by bank transfer?`;
      const created = await call(customer.page, 'POST', '/api/support/conversations', {
        clientConversationId: clientId('review'),
        surface: 'app',
        message: { clientMessageId: clientId('msg'), body: question },
      });
      expect(created.status, created.text).toBe(201);
      const conversation = (created.json as { conversation: { id: string; referenceId: string } })
        .conversation;
      await expect
        .poll(
          async () =>
            (
              (await call(customer.page, 'GET', `/api/support/conversations/${conversation.id}`))
                .json as { messages: { author: string }[] }
            ).messages.some((message) => message.author === 'ai'),
          { timeout: 90_000, intervals: [2_000] },
        )
        .toBe(true);
      const feedback = await call(
        customer.page,
        'POST',
        `/api/support/conversations/${conversation.id}/feedback`,
        { kind: 'resolution', helpful: false },
      );
      expect(feedback.status, feedback.text).toBeLessThan(300);

      // The CEO finds it under its kind.
      await staff.page.emulateMedia({ colorScheme: 'dark' });
      await staff.page.setViewportSize({ width: 1440, height: 900 });
      await staff.page.goto('/admin/support?pane=review', { waitUntil: 'domcontentloaded' });
      const review = staff.page.getByRole('region', { name: 'Review' });
      // Loaded (and hydrated) before the filter is used.
      await expect(
        review.getByRole('listitem').filter({ hasText: conversation.referenceId }).first(),
      ).toBeVisible({ timeout: 60_000 });
      const kindFilter = review.getByRole('button', {
        name: /The customer said the answer did not help/,
      });
      await kindFilter.click();
      await expect(kindFilter).toHaveAttribute('aria-pressed', 'true');
      const entry = review.getByRole('listitem').filter({ hasText: conversation.referenceId });
      await expect(entry).toBeVisible({ timeout: 60_000 });
      await expect(entry).toContainText('not_resolved');

      // It has no case, so the conversation opens read-only beside the list.
      await entry.getByRole('button', { name: 'Read the conversation' }).click();
      const preview = staff.page.getByRole('region', { name: 'Conversation, read only' });
      await expect(preview.getByText(question)).toBeVisible({ timeout: 30_000 });
      await expect(preview.getByRole('textbox')).toHaveCount(0);
      if (SHOTS) {
        mkdirSync(SHOTS, { recursive: true });
        await staff.page.screenshot({ path: join(SHOTS, 'desk-review-preview-1440-dark.png') });
      }

      // A note, the confirmation, then it leaves the open list.
      const note = 'Add a payment methods article covering bank transfer.';
      await entry.getByLabel('Note (optional, staff only)').fill(note);
      await entry.getByRole('button', { name: 'Mark reviewed' }).click();
      const confirm = staff.page.getByRole('alertdialog');
      await expect(confirm).toContainText('cannot be put back');
      await confirm.getByRole('button', { name: 'Mark reviewed' }).click();
      await expect(entry).toHaveCount(0, { timeout: 30_000 });

      await review.getByRole('button', { name: 'Reviewed', exact: true }).click();
      const reviewed = review.getByRole('listitem').filter({ hasText: conversation.referenceId });
      await expect(reviewed).toContainText(note, { timeout: 30_000 });

      // A second decision is refused.
      const list = await call(
        staff.page,
        'GET',
        '/api/support/staff/review?status=reviewed&kind=negative_feedback',
      );
      const item = (list.json as { items: { id: string; conversationId: string }[] }).items.find(
        (entry) => entry.conversationId === conversation.id,
      );
      expect(item).toBeTruthy();
      const again = await call(staff.page, 'POST', `/api/support/staff/review/${item?.id}`, {
        expectedStatus: 'open',
        status: 'reviewed',
      });
      expect(again.status).toBe(409);

      if (SHOTS) {
        await staff.page.screenshot({ path: join(SHOTS, 'desk-review-reviewed-1440-dark.png') });
      }
    } finally {
      await customer.context.close();
      await staff.context.close();
    }
  });
});
