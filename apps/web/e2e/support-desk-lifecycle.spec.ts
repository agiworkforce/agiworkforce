import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

import { expect, test, type Page } from '@playwright/test';

import { csrfToken, openPersonaContext, type SupportPersona } from './support-harness';
import { revokeHarnessSessions } from './qa-capability-harness';

/**
 * J8, case lifecycle, in two browser contexts on a running dev server: a new case is
 * assigned, unassigned and assigned again, its priority raised, set to wait on the
 * customer, moved back to support by the customer's reply, resolved, reopened by the
 * customer, closed and reopened again, then resolved while the assistant holds it and reopened
 * by a message in the messenger. After every step the customer's view of the
 * case (the messenger's API) and the desk's agree.
 *
 * No assistant turns: the conversation starts with a request for a person. Writes only
 * into the conversation it starts.
 */

const BASE_URL = process.env['PLAYWRIGHT_BASE_URL'] ?? 'http://localhost:3200';
const SHOTS = process.env['SUPPORT_DESK_EVIDENCE_DIR'] ?? null;
/** The paid personas are reserved for the payment journeys, whose limits they need. */
const CUSTOMER_PERSONAS: readonly SupportPersona[] = ['customer', 'customer2'];
/** 'customer' or 'customer2' (SUPPORT_JOURNEY_CUSTOMER); 'customer2' by default. */
const CUSTOMER: SupportPersona =
  CUSTOMER_PERSONAS.find((persona) => persona === process.env['SUPPORT_JOURNEY_CUSTOMER']) ??
  'customer2';

test.describe.configure({ mode: 'serial' });
test.setTimeout(420_000);

interface CustomerView {
  conversation: {
    id: string;
    handler: string;
    case: {
      ticketId: string;
      status: string;
      customerStatus: string;
      assigned: boolean;
      waitingOn: string;
    } | null;
  };
  messages: { seq: number; author: string; kind: string; eventType: string | null; body: string }[];
}

interface DeskView {
  case: {
    status: string;
    priority: string;
    waitingOn: string;
    version: number;
    reopenedCount: number;
    assignee: { userId: string } | null;
    responseDueAt: string | null;
  };
}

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

test('changing a case is refused to a signed-out caller', async ({ request }) => {
  const response = await request.fetch(
    `${BASE_URL}/api/support/staff/tickets/00000000-0000-4000-8000-000000000000`,
    {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      data: {},
    },
  );
  expect([401, 403, 404]).toContain(response.status());
});

