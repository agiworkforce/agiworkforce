import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

import { expect, test, type Locator, type Page } from '@playwright/test';

import { openPersonaContext } from './support-harness';
import { revokeHarnessSessions } from './qa-capability-harness';

/**
 * Read-only captures of every desk pane (inbox, an open case, reports and feedback, all
 * conversations and review with a conversation preview, metrics, live conversations) from
 * desktop to phone width, in light and dark, each in a fresh context whose colour scheme is
 * set before the page loads. No box in a pane may hold content wider than itself, and what a
 * specialist needs is reached with the wheel, as a person would. Clicks only navigation and the
 * read-only conversation preview; writes nothing and starts no assistant turn.
 */

const BASE_URL = process.env['PLAYWRIGHT_BASE_URL'] ?? 'http://localhost:3200';
const SHOTS = process.env['SUPPORT_DESK_EVIDENCE_DIR'] ?? 'test-results/support-desk-screens';
const SCHEMES = ['light', 'dark'] as const;
const WIDTHS = [
  { name: '1440', width: 1440, height: 900 },
  { name: '1024', width: 1024, height: 768 },
  { name: '390', width: 390, height: 844 },
  { name: '320', width: 320, height: 640 },
] as const;

/**
 * Boxes that clip or scroll content wider than they are. The desk's root hides its overflow, so
 * a pane too wide for the window never widens the document: each box answers for itself. A
 * title cut with an ellipsis and a preformatted block that scrolls sideways are meant to.
 */
async function tooWide(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('body, body *')].flatMap((box) => {
      const style = getComputedStyle(box);
      const clips = box === document.body || style.overflowX !== 'visible';
      const spare = box.scrollWidth - box.clientWidth;
      if (!clips || spare <= 1 || box.clientWidth <= 1) return [];
      if (style.textOverflow === 'ellipsis' || box.closest('pre, .tsqd-parent-container'))
        return [];
      return [`${box.tagName.toLowerCase()}.${box.className} by ${spare}px`];
    }),
  );
}

/** Brings a control into view with the wheel only: a box that hides its overflow stays put. */
async function wheelTo(page: Page, target: Locator, over: Locator): Promise<void> {
  const box = await over.boundingBox();
  if (!box) throw new Error('Nothing to scroll over');
  await page.mouse.move(box.x + box.width / 2, box.y + Math.min(box.height / 2, 20));
  await page.mouse.wheel(0, 2_000);
  await expect(target, 'reached with the wheel').toBeInViewport({ ratio: 1 });
}

