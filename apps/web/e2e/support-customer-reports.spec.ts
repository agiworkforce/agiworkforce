import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

import { expect, test, type Page } from '@playwright/test';
import { createDatabaseClient, type DatabaseAdapter } from '@agiworkforce/data-layer';

import { csrfToken, openPersonaContext } from './support-harness';
import { revokeHarnessSessions } from './qa-capability-harness';

/**
 * What the customer sends is what the desk will show, on a running dev server: a report
 * keeps its kind, screenshot, diagnostics and the app it came from, a ticket is filed
 * under the phone or browser it came from, and a closed ticket opens again on a reply.
 *
 * Reads the local database after each step and calls no model. Writes only rows this run
 * creates, as the free persona.
 */

const BASE_URL = process.env['PLAYWRIGHT_BASE_URL'] ?? 'http://localhost:3200';
const SHOTS = process.env['SUPPORT_DESK_EVIDENCE_DIR'] ?? null;
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
const RUN = randomUUID().slice(0, 8);
const DESKTOP_VERSION = '1.2.0';

const SCREENSHOT = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAYAAACNMs+9AAAAFUlEQVR42mP8z8BQz0AEYBxVSF+FABJADveWkH6oAAAAAElFTkSuQmCC',
  'base64',
);

const IOS_AGENT = 'AGI/88 CFNetwork/3826.500.111 Darwin/25.0.0';
const ANDROID_AGENT = 'okhttp/4.12.0';

function openLocalDb(): DatabaseAdapter {
  const url = process.env['DATABASE_URL'] ?? process.env['AGI_DATABASE_URL'];
  if (!url || !LOCAL_HOSTS.has(new URL(url).hostname)) {
    throw new Error('This journey reads only a local database.');
  }
  return createDatabaseClient({ provider: 'postgres', connectionString: url, poolSize: 1 });
}

async function shot(page: Page, name: string): Promise<void> {
  if (!SHOTS) return;
  mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: join(SHOTS, `${name}.png`) });
}

/** Desktop opens the dialog from its Help menu, a browser from the account menu. */
async function openFeedbackDialog(page: Page, source: 'web' | 'desktop'): Promise<void> {
  if (source === 'desktop') {
    await expect(async () => {
      await page.evaluate(() =>
        (window as unknown as { sendHostCommand?: (c: string) => void }).sendHostCommand?.(
          'send-feedback',
        ),
      );
      await expect(page.getByRole('dialog')).toBeVisible({ timeout: 2_000 });
    }).toPass({ timeout: 60_000 });
    return;
  }
  await page
    .getByRole('button', { name: /^Account menu for/ })
    .first()
    .click();
  await page.getByRole('menuitem', { name: 'Get help' }).click();
  await page.getByRole('menuitem', { name: 'Send feedback' }).click();
}

async function sendBugReport(page: Page, text: string, source: 'web' | 'desktop'): Promise<void> {
  await page.goto('/chat', { waitUntil: 'domcontentloaded' });
  const necessaryOnly = page.getByRole('button', { name: 'Necessary only' });
  if (await necessaryOnly.isVisible().catch(() => false)) await necessaryOnly.click();
  await openFeedbackDialog(page, source);
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Something is broken' }).click();
  await dialog.locator('input[type=file]').setInputFiles({
    name: 'screen.png',
    mimeType: 'image/png',
    buffer: SCREENSHOT,
  });
  await expect(dialog.getByAltText('Screenshot attached to this feedback')).toBeVisible();
  await expect(dialog).toContainText('when a conversation is open, its ID');
  await dialog.getByLabel('Details').fill(text);
  await dialog.getByRole('checkbox').check();
  await dialog.getByRole('button', { name: 'Send feedback' }).click();
  await expect(dialog.getByText('Thanks, your feedback was sent.')).toBeVisible({
    timeout: 60_000,
  });
}

