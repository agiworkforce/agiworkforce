import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

import { expect, test, type Page } from '@playwright/test';
import { createDatabaseClient, type DatabaseAdapter } from '@agiworkforce/data-layer';

import {
  csrfToken,
  enrollTotp,
  grantStaffRole,
  openPersonaContext,
  type SupportPersona,
} from './support-harness';
import {
  CONSOLE_ACCOUNTS_PAGE,
  accountHref,
  staffAccountsPage,
} from '../features/admin/lib/account-links';
import { revokeHarnessSessions } from './qa-capability-harness';

/**
 * One desk for every report and conversation, on a running dev server: a customer sends
 * a bug report with a screenshot and diagnostics, a specialist finds it behind 150 ratings, answers it as one case and resolves it, and the report follows.
 * A finished conversation the assistant handled is then read in full without a takeover,
 * past the first page, and the read is in the audit log. The specialist is the CEO unless
 * SUPPORT_DESK_JOURNEY_STAFF names `support`, which needs AGI_STAFF_EMAIL_DOMAINS to list
 * the dev accounts' domain on the running server.
 *
 * Reads the local database after each step. Writes only rows this run creates and
 * removes the ones it seeds. One assistant turn.
 */

const BASE_URL = process.env['PLAYWRIGHT_BASE_URL'] ?? 'http://localhost:3200';
const STAFF: SupportPersona =
  process.env['SUPPORT_DESK_JOURNEY_STAFF'] === 'support' ? 'support' : 'ceo';
const SHOTS = process.env['SUPPORT_DESK_EVIDENCE_DIR'] ?? null;
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
const RUN = randomUUID().slice(0, 8);
const RATINGS = 150;
const FINISHED = 30;

const SCREENSHOT = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAYAAACNMs+9AAAAFUlEQVR42mP8z8BQz0AEYBxVSF+FABJADveWkH6oAAAAAElFTkSuQmCC',
  'base64',
);

function openLocalDb(): DatabaseAdapter {
  const url = process.env['DATABASE_URL'];
  if (!url || !LOCAL_HOSTS.has(new URL(url).hostname)) {
    throw new Error('This journey reads and seeds only a local database.');
  }
  return createDatabaseClient({ provider: 'postgres', connectionString: url, poolSize: 1 });
}

async function call(
  page: Page,
  method: 'GET' | 'POST' | 'PATCH',
  path: string,
  body?: unknown,
): Promise<{ status: number; json: unknown }> {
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
      return {
        status: response.status,
        json: (await response.json().catch(() => null)) as unknown,
      };
    },
    { method, path, body, csrf },
  );
}

async function declineOptionalCookies(page: Page): Promise<void> {
  const necessaryOnly = page.getByRole('button', { name: 'Necessary only' });
  const asked = await necessaryOnly.waitFor({ timeout: 2_000 }).then(
    () => true,
    () => false,
  );
  if (asked) await necessaryOnly.click();
}

async function shot(page: Page, name: string): Promise<void> {
  if (!SHOTS) return;
  await declineOptionalCookies(page);
  mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: join(SHOTS, `${name}.png`) });
}