test.describe('with signed-in personas', () => {
  // llm-guardrail-allow: an opt-in run; the personas and their private state exist only on a machine set up for it.
  test.skip(
    !process.env['CLERK_SECRET_KEY'] || !process.env['AGI_QA_PRIVATE_DIR'],
    'needs the Clerk development secret and a private directory for persona state',
  );

  test('every lifecycle change reads the same in the messenger and the desk', async ({
    browser,
  }) => {
    const customer = await openPersonaContext(browser, CUSTOMER, BASE_URL);
    const staff = await openPersonaContext(browser, 'ceo', BASE_URL);
    try {
      const created = await call(customer.page, 'POST', '/api/support/conversations', {
        clientConversationId: clientId('j8'),
        surface: 'app',
      });
      expect(created.status, created.text).toBe(201);
      const conversationId = (created.json as CustomerView).conversation.id;
      const escalated = await call(
        customer.page,
        'POST',
        `/api/support/conversations/${conversationId}/escalate`,
        {
          reason: 'user_requested',
          category: 'billing',
          details: 'J8 lifecycle: my invoice is wrong.',
        },
      );
      expect(escalated.status, escalated.text).toBeLessThan(300);
      const ticketId = (escalated.json as { case: { ticketId: string } }).case.ticketId;

      const customerView = async () =>
        (await call(customer.page, 'GET', `/api/support/conversations/${conversationId}`))
          .json as CustomerView;
      const deskView = async () =>
        (await call(staff.page, 'GET', `/api/support/staff/tickets/${ticketId}`)).json as DeskView;
      const patch = async (change: Record<string, unknown>) => {
        const desk = await deskView();
        const answer = await call(staff.page, 'PATCH', `/api/support/staff/tickets/${ticketId}`, {
          expectedVersion: desk.case.version,
          ...change,
        });
        expect(answer.status, answer.text).toBe(200);
      };
      const customerSays = async (body: string) => {
        const answer = await call(
          customer.page,
          'POST',
          `/api/support/conversations/${conversationId}/messages`,
          { clientMessageId: clientId('msg'), body },
        );
        expect(answer.status, answer.text).toBeLessThan(300);
      };
      const expectBoth = async (desk: string, customerStatus: string) => {
        await expect
          .poll(async () => (await deskView()).case.status, { timeout: 30_000 })
          .toBe(desk);
        const view = await customerView();
        expect(view.conversation.case?.status).toBe(desk);
        expect(view.conversation.case?.customerStatus).toBe(customerStatus);
      };

      // New.
      await expectBoth('open', 'submitted');

      // Assign, unassign, assign again.
      await patch({ assigneeUserId: staff.userId });
      await expectBoth('open', 'assigned');
      expect((await customerView()).conversation.case?.assigned).toBe(true);
      await patch({ assigneeUserId: null });
      await expectBoth('open', 'submitted');
      await patch({ assigneeUserId: staff.userId });
      await expectBoth('open', 'assigned');

      // Priority: the deadline follows it (high is one business day; normal two).
      const before = (await deskView()).case.responseDueAt;
      await patch({ priority: 'high' });
      const after = await deskView();
      expect(after.case.priority).toBe('high');
      expect(after.case.responseDueAt).not.toBe(before);

      // Waiting on the customer, then the customer's reply moves it back to support.
      await patch({ status: 'awaiting_customer' });
      await expectBoth('awaiting_customer', 'waiting_for_you');
      expect((await deskView()).case.responseDueAt).toBeNull();
      await customerSays('J8: it is the December invoice.');
      await expectBoth('in_progress', 'in_progress');
      expect((await deskView()).case.waitingOn).toBe('support');

      // Resolve; the customer's reply reopens it.
      await patch({ status: 'resolved' });
      await expectBoth('resolved', 'resolved');
      await customerSays('J8: it is still wrong.');
      await expectBoth('in_progress', 'in_progress');
      expect((await deskView()).case.reopenedCount).toBe(1);

      // Close; a reply reopens it again.
      await patch({ status: 'closed' });
      await expectBoth('closed', 'closed');
      await customerSays('J8: one more thing.');
      await expectBoth('in_progress', 'in_progress');
      expect((await deskView()).case.reopenedCount).toBe(2);

      // Every change is a status line in the customer's thread.
      const events = (await customerView()).messages
        .filter((message) => message.kind === 'event')
        .map((message) => message.eventType);
      expect(events).toEqual(
        expect.arrayContaining(['case_opened', 'case_assigned', 'case_status_changed']),
      );

      await staff.page.emulateMedia({ colorScheme: 'dark' });
      await customer.page.emulateMedia({ colorScheme: 'dark' });
      await staff.page.setViewportSize({ width: 1440, height: 900 });
      await staff.page.goto(`/admin/support?case=${ticketId}`, { waitUntil: 'domcontentloaded' });
      await expect(
        staff.page
          .getByRole('log', { name: 'Conversation with the customer' })
          .getByText('J8: one more thing.'),
      ).toBeVisible({ timeout: 60_000 });
      await shot(staff.page, 'desk-after-lifecycle');
      await customer.page.goto(`/support?conversation=${conversationId}`, {
        waitUntil: 'domcontentloaded',
      });
      await expect(
        customer.page.getByRole('log', { name: 'Conversation' }).getByText('J8: one more thing.'),
      ).toBeVisible({ timeout: 60_000 });
      await shot(customer.page, 'messenger-after-lifecycle');

      // Waiting on the customer, then handed back to the assistant: the messenger stops
      // saying "Waiting for your reply" (no customer message is sent, so no assistant turn).
      await patch({ status: 'awaiting_customer' });
      await expectBoth('awaiting_customer', 'waiting_for_you');
      const desk = await deskView();
      const returned = await call(
        staff.page,
        'POST',
        `/api/support/staff/tickets/${ticketId}/return-to-assistant`,
        { expectedVersion: desk.case.version },
      );
      expect(returned.status, returned.text).toBe(200);
      await expectBoth('in_progress', 'in_progress');
      expect((await customerView()).conversation.handler).toBe('ai');
      await customer.page.reload({ waitUntil: 'domcontentloaded' });
      const messenger = customer.page.getByRole('log', { name: 'Conversation' });
      await expect(messenger.getByText('J8: one more thing.')).toBeVisible({ timeout: 60_000 });
      await expect(customer.page.getByText('Waiting for your reply', { exact: true })).toHaveCount(
        0,
      );
      await expect(customer.page.getByText('In progress', { exact: true }).first()).toBeVisible();
      await shot(customer.page, 'messenger-after-return-to-assistant');

      // Resolved while the assistant holds it: a message in the messenger still reopens it for a
      // person, as the resolved email promises, and starts no assistant turn.
      await patch({ status: 'resolved' });
      await expectBoth('resolved', 'resolved');
      await customerSays('J8: it is not fixed.');
      await expectBoth('in_progress', 'in_progress');
      const reopened = await deskView();
      expect(reopened.case).toMatchObject({ waitingOn: 'support', reopenedCount: 3 });
      expect((await customerView()).conversation.handler).toBe('human_requested');

      // A second message the specialist has not read stops them finishing the case over it.
      await customerSays('J8: wait, it also deleted my file.');
      const stale = await call(staff.page, 'PATCH', `/api/support/staff/tickets/${ticketId}`, {
        expectedVersion: reopened.case.version,
        status: 'resolved',
      });
      expect(stale.status, stale.text).toBe(409);
      await expectBoth('in_progress', 'in_progress');
    } finally {
      await customer.context.close();
      await staff.context.close();
    }
  });
});
