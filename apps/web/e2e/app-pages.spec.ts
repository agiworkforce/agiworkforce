import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { PRODUCT_NAMES } from '@agiworkforce/types';
import { SURFACE_STATUS } from '../lib/surface-status';

/** The pages about the apps people use: they fit, they say where each app stands, and they work. */

const PAGES = [
  '/web',
  '/desktop',
  '/mobile',
  '/chrome-extension',
  '/download',
  '/get-started',
  '/waitlist',
  '/beta',
] as const;
const WIDTHS = [320, 390, 768, 1440] as const;
const TITLE_MAX_PX = 66;
const TEXT_MIN_PX = 13;

async function open(page: Page, route: string): Promise<void> {
  expect((await page.goto(route))?.status(), route).toBe(200);
  await page.evaluate(() => document.fonts.ready);
}

for (const route of PAGES) {
  test(`${route} fits every width with its windows whole and its text readable`, async ({
    page,
  }) => {
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 900 });
      await open(page, route);
      const main = page.getByRole('main');
      await expect(main.getByRole('heading', { level: 1 })).toHaveCount(1);
      const measured = await main.evaluate((root) => {
        const viewport = document.documentElement.clientWidth;
        const inShelf = (element: Element) => element.closest('[class*="shelf"], .s-seg') !== null;
        const outside = [
          ...root.querySelectorAll('figure.agi-app, ul, dl, ol, form, fieldset, button, a'),
        ]
          .filter((element) => !inShelf(element) || element.matches('ul[class*="shelf"]'))
          .filter((element) => !element.closest('.agi-app-window'))
          .map((element) => element.getBoundingClientRect())
          .filter((box) => box.width > 0 && (box.left < -1 || box.right > viewport + 1)).length;
        const small = [...root.querySelectorAll('p, li, dd, dt, a, button, label, summary')]
          .filter((element) => !element.closest('figure, .sr-only, [aria-hidden="true"]'))
          .filter((element) => (element as HTMLElement).checkVisibility())
          .filter((element) =>
            [...element.childNodes].some(
              (node) => node.nodeType === Node.TEXT_NODE && node.textContent?.trim(),
            ),
          )
          .map((element) => Number.parseFloat(getComputedStyle(element).fontSize));
        const levels = [...root.querySelectorAll('h1, h2, h3, h4')].map((heading) =>
          Number(heading.tagName.slice(1)),
        );
        return {
          scroll: document.documentElement.scrollWidth - viewport,
          outside,
          smallest: Math.min(...small),
          title: Number.parseFloat(getComputedStyle(root.querySelector('h1')!).fontSize),
          skipped: levels.some((level, index) => index > 0 && level > (levels[index - 1] ?? 1) + 1),
        };
      });
      const where = `${route} at ${width}`;
      expect(measured.scroll, where).toBeLessThanOrEqual(0);
      expect(measured.outside, where).toBe(0);
      expect(measured.smallest, where).toBeGreaterThanOrEqual(TEXT_MIN_PX);
      expect(measured.title, where).toBeLessThanOrEqual(TITLE_MAX_PX);
      expect(measured.skipped, where).toBe(false);
    }
  });
}

for (const theme of ['light', 'dark'] as const) {
  test(`the app pages have no serious accessibility fault in ${theme}`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: theme });
    await page.addInitScript((value) => localStorage.setItem('theme', value), theme);
    for (const route of PAGES) {
      await open(page, route);
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
      const { violations } = await new AxeBuilder({ page: page as never })
        .include('main')
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
        .analyze();
      expect(
        violations
          .filter(({ impact }) => impact === 'serious' || impact === 'critical')
          .map(
            ({ id, nodes }) => `${id}: ${nodes.map((node) => node.target.join(' ')).join(' | ')}`,
          ),
        `${route} in ${theme}`,
      ).toEqual([]);
    }
  });
}

test('an app that is not released says so on its first screen', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  for (const [route, surface] of [
    ['/desktop', 'desktop'],
    ['/mobile', 'mobile'],
  ] as const) {
    await open(page, route);
    await expect(
      page.getByRole('main').getByText(SURFACE_STATUS[surface], { exact: false }).first(),
    ).toBeInViewport();
  }
});

