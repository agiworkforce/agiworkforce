import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

import { expect, test, type Page } from '@playwright/test';
import { createDatabaseClient } from '@agiworkforce/data-layer';

import { csrfToken, openPersonaContext, type SupportPersona } from './support-harness';
import { revokeHarnessSessions } from './qa-capability-harness';

/**
 * J9, notifications, on a running dev server: each desk change the customer must hear
 * about (a reply, information requested, a resolution) shows in the messenger at once
 * and leaves exactly one row in the email outbox, and repeating the change (a retried
 * send, the same status again) adds none. With no email key on this deployment every
 * row is `blocked`, never `sent`. The rendered email's content is covered by
 * lib/support/notifications/__tests__/content.test.ts (no message text).
 *
 * No assistant turns: the conversation starts with a request for a person. Reads the
 * local database (DATABASE_URL, localhost only) to count outbox rows.
 */

const BASE_URL = process.env['PLAYWRIGHT_BASE_URL'] ?? 'http://localhost:3200';
const SHOTS = process.env['SUPPORT_DESK_EVIDENCE_DIR'] ?? null;
/** The paid personas are reserved for the payment journeys, whose limits they need. */
const CUSTOMER_PERSONAS: readonly SupportPersona[] = ['customer', 'customer2'];
const CUSTOMER: SupportPersona =
  CUSTOMER_PERSONAS.find((persona) => persona === process.env['SUPPORT_JOURNEY_CUSTOMER']) ??
  'customer2';
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

test.describe.configure({ mode: 'serial' });
test.setTimeout(420_000);

function clientId(prefix: string): string {
  return `${prefix}-${randomUUID().replace(/-/g, '').slice(0, 16)}`;
}

async function call(
  page: Page,
  method: 'GET' | 'POST' | 'PATCH',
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

async function shot(page: Page, name: string): Promise<void> {
  if (!SHOTS) return;
  const necessaryOnly = page.getByRole('button', { name: 'Necessary only' });
  if (await necessaryOnly.isVisible().catch(() => false)) await necessaryOnly.click();
  mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: join(SHOTS, `${name}.png`) });
}

test.afterAll(async () => {
  await revokeHarnessSessions();
});

test('replying on a case is refused to a signed-out caller', async ({ request }) => {
  const response = await request.fetch(
    `${BASE_URL}/api/support/staff/tickets/00000000-0000-4000-8000-000000000000/replies`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      data: {},
    },
  );
  expect([401, 403, 404]).toContain(response.status());
});

