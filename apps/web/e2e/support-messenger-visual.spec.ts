import { expect, test, type Locator, type Page } from '@playwright/test';

import {
  COOKIE_CONSENT_STORAGE_KEY,
  NECESSARY_ONLY_PREFERENCES,
  buildCookieConsentRecord,
} from '../shared/lib/cookie-consent';

/**
 * The visual pass over the Help Center and every messenger state, at three
 * widths in both themes, signed out. Each screenshot is evidence for review;
 * each case also checks what a screenshot cannot be trusted to show: nothing
 * scrolls sideways and the messenger stays inside the viewport. Loading,
 * empty and failed states are produced by holding or refusing the browser's
 * own requests; no conversation is started.
 */
const OUT = process.env['SUPPORT_EVIDENCE_DIR'] ?? 'test-results/support-messenger-visual';
const WIDTHS = [
  { width: 390, height: 844 },
  { width: 768, height: 1024 },
  { width: 1440, height: 900 },
] as const;
const THEMES = ['dark', 'light'] as const;
const PAGES = [
  { name: 'help', path: '/help' },
  { name: 'collection', path: '/help/collections/account' },
  { name: 'article', path: '/help/getting-started' },
  { name: 'search', path: '/help?q=refund' },
  { name: 'support', path: '/support' },
] as const;
const DEV_ONLY_OVERLAYS = '.tsqd-open-btn-container{display:none!important}';

async function prepare(page: Page): Promise<void> {
  await page.addInitScript(
    ([key, record]) => {
      window.localStorage.setItem(key, record);
    },
    [
      COOKIE_CONSENT_STORAGE_KEY,
      JSON.stringify(buildCookieConsentRecord(NECESSARY_ONLY_PREFERENCES)),
    ] as const,
  );
}

async function expectNoSidewaysScroll(page: Page, where: string): Promise<void> {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow, `${where} scrolls sideways`).toBeLessThanOrEqual(0);
}

async function expectInsideViewport(page: Page, dialog: Locator, where: string): Promise<void> {
  const box = await dialog.boundingBox();
  const viewport = page.viewportSize();
  expect(box && viewport, where).toBeTruthy();
  if (!box || !viewport) return;
  expect(box.x, `${where} left`).toBeGreaterThanOrEqual(0);
  expect(box.y, `${where} top`).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width, `${where} right`).toBeLessThanOrEqual(viewport.width + 0.5);
  expect(box.y + box.height, `${where} bottom`).toBeLessThanOrEqual(viewport.height + 0.5);
  const inner = await dialog.evaluate((node) => node.scrollWidth - node.clientWidth);
  expect(inner, `${where} scrolls sideways inside`).toBeLessThanOrEqual(0);
}

for (const theme of THEMES) {
  for (const viewport of WIDTHS) {
    const tag = `${theme}-${String(viewport.width)}`;

    test.describe(`${tag}`, () => {
      test.use({
        viewport,
        colorScheme: theme,
        reducedMotion: 'reduce',
        storageState: { cookies: [], origins: [] },
      });

      test('Help Center pages', async ({ page }) => {
        test.setTimeout(180_000);
        await prepare(page);
        for (const target of PAGES) {
          await page.goto(target.path, { waitUntil: 'networkidle' });
          await page.addStyleTag({ content: DEV_ONLY_OVERLAYS });
          await expectNoSidewaysScroll(page, target.path);
          await page.screenshot({ path: `${OUT}/${tag}-page-${target.name}.png`, fullPage: true });
        }
      });

      test('messenger states', async ({ page }) => {
        test.setTimeout(180_000);
        await prepare(page);
        let holdList = true;
        let refuseList = false;
        await page.route('**/api/support/conversations', async (route) => {
          if (route.request().method() !== 'GET') return route.continue();
          if (refuseList) {
            return route.fulfill({ status: 500, contentType: 'application/json', body: '{}' });
          }
          while (holdList) await new Promise((resolve) => setTimeout(resolve, 100));
          return route.continue();
        });
        await page.goto('/help', { waitUntil: 'networkidle' });
        await page.addStyleTag({ content: DEV_ONLY_OVERLAYS });
        await page.getByRole('button', { name: 'Open product support', exact: true }).click();
        const dialog = page.getByRole('dialog', { name: 'Product support', exact: true });
        await expect(dialog).toBeVisible();

        await expect(dialog.getByText('Loading your conversations')).toBeVisible();
        await expectInsideViewport(page, dialog, 'home, loading');
        // The spinner's mark must fit its masked box, or the mask shows only empty space.
        const spinner = await dialog
          .locator('.agi-mark-motion')
          .first()
          .evaluate((motion) => {
            const box = motion.getBoundingClientRect();
            const mark = motion.querySelector('img')?.getBoundingClientRect();
            return { box: box.height, mark: mark?.height ?? -1, top: (mark?.top ?? 0) - box.top };
          });
        expect(spinner.mark, 'spinner mark height').toBeLessThanOrEqual(spinner.box + 0.5);
        expect(Math.abs(spinner.top), 'spinner mark offset').toBeLessThanOrEqual(0.5);
        await page.screenshot({ path: `${OUT}/${tag}-messenger-1-home-loading.png` });
        holdList = false;
        await expect(dialog.getByText('Loading your conversations')).toHaveCount(0);
        await page.screenshot({ path: `${OUT}/${tag}-messenger-2-home.png` });

        await dialog.getByRole('searchbox', { name: 'Search help articles' }).fill('refund');
        await expect(dialog.getByRole('list', { name: 'Help articles' })).toBeVisible({
          timeout: 30_000,
        });
        await expectInsideViewport(page, dialog, 'search');
        await page.screenshot({ path: `${OUT}/${tag}-messenger-3-search.png` });
        await dialog.getByRole('searchbox', { name: 'Search help articles' }).fill('qqzzxxvvkk');
        await expect(dialog.getByText('No article covers that yet.')).toBeVisible({
          timeout: 30_000,
        });
        await page.screenshot({ path: `${OUT}/${tag}-messenger-4-search-empty.png` });
        await dialog.getByRole('searchbox', { name: 'Search help articles' }).fill('');

        await dialog.getByRole('button', { name: /send us a message/i }).click();
        await expect(dialog.getByRole('textbox', { name: 'Message support' })).toBeVisible();
        await expectInsideViewport(page, dialog, 'new conversation');
        await page.screenshot({ path: `${OUT}/${tag}-messenger-5-new-conversation.png` });

        await dialog.getByRole('button', { name: 'Talk to a person', exact: true }).click();
        await expect(dialog.getByLabel('What is it about?')).toBeVisible();
        await expectInsideViewport(page, dialog, 'person request');
        await page.screenshot({ path: `${OUT}/${tag}-messenger-6-person-request.png` });
        await dialog.getByRole('button', { name: 'Request a person', exact: true }).click();
        await expect(
          dialog.getByText('Enter the email address the team should reply to.'),
        ).toBeVisible();
        await page.screenshot({ path: `${OUT}/${tag}-messenger-7-person-request-invalid.png` });
        await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();

        refuseList = true;
        await dialog.getByRole('button', { name: 'Back to support home' }).click();
        await expect(
          dialog.getByText('Your conversations could not be loaded just now.'),
        ).toBeVisible();
        await expectInsideViewport(page, dialog, 'home, failed');
        await page.screenshot({ path: `${OUT}/${tag}-messenger-8-home-failed.png` });
      });
    });
  }
}