test('/web: each tab opens its part of the app and the plus opens a chat', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page, '/web');
  const tabs = page.getByRole('tablist', { name: `Parts of ${PRODUCT_NAMES.chat}` });
  for (const name of ['Artifacts', 'Projects', 'Deep research', 'Agents', 'Memory']) {
    await tabs.getByRole('tab', { name }).click();
    const pane = page.getByRole('tabpanel', { name });
    await expect(pane).toBeVisible();
    await expect(pane.locator('figure.agi-app')).toHaveCount(1);
  }
  await page.keyboard.press('ArrowRight');
  await expect(tabs.getByRole('tab', { name: 'Chat' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('link', { name: `Open ${PRODUCT_NAMES.chat}` })).toHaveAttribute(
    'href',
    '/login?redirectTo=%2F',
  );
});

test('/desktop: Quick Ask opens by its keys and sends what is typed to a chat', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page, '/desktop');
  await expect(page.getByRole('button', { name: `${PRODUCT_NAMES.desktop} menu` })).toBeEnabled();
  await expect(async () => {
    await page.keyboard.press('Alt+Shift+Space');
    await expect(page.getByRole('textbox', { name: 'Ask a question' })).toBeFocused({
      timeout: 1000,
    });
  }).toPass();
  await page.keyboard.type('Plan my week');
  const sent = page.waitForRequest((request) => request.url().includes('starterPrompt='));
  await page.keyboard.press('Enter');
  expect(new URL((await sent).url()).searchParams.get('starterPrompt')).toBe('Plan my week');
});

test('/mobile: a story changes the phone, and the phone asks before a file leaves', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page, '/mobile');
  const phone = page.locator('main figure.agi-app--phone');
  await expect(async () => {
    await page.getByText('Your data stays on the phone', { exact: true }).click();
    await expect(phone).toContainText('Send files to AGI Cloud?', { timeout: 1000 });
  }).toPass();
  await page.getByRole('button', { name: 'Upload & Send' }).click();
  await expect(page.getByRole('radio', { name: 'Cloud' })).toBeChecked();
  await page.getByRole('button', { name: 'Open the menu on the phone' }).click();
  await expect(phone).toContainText('Recents');
});

test('/chrome-extension: the toolbar opens the panel and the panel answers when asked', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page, '/chrome-extension');
  const panel = page.getByRole('group', { name: `${PRODUCT_NAMES.extension} side panel` });
  await expect(panel).toBeVisible();
  await panel.getByRole('button', { name: /^Summarize\b/ }).click();
  await expect(panel.getByText('Summarize this page')).toBeVisible();
  await expect(panel.getByText('Casa do Rio,')).toBeVisible();
  const toggle = page.getByRole('button', { name: `${PRODUCT_NAMES.extension}, side panel` });
  await toggle.click();
  await expect(panel).toHaveCount(0);
  await toggle.click();
  await expect(panel).toBeVisible();

  await page.getByRole('button', { name: 'Site controls' }).click();
  await expect(page.getByRole('img', { name: /^The extension settings/ })).toBeInViewport();
});

test('/download: opening an app in the list shows its window', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page, '/download');
  const board = page.locator('#apps');
  await expect(board.locator('figure.agi-app--web')).toBeVisible();
  await expect(async () => {
    await page.locator('[data-surface="mobile"] summary').click();
    await expect(board.locator('figure.agi-app--phone')).toBeVisible({ timeout: 1000 });
  }).toPass();
  await expect(board.locator('details[open]')).toHaveCount(1);
});

test('/get-started: the first message goes along to the chat', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page, '/get-started');
  const field = page.getByRole('textbox', { name: 'Write your first message' });
  await field.fill('Compare two phone plans');
  const sent = page.waitForRequest((request) => request.url().includes('starterPrompt='));
  await page.getByRole('button', { name: `Send in ${PRODUCT_NAMES.chat}` }).click();
  expect(new URL((await sent).url()).searchParams.get('starterPrompt')).toBe(
    'Compare two phone plans',
  );
});