/** One page load per pane, resized through every width: a reload per width meets the read limits. */
async function captureEveryWidth(page: Page, name: string, scheme: string): Promise<void> {
  const necessaryOnly = page.getByRole('button', { name: 'Necessary only' });
  if (await necessaryOnly.isVisible().catch(() => false)) await necessaryOnly.click();
  for (const size of WIDTHS) {
    await page.setViewportSize({ width: size.width, height: size.height });
    const shot = `${name}-${size.name}-${scheme}`;
    await page.screenshot({ path: join(SHOTS, `${shot}.png`) });
    expect(await tooWide(page), `${shot} holds nothing wider than its pane`).toEqual([]);
  }
  await page.setViewportSize({ width: WIDTHS[0].width, height: WIDTHS[0].height });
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
        await staff.page.setViewportSize({ width: WIDTHS[0].width, height: WIDTHS[0].height });

        await staff.page.goto('/admin/support', { waitUntil: 'domcontentloaded' });
        const firstCase = staff.page
          .getByRole('region', { name: /cases$/ })
          .getByRole('listitem')
          .getByRole('button')
          .first();
        await expect(firstCase).toBeVisible({ timeout: 60_000 });
        await captureEveryWidth(staff.page, 'desk-inbox', scheme);
        await firstCase.click();
        await expect(
          staff.page.getByRole('log', { name: 'Conversation with the customer' }),
        ).toBeVisible({ timeout: 60_000 });
        await captureEveryWidth(staff.page, 'desk-case', scheme);

        const reported = staff.page
          .getByRole('region', { name: /cases$/ })
          .getByRole('listitem')
          .getByRole('button', { name: /Feedback: / })
          .first();
        await reported.click();
        const report = staff.page.getByRole('region', { name: 'Report', exact: true });
        await expect(report).toHaveCount(1, { timeout: 60_000 });
        for (const size of WIDTHS) {
          await staff.page.setViewportSize({ width: size.width, height: size.height });
          expect(
            await staff.page.evaluate(
              () => document.documentElement.scrollHeight - window.innerHeight,
            ),
            `the page does not scroll the desk away at ${size.name}`,
          ).toBeLessThanOrEqual(0);
          const send = staff.page.getByRole('button', { name: 'Send reply' });
          await wheelTo(staff.page, send, staff.page.getByRole('tablist', { name: 'Composer' }));
          const details = staff.page.getByRole('button', { name: 'Details', exact: true });
          const tabbed = await details.isVisible();
          if (tabbed) await details.click();
          await report.scrollIntoViewIfNeeded();
          await expect(report).toBeInViewport();
          await staff.page.screenshot({
            path: join(SHOTS, `desk-case-report-${size.name}-${scheme}.png`),
          });
          if (tabbed)
            await staff.page.getByRole('button', { name: 'Conversation', exact: true }).click();
        }
        await staff.page.setViewportSize({ width: WIDTHS[0].width, height: WIDTHS[0].height });

        await staff.page.goto('/admin/support?pane=feedback', { waitUntil: 'domcontentloaded' });
        const reports = staff.page.getByRole('region', { name: 'Reports and feedback' });
        await expect(reports.getByTestId('feedback-item').first()).toBeVisible({
          timeout: 60_000,
        });
        await captureEveryWidth(staff.page, 'desk-feedback', scheme);

        await staff.page.goto('/admin/support?pane=conversations', {
          waitUntil: 'domcontentloaded',
        });
        const thread = staff.page.getByRole('button', { name: 'Read the conversation' }).first();
        await expect(thread).toBeVisible({ timeout: 60_000 });
        await captureEveryWidth(staff.page, 'desk-conversations', scheme);
        await thread.click();
        await expect(
          staff.page.getByRole('region', { name: 'Conversation, read only' }).getByRole('log'),
        ).toBeVisible({ timeout: 30_000 });
        await captureEveryWidth(staff.page, 'desk-conversation-read', scheme);

        await staff.page.goto('/admin/support?pane=review', { waitUntil: 'domcontentloaded' });
        const read = staff.page.getByRole('button', { name: 'Read the conversation' }).first();
        await expect(read).toBeVisible({ timeout: 60_000 });
        await captureEveryWidth(staff.page, 'desk-review', scheme);
        await read.click();
        await expect(
          staff.page.getByRole('region', { name: 'Conversation, read only' }),
        ).toBeVisible();
        await expect(staff.page.getByText('Loading the conversation')).toHaveCount(0, {
          timeout: 30_000,
        });
        await captureEveryWidth(staff.page, 'desk-review-preview', scheme);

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
        await captureEveryWidth(staff.page, 'desk-metrics', scheme);

        await staff.page.goto('/admin/support/refunds', { waitUntil: 'domcontentloaded' });
        await expect(staff.page.getByText('Loading refund reviews')).toHaveCount(0, {
          timeout: 60_000,
        });
        await captureEveryWidth(staff.page, 'desk-refunds', scheme);

        await staff.page.goto('/admin/support?pane=live', { waitUntil: 'domcontentloaded' });
        await expect(staff.page.getByText('Loading conversations')).toHaveCount(0, {
          timeout: 60_000,
        });
        await captureEveryWidth(staff.page, 'desk-live', scheme);
      } finally {
        await staff.context.close();
      }
    });
  }
});
