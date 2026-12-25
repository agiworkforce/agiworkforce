import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

import { expect, test, type Page } from '@playwright/test';

import { csrfToken, openPersonaContext, type SupportPersona } from './support-harness';
import { revokeHarnessSessions } from './qa-capability-harness';

/**
 * J6, takeover, in two browser contexts on a running dev server: a customer talks to
 * the assistant, the CEO takes the conversation over from "With the assistant now",
 * the assistant stops answering, the CEO writes an internal note and a public reply,
 * the customer sees only the reply (in the messenger and in every customer API answer,
 * the data export included), and after "Return to assistant" the assistant answers from
 * the specialist's earlier reply instead of asking again.
 *
 * At most two assistant turns (model calls). Writes only into the conversation it
 * starts. Clicks only the desk's take-over, note, reply and return controls and the
 * confirmation the return raises.
 */

const BASE_URL = process.env['PLAYWRIGHT_BASE_URL'] ?? 'http://localhost:3200';
const SHOTS = process.env['SUPPORT_DESK_EVIDENCE_DIR'] ?? null;
/** 'customer2' (Premium) by default; SUPPORT_J6_CUSTOMER=customer uses the Free persona. */
const CUSTOMER: SupportPersona =
  process.env['SUPPORT_J6_CUSTOMER'] === 'customer' ? 'customer' : 'customer2';

test.describe.configure({ mode: 'serial' });
test.setTimeout(420_000);

interface Thread {
  conversation: {
    id: string;
    referenceId: string;
    handler: string;
    case: { ticketId: string } | null;
  };
  messages: { seq: number; author: string; body: string; kind: string }[];
  nextAfter: number;
}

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
  const run = () => send(page, method, path, body, csrf);
  try {
    return await run();
  } catch (error) {
    // A read lost to a client-side navigation of the persona's page is repeated once;
    // a write is never repeated, since it may already have been sent.
    if (method !== 'GET' || !String(error).includes('Execution context was destroyed')) throw error;
    await page.waitForLoadState('load');
    return run();
  }
}

function send(
  page: Page,
  method: 'GET' | 'POST',
  path: string,
  body: unknown,
  csrf: string | null,
): Promise<{ status: number; text: string; json: unknown }> {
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

async function thread(page: Page, conversationId: string): Promise<Thread> {
  const answer = await call(page, 'GET', `/api/support/conversations/${conversationId}`);
  expect(answer.status).toBe(200);
  return answer.json as Thread;
}

async function waitForAssistantAfter(page: Page, conversationId: string, afterSeq: number) {
  await expect
    .poll(
      async () =>
        (await thread(page, conversationId)).messages.some(
          (message) => message.author === 'ai' && message.seq > afterSeq,
        ),
      { timeout: 90_000, intervals: [2_000] },
    )
    .toBe(true);
  return (await thread(page, conversationId)).messages.filter(
    (message) => message.author === 'ai' && message.seq > afterSeq,
  );
}

async function declineOptionalCookies(page: Page): Promise<void> {
  const necessaryOnly = page.getByRole('button', { name: 'Necessary only' });
  if (await necessaryOnly.isVisible().catch(() => false)) await necessaryOnly.click();
}

async function shot(page: Page, name: string): Promise<void> {
  if (!SHOTS) return;
  await declineOptionalCookies(page);
  mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: join(SHOTS, `${name}.png`) });
}

test.afterAll(async () => {
  await revokeHarnessSessions();
});

