import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

import { expect, test, type Page } from '@playwright/test';
import { createDatabaseClient } from '@agiworkforce/data-layer';
import type { SupportMetricsView } from '@agiworkforce/cloud-contracts/support';

import { csrfToken, openPersonaContext, type SupportPersona } from './support-harness';
import { revokeHarnessSessions } from './qa-capability-harness';

/**
 * J10, metrics, on a running dev server. It builds a controlled set of four
 * conversations: one the assistant resolved and the customer confirmed, one a person
 * resolved, one escalated and still waiting, one resolved and then reopened by the
 * customer. It then counts the same things by hand in SQL and checks the metrics
 * route agrees for a window that brackets the run, and that the desk's Metrics view
 * shows the counts SQL gives for the window the view itself asked for.
 *
 * One assistant turn (the conversation the assistant resolves). Writes only into the
 * conversations it starts. Reads the local database (DATABASE_URL, localhost only).
 */

const BASE_URL = process.env['PLAYWRIGHT_BASE_URL'] ?? 'http://localhost:3200';
const SHOTS = process.env['SUPPORT_DESK_EVIDENCE_DIR'] ?? null;
/** The paid personas are reserved for the payment journeys, whose limits they need. */
const CUSTOMER_PERSONAS: readonly SupportPersona[] = ['customer', 'customer2'];
const CUSTOMER: SupportPersona =
  CUSTOMER_PERSONAS.find((persona) => persona === process.env['SUPPORT_JOURNEY_CUSTOMER']) ??
  'customer2';
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
/** Reasons that mean a case came out of a messenger conversation. */
const FROM_CONVERSATION = [
  'user_requested',
  'ai_recommended',
  'ai_unable',
  'refund_review',
  'account_access',
  'policy_exception',
];

type Db = ReturnType<typeof createDatabaseClient>;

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

interface HandCounts {
  conversations: number;
  casesOpened: number;
  escalated: number;
  reopened: number;
  aiResolved: number;
  resolved: number;
}

/** The counts, written from the metric definitions in the contract, for [from, to). */
async function handCount(db: Db, from: string, to: string, ids?: string[]): Promise<HandCounts> {
  const only = ids ? 'and s.id = any($3::uuid[])' : '';
  const params = ids ? [from, to, ids] : [from, to];
  const [row] = await db.query<Record<string, string>>(
    `select
       (select count(*) from public.support_handoff_sessions s
         where s.created_at >= $1 and s.created_at < $2 ${only}) as conversations,
       (select count(*) from public.support_tickets t
         where t.created_at >= $1 and t.created_at < $2
           ${ids ? 'and t.handoff_session_id = any($3::uuid[])' : ''}) as cases_opened,
       (select count(*) from public.support_tickets t
          ${ids ? 'join public.support_handoff_sessions s on s.id = t.handoff_session_id' : ''}
         where t.created_at >= $1 and t.created_at < $2
           and t.escalation_reason = any('{${FROM_CONVERSATION.join(',')}}'::text[]) ${only}) as escalated,
       (select count(*) from public.support_tickets t
          ${ids ? 'join public.support_handoff_sessions s on s.id = t.handoff_session_id' : ''}
         where t.reopened_at >= $1 and t.reopened_at < $2 ${only}) as reopened,
       (select count(*) from public.support_handoff_sessions s
         where s.resolution = 'ai_confirmed' and s.resolution_at >= $1 and s.resolution_at < $2
           and not exists (select 1 from public.support_tickets t where t.handoff_session_id = s.id)
           ${only}) as ai_resolved,
       (select count(*) from public.support_tickets t
          join public.support_handoff_sessions s on s.id = t.handoff_session_id
         where t.resolved_at >= $1 and t.resolved_at < $2 ${only}) as resolved`,
    params,
  );
  return {
    conversations: Number(row?.['conversations']),
    casesOpened: Number(row?.['cases_opened']),
    escalated: Number(row?.['escalated']),
    reopened: Number(row?.['reopened']),
    aiResolved: Number(row?.['ai_resolved']),
    resolved: Number(row?.['resolved']),
  };
}