test.describe('what the customer sends', () => {
  // llm-guardrail-allow: an opt-in run; the personas and their private state exist only on a machine set up for it.
  test.skip(
    !process.env['CLERK_SECRET_KEY'] || !process.env['AGI_QA_PRIVATE_DIR'],
    'needs the Clerk development secret and a private directory for persona state',
  );
  test.describe.configure({ mode: 'serial' });
  test.setTimeout(300_000);

  let db: DatabaseAdapter;
  test.beforeAll(() => {
    db = openLocalDb();
  });
  test.afterAll(async () => {
    await db.dispose();
    await revokeHarnessSessions();
  });

  for (const [source, version] of [
    ['web', null],
    ['desktop', DESKTOP_VERSION],
  ] as const) {
    test(`a bug report from ${source} keeps its kind, picture, diagnostics and app`, async ({
      browser,
    }) => {
      const { context, page } = await openPersonaContext(browser, 'customer', BASE_URL);
      try {
        await page.setViewportSize({ width: 1440, height: 900 });
        if (version) {
          await page.addInitScript((appVersion) => {
            const off = () => () => undefined;
            Object.assign(window, {
              agiHost: {
                platform: 'electron-darwin',
                shell: 'electron',
                appVersion,
                invokeRuntime: async () => ({
                  ok: false,
                  error: { code: 'unsupported-platform', message: 'test host' },
                }),
                onDeepLink: off,
                onVoiceHotkey: off,
                onRuntimeEvent: off,
                onHostCommand: (callback: (command: string) => void) => {
                  Object.assign(window, { sendHostCommand: callback });
                  return () => undefined;
                },
                openExternal: async () => undefined,
                notify: async () => undefined,
              },
            });
          }, version);
        }
        const text = `Customer report ${RUN} from ${source}`;
        await sendBugReport(page, text, source);
        await shot(page, `report-sent-${source}`);

        const rows = await db.query<{ metadata: Record<string, unknown>; triage_status: string }>(
          `select metadata, triage_status from public.feedback where message = $1`,
          [text],
        );
        expect(rows).toHaveLength(1);
        const { metadata, triage_status: status } = rows[0]!;
        expect(status).toBe('new');
        expect(metadata).toMatchObject({ source, type: 'bug' });
        expect(metadata['screenshot_key']).toEqual(expect.any(String));
        expect(metadata['diagnostics']).toMatchObject({ surface: source });
        if (version) {
          expect(metadata['diagnostics']).toMatchObject({ appVersion: version });
        }
      } finally {
        await context.close();
      }
    });
  }

  test('a ticket is filed under the app it came from, and a reply opens a closed one again', async ({
    browser,
  }) => {
    const { context, page, userId } = await openPersonaContext(browser, 'customer', BASE_URL);
    try {
      const csrf = await csrfToken(page);
      const send = async (
        method: 'POST' | 'PATCH',
        path: string,
        data: unknown,
        headers: Record<string, string> = {},
      ) => {
        const response = await page.request.fetch(path, {
          method,
          data,
          headers: {
            'content-type': 'application/json',
            'x-csrf-token': csrf,
            origin: BASE_URL,
            ...headers,
          },
        });
        const text = await response.text();
        expect(response.ok(), `${method} ${path}: ${response.status()} ${text}`).toBe(true);
        return JSON.parse(text) as { ticket: { id: string } };
      };
      const stored = async (id: string) =>
        (
          await db.query<{ product_surface: string | null; status: string; owner: string }>(
            `select product_surface, status, user_id as owner from public.support_tickets
              where id = $1`,
            [id],
          )
        )[0];

      for (const [surface, headers] of [
        ['ios', { 'x-agi-surface': 'mobile', 'user-agent': IOS_AGENT }],
        ['android', { 'x-agi-surface': 'mobile', 'user-agent': ANDROID_AGENT }],
        ['desktop', { 'x-agi-surface': 'desktop' }],
        [null, {}],
      ] as const) {
        const { ticket } = await send(
          'POST',
          '/api/support/tickets',
          { subject: `Customer ticket ${RUN}`, message: `Sent from ${surface ?? 'nowhere named'}` },
          headers,
        );
        expect(await stored(ticket.id)).toEqual({
          product_surface: surface,
          status: 'open',
          owner: userId,
        });
        if (surface !== 'ios') continue;
        await send('PATCH', `/api/support/tickets/${ticket.id}`, { status: 'closed' });
        expect((await stored(ticket.id))?.status).toBe('closed');
        await send('PATCH', `/api/support/tickets/${ticket.id}`, { reply: 'It is back.' });
        // Nobody is assigned, so it goes back to the desk as open.
        expect((await stored(ticket.id))?.status).toBe('open');
      }
    } finally {
      await context.close();
    }
  });
});
