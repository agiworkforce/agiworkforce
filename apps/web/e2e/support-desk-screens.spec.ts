import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

import { expect, test, type Page } from '@playwright/test';

import { openPersonaContext } from './support-harness';
import { revokeHarnessSessions } from './qa-capability-harness';

/**
 * Read-only captures of every desk pane (inbox, an open case, review with a
 * conversation preview, metrics, live conversations) at desktop and phone width, in
 * light and dark, each in a fresh context whose colour scheme is set before the page
 * loads. Clicks only navigation and the read-only conversation preview; writes
 * nothing and starts no assistant turn.
 */

const BASE_URL = process.env['PLAYWRIGHT_BASE_URL'] ?? 'http://localhost:3200';
const SHOTS = process.env['SUPPORT_DESK_EVIDENCE_DIR'] ?? 'test-results/support-desk-screens';
const SCHEMES = ['light', 'dark'] as const;
const WIDTHS = [
  { name: '1440', width: 1440, height: 900 },
  { name: '390', width: 390, height: 844 },
] as const;

async function capture(page: Page, name: string): Promise<void> {
  const necessaryOnly = page.getByRole('button', { name: 'Necessary only' });
  if (await necessaryOnly.isVisible().catch(() => false)) await necessaryOnly.click();
  await page.screenshot({ path: join(SHOTS, `${name}.png`) });
}

test('the desk screens refuse a signed-out caller', async ({ request }) => {
  const response = await request.fetch(`${BASE_URL}/api/support/staff/tickets`);
  expect([401, 403, 404]).toContain(response.status());
});

test.describe('captured as the CEO', () => {
  // llm-guardrail-allow: an opt-in run; the persona and its private state exist only on a machine set up for it.
  test.skip(
    !process.env['CLERK_SECRET_KEY'] || !process.env['AGI_QA_PRIVATE_DIR'],
    'needs the Clerk development secret and a private directory for persona state',
  );
  test.describe.configure({ mode: 'serial' });
  test.setTimeout(600_000);

  test.afterAll(async () => {
    await revokeHarnessSessions();
  });

  for (const scheme of SCHEMES) {
    test(`every desk pane renders in ${scheme}`, async ({ browser }) => {
      mkdirSync(SHOTS, { recursive: true });
      const staff = await openPersonaContext(browser, 'ceo', BASE_URL);
      try {
        await staff.page.emulateMedia({ colorScheme: scheme });
        for (const size of WIDTHS) {
          await staff.page.setViewportSize({ width: size.width, height: size.height });
          const suffix = `${size.name}-${scheme}`;

          await staff.page.goto('/admin/support', { waitUntil: 'domcontentloaded' });
          const firstCase = staff.page
            .getByRole('region', { name: /cases$/ })
            .getByRole('listitem')
            .getByRole('button')
            .first();
          await expect(firstCase).toBeVisible({ timeout: 60_000 });
          await capture(staff.page, `desk-inbox-${suffix}`);
          await firstCase.click();
          await expect(
            staff.page.getByRole('log', { name: 'Conversation with the customer' }),
          ).toBeVisible({ timeout: 60_000 });
          await capture(staff.page, `desk-case-${suffix}`);

          await staff.page.goto('/admin/support?pane=review', { waitUntil: 'domcontentloaded' });
          const read = staff.page.getByRole('button', { name: 'Read the conversation' }).first();
          await expect(read).toBeVisible({ timeout: 60_000 });
          await capture(staff.page, `desk-review-${suffix}`);
          await read.click();
          await expect(
            staff.page.getByRole('region', { name: 'Conversation, read only' }),
          ).toBeVisible();
          await expect(staff.page.getByText('Loading the conversation')).toHaveCount(0, {
            timeout: 30_000,
          });
          await capture(staff.page, `desk-review-preview-${suffix}`);

          await staff.page.goto('/admin/support?pane=metrics', { waitUntil: 'domcontentloaded' });
          await expect(
            staff.page.getByRole('region', { name: 'Support metrics' }).getByText('Conversations', {
              exact: true,
            }),
          ).toBeVisible({ timeout: 60_000 });
          // The metrics journey reads the values by these test ids.
          await expect(
            staff.page
              .getByRole('region', { name: 'Support metrics' })
              .getByTestId('desk-metric-conversations'),
          ).toHaveText(/^\d+$/);
          await capture(staff.page, `desk-metrics-${suffix}`);

          await staff.page.goto('/admin/support/refunds', { waitUntil: 'domcontentloaded' });
          await expect(staff.page.getByText('Loading refund reviews')).toHaveCount(0, {
            timeout: 60_000,
          });
          await capture(staff.page, `desk-refunds-${suffix}`);

          await staff.page.goto('/admin/support?pane=live', { waitUntil: 'domcontentloaded' });
          await expect(staff.page.getByText('Loading conversations')).toHaveCount(0, {
            timeout: 60_000,
          });
          await capture(staff.page, `desk-live-${suffix}`);
        }
      } finally {
        await staff.context.close();
      }
    });
  }
});