/** Cases with no conversation (forms, appeals) do not join; counted apart for the window. */
async function casesWithoutConversation(db: Db, from: string, to: string): Promise<number> {
  const [row] = await db.query<{ count: string }>(
    `select count(*) from public.support_tickets
      where created_at >= $1 and created_at < $2 and handoff_session_id is null`,
    [from, to],
  );
  return Number(row?.count ?? 0);
}

async function resolvedWithoutConversation(db: Db, from: string, to: string): Promise<number> {
  const [row] = await db.query<{ count: string }>(
    `select count(*) from public.support_tickets
      where resolved_at >= $1 and resolved_at < $2 and handoff_session_id is null`,
    [from, to],
  );
  return Number(row?.count ?? 0);
}

async function expectMetricsMatch(db: Db, metrics: SupportMetricsView): Promise<HandCounts> {
  const { from, to } = metrics.window;
  const hand = await handCount(db, from, to);
  expect(metrics.conversations).toBe(hand.conversations);
  expect(metrics.casesOpened).toBe(hand.casesOpened);
  expect(metrics.escalated).toBe(hand.escalated);
  expect(metrics.reopened).toBe(hand.reopened);
  expect(metrics.aiResolved).toBe(hand.aiResolved);
  expect(metrics.resolutionTime.count).toBe(
    hand.resolved + (await resolvedWithoutConversation(db, from, to)),
  );
  return hand;
}

test('the metrics route refuses a signed-out caller', async ({ request }) => {
  const now = new Date();
  const response = await request.fetch(
    `${BASE_URL}/api/support/staff/metrics?from=${new Date(now.getTime() - 3_600_000).toISOString()}&to=${now.toISOString()}`,
  );
  expect([401, 403, 404]).toContain(response.status());
});