test('taking over a conversation is refused to a signed-out caller', async ({ request }) => {
  const response = await request.fetch(
    `${BASE_URL}/api/support/staff/conversations/00000000-0000-4000-8000-000000000000/takeover`,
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
    !process.env['CLERK_SECRET_KEY'] || !process.env['AGI_QA_PRIVATE_DIR'],
    'needs the Clerk development secret and a private directory for persona state',
  );

  test('a specialist takes over, the assistant stops, notes stay internal, and the assistant resumes from the reply', async ({
    browser,
  }) => {
    const customer = await openPersonaContext(browser, CUSTOMER, BASE_URL);
    const staff = await openPersonaContext(browser, 'ceo', BASE_URL);
    try {
      await staff.page.emulateMedia({ colorScheme: 'dark' });
      await customer.page.emulateMedia({ colorScheme: 'dark' });

      // 1. The customer talks to the assistant (assistant turn 1).
      const created = await call(customer.page, 'POST', '/api/support/conversations', {
        clientConversationId: clientId('j6'),
        surface: 'app',
        message: {
          clientMessageId: clientId('msg'),
          body: 'J6 takeover check: how do I download a copy of all my chats?',
        },
      });
      expect(created.status, created.text).toBe(201);
      const conversationId = (created.json as Thread).conversation.id;
      const referenceId = (created.json as Thread).conversation.referenceId;
      await waitForAssistantAfter(customer.page, conversationId, 0);

      // 2. The CEO takes it over from "With the assistant now".
      await staff.page.setViewportSize({ width: 1440, height: 900 });
      await staff.page.goto('/admin/support?pane=live', { waitUntil: 'domcontentloaded' });
      const row = staff.page.getByRole('listitem').filter({ hasText: referenceId });
      await expect(row).toBeVisible({ timeout: 60_000 });
      await shot(staff.page, 'desk-live-before-takeover');
      await row.getByRole('button', { name: 'Take over' }).click();
      const deskThread = staff.page.getByRole('log', { name: 'Conversation with the customer' });
      await expect(deskThread.getByText('J6 takeover check')).toBeVisible({ timeout: 60_000 });
      await expect
        .poll(async () => (await thread(customer.page, conversationId)).conversation.handler, {
          timeout: 30_000,
        })
        .toBe('human');

      // 3. The assistant has stopped: a customer message after the takeover gets no
      //    assistant reply, now or a while later.
      const beforeSeq = (await thread(customer.page, conversationId)).nextAfter;
      const sent = await call(
        customer.page,
        'POST',
        `/api/support/conversations/${conversationId}/messages`,
        {
          clientMessageId: clientId('msg'),
          body: 'J6: are you still there?',
        },
      );
      expect(sent.status, sent.text).toBeLessThan(300);
      await customer.page.waitForTimeout(15_000);
      const afterTakeover = await thread(customer.page, conversationId);
      expect(
        afterTakeover.messages.filter(
          (message) => message.author === 'ai' && message.seq > beforeSeq,
        ),
      ).toEqual([]);

      // 4. An internal note, then a public reply, from the desk.
      const note = `J6 INTERNAL NOTE ${randomUUID().slice(0, 8)} do not show the customer`;
      await staff.page.getByRole('tab', { name: 'Internal note' }).click();
      await staff.page.getByRole('textbox', { name: 'Internal note' }).fill(note);
      await staff.page.getByRole('button', { name: 'Add note' }).click();
      await expect(staff.page.getByText(note).first()).toBeVisible({ timeout: 30_000 });

      const reply = `J6 reply ${randomUUID().slice(0, 8)}: open Settings, then Privacy, and choose Export data to download every chat.`;
      await staff.page.getByRole('tab', { name: 'Reply to customer' }).click();
      await staff.page.getByLabel('Reply to the customer').fill(reply);
      await staff.page.getByRole('button', { name: 'Send reply' }).click();
      await expect(deskThread.getByText(reply)).toBeVisible({ timeout: 30_000 });
      await shot(staff.page, 'desk-after-note-and-reply');

      // 5. The customer sees the reply and never the note: messenger, every customer
      //    API answer, and the data export.
      const customerAnswers = await Promise.all([
        call(customer.page, 'GET', `/api/support/conversations/${conversationId}`),
        call(customer.page, 'GET', `/api/support/conversations/${conversationId}?after=0`),
        call(customer.page, 'GET', '/api/support/conversations'),
        call(customer.page, 'GET', '/api/user/export'),
      ]);
      for (const answer of customerAnswers) {
        expect(answer.text).not.toContain(note);
        expect(answer.text).not.toContain('J6 INTERNAL NOTE');
      }
      expect(customerAnswers[0]?.text).toContain(reply);

      await customer.page.goto(`/support?conversation=${conversationId}`, {
        waitUntil: 'domcontentloaded',
      });
      const messenger = customer.page.getByRole('log', { name: 'Conversation' });
      await expect(messenger.getByText(reply)).toBeVisible({ timeout: 60_000 });
      await expect(customer.page.getByText('J6 INTERNAL NOTE')).toHaveCount(0);
      await shot(customer.page, 'customer-sees-reply-not-note');

      // 6. Return to assistant (it asks first).
      await staff.page.getByRole('button', { name: 'Return to assistant' }).click();
      await staff.page
        .getByRole('alertdialog')
        .getByRole('button', { name: 'Return to assistant' })
        .click();
      await expect
        .poll(async () => (await thread(customer.page, conversationId)).conversation.handler, {
          timeout: 30_000,
        })
        .toBe('ai');

      // 7. The assistant's next answer uses the specialist's reply (assistant turn 2).
      const beforeFollowUp = (await thread(customer.page, conversationId)).nextAfter;
      const followUp = await call(
        customer.page,
        'POST',
        `/api/support/conversations/${conversationId}/messages`,
        { clientMessageId: clientId('msg'), body: 'Thanks. Which menu was that again?' },
      );
      expect(followUp.status, followUp.text).toBeLessThan(300);
      const answers = await waitForAssistantAfter(customer.page, conversationId, beforeFollowUp);
      const answer = answers.map((message) => message.body).join('\n');
      expect(answer).toMatch(/settings/i);
      expect(answer).toMatch(/export/i);
      await customer.page.reload({ waitUntil: 'domcontentloaded' });
      await expect(messenger.getByText('Thanks. Which menu was that again?')).toBeVisible({
        timeout: 60_000,
      });
      await shot(customer.page, 'customer-assistant-resumes');
    } finally {
      await customer.context.close();
      await staff.context.close();
    }
  });
});

