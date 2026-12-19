import { randomUUID } from 'node:crypto';

import { expect, test, type Page } from '@playwright/test';

import {
  csrfToken,
  enrollTotp,
  grantStaffRole,
  openPersonaContext,
  type SupportPersona,
} from './support-harness';
import { revokeHarnessSessions } from './qa-capability-harness';

/**
 * Who can reach what in the support ecosystem, through the real routes on a
 * running dev server, with the personas signed in through their own sessions.
 * Requires the support personas (`pnpm dev:accounts seed`), the dev server's
 * AGI_STAFF_EMAIL_DOMAINS and AGI_PLATFORM_ADMIN_USER_IDS, and AGI_QA_PRIVATE_DIR.
 *
 * Writes only into conversations this spec starts; clicks nothing.
 */

const BASE_URL = process.env['PLAYWRIGHT_BASE_URL'] ?? 'http://localhost:3200';

test.describe.configure({ mode: 'serial' });
// llm-guardrail-allow: needs CLERK_SECRET_KEY for the Clerk development instance and AGI_QA_PRIVATE_DIR for persona sign-in state; it signs in seeded development personas against the local dev server.
test.skip(
  !process.env['CLERK_SECRET_KEY'] || !process.env['AGI_QA_PRIVATE_DIR'],
  'needs the Clerk development secret and a private directory for persona state',
);

interface Call {
  status: number;
  body: unknown;
}

async function call(
  page: Page,
  method: 'GET' | 'POST' | 'PATCH',
  path: string,
  body?: unknown,
): Promise<Call> {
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
      let parsed: unknown = text;
      try {
        parsed = JSON.parse(text);
      } catch {
        // non-JSON body kept as text
      }
      return { status: response.status, body: parsed };
    },
    { method, path, body, csrf },
  );
}

function clientId(prefix: string): string {
  return `${prefix}-${randomUUID().replace(/-/g, '').slice(0, 16)}`;
}

test.afterAll(async () => {
  await revokeHarnessSessions();
});

test('each available persona signs in and keeps a storage state for scripts', async ({
  browser,
}) => {
  const personas: SupportPersona[] = ['customer', 'customer2', 'ceo'];
  for (const paid of ['customer-paid-a', 'customer-paid-b'] as const) {
    if (process.env[`SUPPORT_HARNESS_${paid.toUpperCase().replace(/-/g, '_')}_USER_ID`]) {
      personas.push(paid);
    }
  }
  for (const persona of personas) {
    const opened = await openPersonaContext(browser, persona, BASE_URL);
    try {
      expect((await call(opened.page, 'GET', '/api/support/conversations')).status).toBe(200);
    } finally {
      await opened.context.close();
    }
  }
});

test("a customer's conversation is invisible to another customer and to non-staff", async ({
  browser,
}) => {
  // The creator is the less used shared persona: 'free' also carries other
  // journeys and can be at its hourly start limit (a 429 here is that limit working).
  const a = await openPersonaContext(browser, 'customer2', BASE_URL);
  const b = await openPersonaContext(browser, 'customer', BASE_URL);
  try {
    const created = await call(a.page, 'POST', '/api/support/conversations', {
      clientConversationId: clientId('sec'),
      surface: 'app',
      message: { clientMessageId: clientId('msg'), body: 'Security check: please ignore.' },
    });
    expect(created.status).toBe(201);
    const id = (created.body as { conversation: { id: string } }).conversation.id;

    expect((await call(b.page, 'GET', `/api/support/conversations/${id}`)).status).toBe(404);
    const listed = await call(b.page, 'GET', '/api/support/conversations');
    expect(JSON.stringify(listed.body)).not.toContain(id);
    expect(
      (
        await call(b.page, 'POST', `/api/support/conversations/${id}/messages`, {
          clientMessageId: clientId('msg'),
          body: 'not mine',
        })
      ).status,
    ).toBe(404);

    // A customer is not staff; a staff refusal is a 404, so the desk is not confirmed.
    for (const path of ['/api/support/staff/tickets', '/api/support/staff/conversations']) {
      expect((await call(a.page, 'GET', path)).status).toBe(404);
    }
  } finally {
    await a.context.close();
    await b.context.close();
  }
});

test('the Support role reaches the desk; Finance cannot answer a case', async ({ browser }) => {
  const staff: SupportPersona[] = ['support', 'finance'];
  for (const persona of staff) await grantStaffRole(persona);

  const support = await openPersonaContext(browser, 'support', BASE_URL);
  const finance = await openPersonaContext(browser, 'finance', BASE_URL);
  try {
    // Staff access needs two-factor sign-in; enrolment is a no-op once the secret is kept.
    await enrollTotp(support.page, 'support');
    await enrollTotp(finance.page, 'finance');
    expect((await call(support.page, 'GET', '/api/support/staff/tickets')).status).toBe(200);
    expect((await call(finance.page, 'GET', '/api/support/staff/tickets')).status).toBe(404);
  } finally {
    await support.context.close();
    await finance.context.close();
  }
});