test.describe('with signed-in personas', () => {
  // llm-guardrail-allow: an opt-in run; the personas and their private state exist only on a machine set up for it.
  test.skip(
    !process.env['CLERK_SECRET_KEY'] ||
      !process.env['AGI_QA_PRIVATE_DIR'] ||
      !process.env['DATABASE_URL'],
    'needs the Clerk development secret, a private directory and the local database',
  );

  test('each customer-facing change shows in the messenger and queues exactly one blocked email', async ({
    browser,
  }) => {
    const databaseUrl = process.env['DATABASE_URL'] as string;
    expect(LOCAL_HOSTS.has(new URL(databaseUrl).hostname)).toBe(true);
    const db = createDatabaseClient({
      provider: 'postgres',
      connectionString: databaseUrl,
      poolSize: 1,
    });
    const customer = await openPersonaContext(browser, CUSTOMER, BASE_URL);
    const staff = await openPersonaContext(browser, 'ceo', BASE_URL);
    try {
      const created = await call(customer.page, 'POST', '/api/support/conversations', {
        clientConversationId: clientId('j9'),
        surface: 'app',
      });
      expect(created.status, created.text).toBe(201);
      const conversationId = (created.json as { conversation: { id: string } }).conversation.id;
      const escalated = await call(
        customer.page,
        'POST',
        `/api/support/conversations/${conversationId}/escalate`,
        { reason: 'user_requested', category: 'billing', details: 'J9 notifications check.' },
      );
      expect(escalated.status, escalated.text).toBeLessThan(300);
      const ticketId = (escalated.json as { case: { ticketId: string } }).case.ticketId;

      const version = async () =>
        (
          (await call(staff.page, 'GET', `/api/support/staff/tickets/${ticketId}`)).json as {
            case: { version: number };
          }
        ).case.version;
      const customerThread = async () =>
        (await call(customer.page, 'GET', `/api/support/conversations/${conversationId}`)).json as {
          messages: { author: string; kind: string; eventType: string | null; body: string }[];
        };

      // A reply, sent twice with the same client id: one message, one email.
      const replyId = clientId('reply');
      const replyText = `J9 reply ${randomUUID().slice(0, 8)}: we are checking the invoice.`;
      for (let attempt = 0; attempt < 2; attempt += 1) {
        const sent = await call(
          staff.page,
          'POST',
          `/api/support/staff/tickets/${ticketId}/replies`,
          {
            clientMessageId: replyId,
            body: replyText,
            then: 'in_progress',
          },
        );
        expect(sent.status, sent.text).toBeLessThan(300);
      }
      expect(
        (await customerThread()).messages.filter((message) => message.body === replyText),
      ).toHaveLength(1);

      // Information requested, then the same status again (no change, no email).
      const asked = await call(staff.page, 'PATCH', `/api/support/staff/tickets/${ticketId}`, {
        expectedVersion: await version(),
        status: 'awaiting_customer',
      });
      expect(asked.status, asked.text).toBe(200);
      const again = await call(staff.page, 'PATCH', `/api/support/staff/tickets/${ticketId}`, {
        expectedVersion: await version(),
        status: 'awaiting_customer',
      });
      expect(again.status, again.text).toBe(200);

      // The customer answers (no email to them for their own message), then support resolves.
      const answered = await call(
        customer.page,
        'POST',
        `/api/support/conversations/${conversationId}/messages`,
        {
          clientMessageId: clientId('msg'),
          body: 'J9: it is the December invoice.',
        },
      );
      expect(answered.status, answered.text).toBeLessThan(300);
      const read = await call(staff.page, 'GET', `/api/support/staff/tickets/${ticketId}`);
      expect(read.status, read.text).toBe(200);
      const resolvedText = `J9 resolution ${randomUUID().slice(0, 8)}: corrected.`;
      const resolved = await call(
        staff.page,
        'POST',
        `/api/support/staff/tickets/${ticketId}/replies`,
        {
          clientMessageId: clientId('reply'),
          body: resolvedText,
          then: 'resolved',
          lastSeenSeq: (read.json as { nextAfter: number }).nextAfter,
        },
      );
      expect(resolved.status, resolved.text).toBeLessThan(300);

      // In the messenger at once: both replies and the status lines.
      const thread = await customerThread();
      expect(thread.messages.some((message) => message.body === replyText)).toBe(true);
      expect(thread.messages.some((message) => message.body === resolvedText)).toBe(true);
      expect(
        thread.messages.filter((message) => message.eventType === 'case_status_changed').length,
      ).toBeGreaterThanOrEqual(2);

      await customer.page.emulateMedia({ colorScheme: 'dark' });
      await customer.page.goto(`/support?conversation=${conversationId}`, {
        waitUntil: 'domcontentloaded',
      });
      await expect(
        customer.page.getByRole('log', { name: 'Conversation' }).getByText(resolvedText),
      ).toBeVisible({
        timeout: 60_000,
      });
      await shot(customer.page, 'messenger-updates');

      // The outbox: one row per event, each blocked because no email key is configured.
      await expect
        .poll(
          async () =>
            (
              await db.query<{ status: string }>(
                `select status from public.support_notifications where ticket_id = $1`,
                [ticketId],
              )
            ).every((row) => row.status !== 'pending'),
          { timeout: 60_000, intervals: [2_000] },
        )
        .toBe(true);
      const rows = await db.query<{
        event_type: string;
        status: string;
        error: string | null;
        recipient_preference: string | null;
        sent_at: string | null;
      }>(
        `select event_type, status, error, recipient_preference, sent_at
           from public.support_notifications where ticket_id = $1 order by created_at`,
        [ticketId],
      );
      const counts = rows.reduce<Record<string, number>>((all, row) => {
        all[row.event_type] = (all[row.event_type] ?? 0) + 1;
        return all;
      }, {});
      expect(counts).toEqual({
        staff_case_opened: 1,
        staff_reply: 1,
        information_requested: 1,
        case_resolved: 1,
      });
      for (const row of rows) {
        expect(row.status).toBe('blocked');
        expect(row.error).toBe('email_not_configured');
        expect(row.sent_at).toBeNull();
      }
    } finally {
      await db.dispose();
      await customer.context.close();
      await staff.context.close();
    }
  });
});