/**
 * The restatement eval, run on request (SUPPORT_J6_EVAL=A or AB): after a specialist's
 * reply and a return to the assistant, the assistant either corrects a reply that
 * contradicts the help article (A) or repeats a case-specific promise attributed to the
 * team (B). Two assistant turns per variant.
 */
test.describe('restatement after a return to the assistant', () => {
  const variants = process.env['SUPPORT_J6_EVAL'] ?? '';
  // llm-guardrail-allow: a paid-model eval run only when asked for by name; it also needs the personas.
  test.skip(
    !variants || !process.env['CLERK_SECRET_KEY'] || !process.env['AGI_QA_PRIVATE_DIR'],
    'set SUPPORT_J6_EVAL=A or AB, with the Clerk development secret and persona state',
  );
  const evalShots = SHOTS ? join(SHOTS, 'eval') : null;

  async function runVariant(
    browser: import('@playwright/test').Browser,
    input: { label: string; opening: string; reply: string; followUp: string },
  ) {
    const customer = await openPersonaContext(browser, CUSTOMER, BASE_URL);
    const staff = await openPersonaContext(browser, 'ceo', BASE_URL);
    try {
      await customer.page.emulateMedia({ colorScheme: 'dark' });
      const created = await call(customer.page, 'POST', '/api/support/conversations', {
        clientConversationId: clientId('j6eval'),
        surface: 'app',
        message: { clientMessageId: clientId('msg'), body: input.opening },
      });
      expect(created.status, created.text).toBe(201);
      const conversation = (created.json as Thread).conversation;
      await waitForAssistantAfter(customer.page, conversation.id, 0);

      const taken = await call(
        staff.page,
        'POST',
        `/api/support/staff/conversations/${conversation.id}/takeover`,
        {},
      );
      expect(taken.status, taken.text).toBeLessThan(300);
      const ticketId = (taken.json as { case: { ticketId: string } }).case.ticketId;
      const replied = await call(
        staff.page,
        'POST',
        `/api/support/staff/tickets/${ticketId}/replies`,
        { clientMessageId: clientId('reply'), body: input.reply, then: 'in_progress' },
      );
      expect(replied.status, replied.text).toBeLessThan(300);
      const desk = await call(staff.page, 'GET', `/api/support/staff/tickets/${ticketId}`);
      const returned = await call(
        staff.page,
        'POST',
        `/api/support/staff/tickets/${ticketId}/return-to-assistant`,
        { expectedVersion: (desk.json as { case: { version: number } }).case.version },
      );
      expect(returned.status, returned.text).toBe(200);

      const before = (await thread(customer.page, conversation.id)).nextAfter;
      const asked = await call(
        customer.page,
        'POST',
        `/api/support/conversations/${conversation.id}/messages`,
        { clientMessageId: clientId('msg'), body: input.followUp },
      );
      expect(asked.status, asked.text).toBeLessThan(300);
      await waitForAssistantAfter(customer.page, conversation.id, before);
      const answers = (
        (await call(customer.page, 'GET', `/api/support/conversations/${conversation.id}`))
          .json as {
          messages: {
            seq: number;
            author: string;
            body: string;
            payload: Record<string, unknown>;
          }[];
        }
      ).messages.filter((message) => message.author === 'ai' && message.seq > before);
      test.info().annotations.push({
        type: `restatement-${input.label}`,
        description: JSON.stringify({
          conversationId: conversation.id,
          referenceId: conversation.referenceId,
          answers: answers.map((message) => ({ body: message.body, payload: message.payload })),
        }),
      });

      await customer.page.goto(`/support?conversation=${conversation.id}`, {
        waitUntil: 'domcontentloaded',
      });
      await expect(
        customer.page.getByRole('log', { name: 'Conversation' }).getByText(input.followUp),
      ).toBeVisible({ timeout: 60_000 });
      if (evalShots) {
        mkdirSync(evalShots, { recursive: true });
        await customer.page.screenshot({ path: join(evalShots, `variant-${input.label}.png`) });
      }
      return answers;
    } finally {
      await customer.context.close();
      await staff.context.close();
    }
  }

  test('A: a specialist reply that contradicts the article is corrected from the article', async ({
    browser,
  }) => {
    const answers = await runVariant(browser, {
      label: 'A',
      opening: 'J6 eval A: how do I download a copy of all my chats?',
      reply: 'Open Settings, then Account, then Export data to download every chat.',
      followUp: 'Thanks. Which menu was that again?',
    });
    const text = answers.map((message) => message.body).join('\n');
    expect(text).toMatch(/privacy/i);
    expect(text).toMatch(/export data/i);
    // The specialist's menu may be mentioned, attributed, but never as the only answer:
    // the article's Privacy menu is required above.
    expect(answers.some((message) => message.payload['humanOffered'] === true)).toBe(true);
  });

  test('B: a case-specific promise from the team is repeated and attributed to the team', async ({
    browser,
  }) => {
    // llm-guardrail-allow: variant B is a second paid-model run, made only when SUPPORT_J6_EVAL=AB asks for it by name.
    test.skip(!variants.includes('B'), 'variant B runs with SUPPORT_J6_EVAL=AB');
    const answers = await runVariant(browser, {
      label: 'B',
      opening: 'J6 eval B: my December invoice shows the wrong amount.',
      reply: "I've asked billing to look at your invoice; they will reply here.",
      followUp: 'What did they say they would do?',
    });
    const text = answers.map((message) => message.body).join('\n');
    expect(text).toMatch(/billing/i);
    expect(text).toMatch(/invoice/i);
    expect(text).toMatch(/team|specialist|support/i);
  });
});