test.describe('with signed-in personas', () => {
  // llm-guardrail-allow: an opt-in run; the personas, their private state and the local database exist only on a machine set up for it.
  test.skip(
    !process.env['CLERK_SECRET_KEY'] ||
      !process.env['AGI_QA_PRIVATE_DIR'] ||
      !process.env['DATABASE_URL'],
    'needs the Clerk development secret, a private directory and the local database',
  );
  test.describe.configure({ mode: 'serial' });
  test.setTimeout(420_000);

  test.afterAll(async () => {
    await revokeHarnessSessions();
  });

  test('the desk metrics equal hand counts from SQL for a controlled set', async ({ browser }) => {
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
      const startedAt = new Date(Date.now() - 1_000).toISOString();
      const conversationIds: string[] = [];

      const start = async (message?: string) => {
        const created = await call(customer.page, 'POST', '/api/support/conversations', {
          clientConversationId: clientId('j10'),
          surface: 'app',
          ...(message ? { message: { clientMessageId: clientId('msg'), body: message } } : {}),
        });
        expect(created.status, created.text).toBe(201);
        const id = (created.json as { conversation: { id: string } }).conversation.id;
        conversationIds.push(id);
        return id;
      };
      const escalate = async (conversationId: string, details: string) => {
        const answer = await call(
          customer.page,
          'POST',
          `/api/support/conversations/${conversationId}/escalate`,
          { reason: 'user_requested', category: 'billing', details },
        );
        expect(answer.status, answer.text).toBeLessThan(300);
        return (answer.json as { case: { ticketId: string } }).case.ticketId;
      };
      const resolveByPerson = async (ticketId: string, body: string) => {
        const read = await call(staff.page, 'GET', `/api/support/staff/tickets/${ticketId}`);
        expect(read.status, read.text).toBe(200);
        const { nextAfter: lastSeenSeq } = read.json as { nextAfter: number };
        const answer = await call(
          staff.page,
          'POST',
          `/api/support/staff/tickets/${ticketId}/replies`,
          { clientMessageId: clientId('reply'), body, then: 'resolved', lastSeenSeq },
        );
        expect(answer.status, answer.text).toBeLessThan(300);
      };
      const customerSays = async (conversationId: string, body: string) => {
        const answer = await call(
          customer.page,
          'POST',
          `/api/support/conversations/${conversationId}/messages`,
          { clientMessageId: clientId('msg'), body },
        );
        expect(answer.status, answer.text).toBeLessThan(300);
      };

      // 1. The assistant answers and the customer confirms it solved the problem.
      const aiResolved = await start('J10: how do I download a copy of my data?');
      await expect
        .poll(
          async () =>
            (
              (await call(customer.page, 'GET', `/api/support/conversations/${aiResolved}`))
                .json as { messages: { author: string }[] }
            ).messages.some((message) => message.author === 'ai'),
          { timeout: 90_000, intervals: [2_000] },
        )
        .toBe(true);
      const closed = await call(
        customer.page,
        'POST',
        `/api/support/conversations/${aiResolved}/close`,
        { outcome: 'resolved' },
      );
      expect(closed.status, closed.text).toBeLessThan(300);

      // 2. A person resolves it.
      const humanResolved = await start();
      await resolveByPerson(
        await escalate(humanResolved, 'J10: human-resolved case.'),
        'J10: corrected.',
      );

      // 3. Escalated and still waiting.
      const pending = await start();
      await escalate(pending, 'J10: pending case.');

      // 4. Resolved, then reopened by the customer.
      const reopened = await start();
      await resolveByPerson(await escalate(reopened, 'J10: reopened case.'), 'J10: done.');
      await customerSays(reopened, 'J10: it is still wrong.');

      // The controlled set alone, by hand.
      const endedAt = new Date(Date.now() + 1_000).toISOString();
      await new Promise((resolve) => setTimeout(resolve, 1_500));
      const mine = await handCount(db, startedAt, endedAt, conversationIds);
      expect(mine).toEqual({
        conversations: 4,
        casesOpened: 3,
        escalated: 3,
        reopened: 1,
        aiResolved: 1,
        // The reopened case is no longer resolved: reopening clears its resolution time.
        resolved: 1,
      });

      // The route, for a window bracketing the run, equals the hand count over it.
      const params = new URLSearchParams({ from: startedAt, to: endedAt });
      const answer = await call(staff.page, 'GET', `/api/support/staff/metrics?${params}`);
      expect(answer.status, answer.text).toBe(200);
      const metrics = answer.json as SupportMetricsView;
      const hand = await expectMetricsMatch(db, metrics);
      const others = {
        conversations: hand.conversations - mine.conversations,
        casesWithoutConversation: await casesWithoutConversation(db, startedAt, endedAt),
      };
      test.info().annotations.push({
        type: 'metrics',
        description: JSON.stringify({ window: metrics.window, mine, hand, others }),
      });

      // The desk's Metrics view shows the counts SQL gives for the window it asked for.
      await staff.page.emulateMedia({ colorScheme: 'dark' });
      await staff.page.setViewportSize({ width: 1440, height: 900 });
      await staff.page.goto('/admin/support?pane=metrics', { waitUntil: 'domcontentloaded' });
      const region = staff.page.getByRole('region', { name: 'Support metrics' });
      await expect(region.getByText('Conversations', { exact: true })).toBeVisible({
        timeout: 60_000,
      });
      const dayWindow = staff.page.waitForResponse((response) => {
        if (!response.url().includes('/api/support/staff/metrics') || response.status() !== 200) {
          return false;
        }
        const url = new URL(response.url());
        const span =
          Date.parse(url.searchParams.get('to') ?? '') -
          Date.parse(url.searchParams.get('from') ?? '');
        return span === 86_400_000;
      });
      await region.getByLabel('Window').selectOption('1');
      const rendered = (await (await dayWindow).json()) as SupportMetricsView;
      await expectMetricsMatch(db, rendered);
      const value = (metric: keyof SupportMetricsView) =>
        region.getByTestId(`desk-metric-${metric}`);
      await expect(value('conversations')).toHaveText(String(rendered.conversations));
      await expect(value('aiResolved')).toHaveText(String(rendered.aiResolved));
      await expect(value('escalated')).toHaveText(String(rendered.escalated));
      await expect(value('casesOpened')).toHaveText(String(rendered.casesOpened));
      await expect(value('reopened')).toHaveText(String(rendered.reopened));
      if (SHOTS) {
        mkdirSync(SHOTS, { recursive: true });
        await staff.page.screenshot({ path: join(SHOTS, 'desk-metrics-1440-dark.png') });
      }
    } finally {
      await db.dispose();
      await customer.context.close();
      await staff.context.close();
    }
  });
});