test.describe('every report and conversation in one desk', () => {
  // llm-guardrail-allow: an opt-in run; the personas and their private state exist only on a machine set up for it.
  test.skip(
    !process.env['CLERK_SECRET_KEY'] || !process.env['AGI_QA_PRIVATE_DIR'],
    'needs the Clerk development secret and a private directory for persona state',
  );
  test.describe.configure({ mode: 'serial' });
  test.setTimeout(600_000);

  let db: DatabaseAdapter;
  test.beforeAll(async () => {
    db = openLocalDb();
    if (STAFF === 'support') await grantStaffRole(STAFF);
  });
  test.afterAll(async () => {
    await db.execute(`delete from public.feedback where subject = $1`, [`Seeded rating ${RUN}`]);
    await db.execute(`delete from public.support_handoff_sessions where title = $1`, [
      `Seeded conversation ${RUN}`,
    ]);
    await db.dispose();
    await revokeHarnessSessions();
  });

  test('the running server admits the staff persona', async ({ browser }) => {
    const staff = await openPersonaContext(browser, STAFF, BASE_URL);
    try {
      if (STAFF === 'support') await enrollTotp(staff.page, STAFF);
      const response = await call(staff.page, 'GET', '/api/support/staff/tickets');
      expect(
        response.status,
        `${BASE_URL} does not accept the ${STAFF} persona as staff. Give the server the values of personaEnvironment() (AGI_PLATFORM_ADMIN_USER_IDS, AGI_STAFF_EMAIL_DOMAINS) and restart it.`,
      ).toBe(200);
    } finally {
      await staff.context.close();
    }
  });

  test('a bug report is found behind the ratings, answered as one case and follows it', async ({
    browser,
  }) => {
    const customer = await openPersonaContext(browser, 'customer', BASE_URL);
    const staff = await openPersonaContext(browser, STAFF, BASE_URL);
    try {
      if (STAFF === 'support') await enrollTotp(staff.page, STAFF);
      await customer.page.setViewportSize({ width: 1440, height: 900 });
      await staff.page.setViewportSize({ width: 1440, height: 1000 });

      // The customer reports from the account menu, with a screenshot and diagnostics.
      const text = `Reports journey ${RUN}: the export button does nothing.`;
      await customer.page.goto('/chat', { waitUntil: 'domcontentloaded' });
      await declineOptionalCookies(customer.page);
      await customer.page
        .getByRole('button', { name: /^Account menu for/ })
        .first()
        .click();
      await customer.page.getByRole('menuitem', { name: 'Get help' }).click();
      await customer.page.getByRole('menuitem', { name: 'Send feedback' }).click();
      const dialog = customer.page.getByRole('dialog');
      await dialog.getByRole('button', { name: 'Something is broken' }).click();
      await dialog.locator('input[type=file]').setInputFiles({
        name: 'screen.png',
        mimeType: 'image/png',
        buffer: SCREENSHOT,
      });
      await expect(dialog.getByAltText('Screenshot attached to this feedback')).toBeVisible();
      await dialog.getByLabel('Details').fill(text);
      await dialog.getByRole('checkbox').check();
      await dialog.getByRole('button', { name: 'Send feedback' }).click();
      await expect(dialog.getByText('Thanks, your feedback was sent.')).toBeVisible({
        timeout: 60_000,
      });
      await shot(customer.page, '1-customer-report-sent');

      type StoredReport = { id: string; metadata: Record<string, unknown>; triage_status: string };
      const stored = async (): Promise<StoredReport & { support_ticket_id: string | null }> => {
        const rows = await db.query<StoredReport & { support_ticket_id: string | null }>(
          `select id, metadata, triage_status, support_ticket_id from public.feedback
            where message = $1`,
          [text],
        );
        expect(rows).toHaveLength(1);
        return rows[0]!;
      };
      const report = await stored();
      expect(report.metadata).toMatchObject({ source: 'web', type: 'bug' });
      expect(report.metadata['diagnostics']).toBeTruthy();
      const hasScreenshot = typeof report.metadata['screenshot_key'] === 'string';
      expect(hasScreenshot, 'the screenshot was stored').toBe(true);

      await db.execute(
        `insert into public.feedback (user_id, subject, message, metadata)
         select $1, $2, 'An answer in web chat.',
                '{"source":"web","feedback_context":"response_rating","rating":"up"}'::jsonb
           from generate_series(1, $3::int)`,
        [customer.userId, `Seeded rating ${RUN}`, RATINGS],
      );

      // The specialist finds it under New, with the counts the database gives.
      await staff.page.goto('/admin/support?pane=feedback', { waitUntil: 'domcontentloaded' });
      const pane = staff.page.getByRole('region', { name: 'Reports and feedback' });
      const item = pane.getByTestId('feedback-item').filter({ hasText: text });
      await expect(item).toBeVisible({ timeout: 60_000 });
      const [totals] = await db.query<{ reports: string; ratings: string; fresh: string }>(
        `select count(*) filter (where metadata->>'rating' is null) as reports,
                count(*) filter (where metadata->>'rating' is not null) as ratings,
                count(*) filter (where metadata->>'rating' is null and triage_status = 'new') as fresh
           from public.feedback`,
      );
      await expect(
        pane.getByRole('button', { name: `Reports (${totals!.reports})` }),
      ).toBeVisible();
      await expect(pane.getByRole('button', { name: `New (${totals!.fresh})` })).toBeVisible();
      await expect(item).toContainText('bug');
      const picture = item.getByAltText('Screenshot attached to this feedback');
      await expect
        .poll(() => picture.evaluate((image: HTMLImageElement) => image.naturalWidth))
        .toBeGreaterThan(0);
      await shot(staff.page, '2-reports-new');

      const ratings = pane.getByRole('button', { name: `Ratings (${totals!.ratings})` });
      await ratings.click();
      await expect(pane.getByTestId('feedback-item')).toHaveCount(50, { timeout: 30_000 });
      await pane.getByRole('button', { name: 'Show more' }).click();
      await expect(pane.getByTestId('feedback-item')).toHaveCount(100, { timeout: 30_000 });
      await shot(staff.page, '3-ratings-second-page');

      // The account link lands on the page this role may open.
      await pane.getByRole('button', { name: /^Reports/ }).click();
      await expect(item).toBeVisible({ timeout: 30_000 });
      await expect(item.getByRole('link', { name: 'Open account' })).toHaveAttribute(
        'href',
        accountHref(
          STAFF === 'support' ? staffAccountsPage('support')! : CONSOLE_ACCOUNTS_PAGE,
          customer.userId,
        ),
      );
      await item.getByRole('link', { name: 'Open account' }).click();
      await expect(staff.page).toHaveURL(/account=/);
      const [profile] = await db.query<{ email: string }>(
        `select email from public.profiles where id = $1`,
        [customer.userId],
      );
      await expect(staff.page.getByText(profile!.email).first()).toBeVisible({ timeout: 60_000 });
      await shot(staff.page, '4-account-opened-from-the-report');

      // One case, whatever is pressed afterwards, and its link stays under New.
      await staff.page.goto('/admin/support?pane=feedback', { waitUntil: 'domcontentloaded' });
      await item.getByRole('button', { name: 'Reply with a ticket' }).click({ timeout: 60_000 });
      const confirm = staff.page.getByRole('alertdialog');
      await expect(confirm).not.toContainText(/email/i);
      await confirm.getByRole('button', { name: 'Open ticket' }).click();
      await expect(item.getByRole('link', { name: 'Open the case' })).toBeVisible({
        timeout: 60_000,
      });
      await expect(
        pane.getByRole('button', { name: `New (${Number(totals!.fresh) - 1})` }),
      ).toHaveAttribute('aria-pressed', 'true');
      await shot(staff.page, '4b-ticket-opened-under-new');
      const ticketId = (await stored()).support_ticket_id;
      expect(ticketId).toBeTruthy();
      const again = await call(staff.page, 'POST', '/api/operator', {
        action: 'feedback-ticket',
        feedbackId: report.id,
      });
      expect(again.json).toMatchObject({ ticketId, created: false });
      const cases = await db.query<Record<string, unknown>>(
        `select id, category, product_surface, diagnostics is not null as has_diagnostics
           from public.support_tickets where subject like $1`,
        [`%${RUN}%`],
      );
      expect(cases).toEqual([
        { id: ticketId, category: 'feedback', product_surface: 'web', has_diagnostics: true },
      ]);

      // The case holds the report: picture, diagnostics, app and kind.
      await item.getByRole('link', { name: 'Open the case' }).click();
      const section = staff.page.getByRole('region', { name: 'Report' });
      await expect(section).toContainText('bug', { timeout: 60_000 });
      await expect
        .poll(() =>
          section.getByRole('img').evaluate((image: HTMLImageElement) => image.naturalWidth),
        )
        .toBeGreaterThan(0);
      await expect(staff.page.getByText('Diagnostics the customer shared')).toBeVisible();
      // The inbox beside the case has filters with the same names.
      const caseFields = staff.page
        .locator('header')
        .filter({ has: staff.page.getByRole('heading', { name: new RegExp(RUN) }) });
      await expect(caseFields.getByLabel('Category')).toHaveValue('feedback');
      await shot(staff.page, '5-case-with-the-report');

      // Assigned, prioritised, noted, answered, resolved.
      const statusOfCase = async () =>
        (
          await db.query<Record<string, unknown>>(
            `select status, priority, assigned_to_user_id from public.support_tickets where id = $1`,
            [ticketId],
          )
        )[0]!;
      await caseFields.getByLabel('Assignee').selectOption(staff.userId);
      await staff.page.getByRole('alertdialog').getByRole('button', { name: 'Assign' }).click();
      await expect
        .poll(async () => (await statusOfCase())['assigned_to_user_id'], { timeout: 30_000 })
        .toBe(staff.userId);
      await caseFields.getByLabel('Priority').selectOption('high');
      await expect
        .poll(async () => (await statusOfCase())['priority'], { timeout: 30_000 })
        .toBe('high');
      await staff.page.getByRole('tab', { name: 'Internal note' }).click();
      const note = `Reports journey note ${RUN}`;
      await staff.page.getByLabel('Internal note', { exact: true }).last().fill(note);
      await staff.page.getByRole('button', { name: /note$/i }).last().click();
      await expect(staff.page.getByRole('region', { name: 'Internal notes' })).toContainText(note, {
        timeout: 30_000,
      });
      await staff.page.getByRole('tab', { name: 'Reply to customer' }).click();
      const reply = `Reports journey reply ${RUN}: it is fixed.`;
      await staff.page.getByLabel('Reply to the customer').fill(reply);
      await staff.page.getByRole('button', { name: 'Send reply' }).click();
      await expect(staff.page.getByRole('log').getByText(reply)).toBeVisible({ timeout: 30_000 });
      await caseFields.getByLabel('Status').selectOption('resolved');
      await staff.page.getByRole('alertdialog').getByRole('button').last().click();
      await expect
        .poll(async () => (await statusOfCase())['status'], { timeout: 30_000 })
        .toBe('resolved');

      // Resolving the case resolved the report, and its link leads back to it.
      await section.getByRole('link', { name: 'Open the report' }).click();
      await expect(item).toContainText('Resolved', { timeout: 60_000 });
      await expect(item.getByRole('button', { name: /^Mark/ })).toHaveCount(0);
      await shot(staff.page, '6-report-resolved-with-its-case');
      const refused = await call(staff.page, 'POST', '/api/operator', {
        action: 'feedback-status',
        feedbackId: report.id,
        status: 'new',
      });
      expect(refused.status).toBe(409);

      // The customer reads the reply; closing leaves a resolved ticket as it is.
      const thread = await call(customer.page, 'GET', `/api/support/tickets/${ticketId}`);
      expect(JSON.stringify(thread.json)).toContain(reply);
      const closed = await call(customer.page, 'PATCH', `/api/support/tickets/${ticketId}`, {
        status: 'closed',
      });
      expect(closed.status).toBe(200);
      expect((await statusOfCase())['status']).toBe('resolved');

      // Given back to the assistant and closed by the customer, it still reopens for a person.
      const [{ version } = { version: 0 }] = await db.query<{ version: number }>(
        `select version from public.support_tickets where id = $1`,
        [ticketId],
      );
      const returned = await call(
        staff.page,
        'POST',
        `/api/support/staff/tickets/${ticketId}/return-to-assistant`,
        { expectedVersion: version },
      );
      expect(returned.status).toBeLessThan(300);
      const reply2 = `Reports journey ${RUN}: it is back.`;
      const reopened = await call(customer.page, 'PATCH', `/api/support/tickets/${ticketId}`, {
        reply: reply2,
      });
      expect(reopened.status).toBe(200);
      expect(JSON.stringify(reopened.json)).toContain(reply2);
      const [after] = await db.query<Record<string, unknown>>(
        `select t.status, t.waiting_on, t.reopened_count, s.handler
           from public.support_tickets t
           join public.support_handoff_sessions s on s.id = t.handoff_session_id
          where t.id = $1`,
        [ticketId],
      );
      expect(after).toEqual({
        status: 'in_progress',
        waiting_on: 'support',
        reopened_count: 1,
        handler: 'human_requested',
      });
      await staff.page.reload({ waitUntil: 'domcontentloaded' });
      await expect(item).toContainText('Read', { timeout: 60_000 });
    } finally {
      await customer.context.close();
      await staff.context.close();
    }
  });

  test('a phone report says iOS or Android, its version, build and device, and so does its case', async ({
    browser,
  }) => {
    const customer = await openPersonaContext(browser, 'customer', BASE_URL);
    const staff = await openPersonaContext(browser, STAFF, BASE_URL);
    try {
      await staff.page.setViewportSize({ width: 1440, height: 1000 });
      await staff.page.goto('/admin/support?pane=feedback', { waitUntil: 'domcontentloaded' });
      for (const [platform, label, device] of [
        ['ios', 'iOS', 'iPhone17,1'],
        ['android', 'Android', 'Pixel 10'],
      ] as const) {
        const message = `Phone report ${RUN} from ${platform}`;
        const sent = await call(customer.page, 'POST', '/api/mobile/feedback', {
          type: 'bug',
          message,
          client: {
            appVersion: '1.4.0',
            appBuild: '88',
            platform,
            osVersion: '16',
            deviceClass: 'phone',
            appMode: 'cloud',
            deviceModel: device,
          },
        });
        expect(sent.status).toBeLessThan(300);
        await staff.page.reload({ waitUntil: 'domcontentloaded' });
        const item = staff.page.getByTestId('feedback-item').filter({ hasText: message });
        await expect(item).toBeVisible({ timeout: 60_000 });
        for (const value of [label, '1.4.0', '88', '16', `${device}, phone`]) {
          await expect(item).toContainText(value);
        }
        await shot(staff.page, `7-phone-report-${platform}`);
        const [row] = await db.query<{ id: string }>(
          `select id from public.feedback where message = $1`,
          [message],
        );
        const opened = await call(staff.page, 'POST', '/api/operator', {
          action: 'feedback-ticket',
          feedbackId: row!.id,
        });
        const { ticketId } = opened.json as { ticketId: string };
        const [ticket] = await db.query<{ product_surface: string; subject: string }>(
          `select product_surface, subject from public.support_tickets where id = $1`,
          [ticketId],
        );
        expect(ticket).toEqual({ product_surface: platform, subject: `Feedback: ${message}` });
      }
    } finally {
      await customer.context.close();
      await staff.context.close();
    }
  });

  test('a finished conversation the assistant handled is read in full, past the first page, and audited', async ({
    browser,
  }) => {
    const customer = await openPersonaContext(browser, 'customer2', BASE_URL);
    const staff = await openPersonaContext(browser, STAFF, BASE_URL);
    try {
      const question = `Conversations journey ${RUN}: where do I find my invoices?`;
      const created = await call(customer.page, 'POST', '/api/support/conversations', {
        clientConversationId: `conv-${randomUUID().replace(/-/g, '').slice(0, 16)}`,
        surface: 'app',
        message: {
          clientMessageId: `msg-${randomUUID().replace(/-/g, '').slice(0, 16)}`,
          body: question,
        },
      });
      expect(created.status).toBe(201);
      const conversation = (created.json as { conversation: { id: string; referenceId: string } })
        .conversation;
      const read = () =>
        call(customer.page, 'GET', `/api/support/conversations/${conversation.id}`);
      type Thread = { messages: { author: string; body: string }[] };
      await expect
        .poll(
          async () =>
            ((await read()).json as Thread).messages.some(({ author }) => author === 'ai'),
          { timeout: 120_000, intervals: [2_000] },
        )
        .toBe(true);
      const answer = ((await read()).json as Thread).messages.find(
        ({ author }) => author === 'ai',
      )!;
      const closed = await call(
        customer.page,
        'POST',
        `/api/support/conversations/${conversation.id}/close`,
        { outcome: 'resolved' },
      );
      expect(closed.status).toBeLessThan(300);

      // Newer finished conversations push it past the first page.
      await db.execute(
        `insert into public.support_handoff_sessions
           (reference_id, owner_session_key, owner_user_id, surface, status, handler, title, last_activity_at)
         select 'AGI-SEED-' || upper($1) || '-' || n, $2, $2, 'web-app', 'closed', 'ai', $3, now()
           from generate_series(1, $4::int) n`,
        [RUN, customer.userId, `Seeded conversation ${RUN}`, FINISHED],
      );

      await staff.page.setViewportSize({ width: 1440, height: 1000 });
      await staff.page.goto('/admin/support?pane=conversations', {
        waitUntil: 'domcontentloaded',
      });
      const pane = staff.page.getByRole('region', { name: 'All conversations' });
      await pane.getByRole('button', { name: 'Finished' }).click({ timeout: 60_000 });
      await expect(pane.getByRole('listitem').first()).toBeVisible({ timeout: 60_000 });
      const entry = pane.getByRole('listitem').filter({ hasText: conversation.referenceId });
      await expect(entry).toHaveCount(0);
      await pane.getByRole('button', { name: 'Show more' }).click();
      await expect(entry).toBeVisible({ timeout: 30_000 });
      await entry.getByRole('button', { name: 'Read the conversation' }).click();
      const preview = staff.page.getByRole('region', { name: 'Conversation, read only' });
      await expect(preview.getByText(question)).toBeVisible({ timeout: 30_000 });
      await expect(preview.getByRole('log')).toContainText(
        answer.body.replace(/[*_`#[\]]/g, '').slice(0, 20),
      );
      await expect(preview.getByRole('textbox')).toHaveCount(0);
      await shot(staff.page, '8-finished-conversation-read');

      const [after] = await db.query<{ handler: string; cases: string }>(
        `select s.handler, (select count(*) from public.support_tickets t
                             where t.handoff_session_id = s.id) as cases
           from public.support_handoff_sessions s where s.id = $1`,
        [conversation.id],
      );
      expect(after).toEqual({ handler: 'ai', cases: '0' });
      const audit = await db.query<{ details: Record<string, unknown> }>(
        `select details from public.security_audit_logs
          where user_id = $1 and event_type = 'data_accessed'
            and details->>'resourceId' = $2`,
        [staff.userId, conversation.id],
      );
      expect(audit).toHaveLength(1);
      expect(audit[0]!.details).toMatchObject({
        resourceType: 'support_conversation',
        targetUserId: customer.userId,
        status: 'read',
      });
    } finally {
      await customer.context.close();
      await staff.context.close();
    }
  });
});
