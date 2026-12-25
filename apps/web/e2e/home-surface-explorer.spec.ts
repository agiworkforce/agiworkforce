import { expect, test } from '@playwright/test';
import { PRODUCT_NAMES } from '@agiworkforce/types';

const APPS = [
  ['Browser', PRODUCT_NAMES.chat, '/web'],
  ['Terminal', PRODUCT_NAMES.cli, '/cli'],
  ['VS Code', `${PRODUCT_NAMES.code} for VS Code`, '/vscode-extension'],
  ['Chrome', PRODUCT_NAMES.extension, '/chrome-extension'],
  ['Desktop', PRODUCT_NAMES.desktop, '/desktop'],
  ['Phone', PRODUCT_NAMES.mobile, '/mobile'],
] as const;
const MIN_TOUCH_TARGET_PX = 44;
const DESKTOP_FROM_PX = 1000;

for (const theme of ['dark', 'light'] as const) {
  for (const width of [320, 390, 768, 1180]) {
    test.describe(`home page app tabs at ${width}px in ${theme}`, () => {
      const touch = width < DESKTOP_FROM_PX;
      test.use({
        viewport: { width, height: 844 },
        colorScheme: theme,
        hasTouch: touch,
        isMobile: touch,
      });

      test('opens each app with its picture and its page, by pointer and by keyboard', async ({
        page,
      }) => {
        await page.addInitScript((value) => localStorage.setItem('theme', value), theme);
        expect((await page.goto('/'))?.status()).toBe(200);
        await page.evaluate(() => document.fonts.ready);
        const tabs = page.getByRole('tablist', { name: 'Apps', exact: true }).getByRole('tab');
        await expect(tabs).toHaveCount(APPS.length);
        await expect(tabs.first()).toHaveAttribute('aria-selected', 'true');

        for (const [index, [short, name, href]] of APPS.entries()) {
          const tab = tabs.nth(index);
          await expect(tab).toContainText(short);
          if (touch) {
            expect((await tab.boundingBox())!.height).toBeGreaterThanOrEqual(MIN_TOUCH_TARGET_PX);
          }
          await tab.click();
          await expect(tab).toHaveAttribute('aria-selected', 'true');
          const panel = page.getByRole('tabpanel');
          await expect(panel).toHaveCount(1);
          await expect(panel.getByRole('link', { name, exact: true })).toHaveAttribute(
            'href',
            href,
          );
          const picture = panel.locator('figure.agi-dev');
          await expect(picture).toBeVisible();
          const box = (await picture.boundingBox())!;
          expect(box.x).toBeGreaterThanOrEqual(0);
          expect(box.x + box.width).toBeLessThanOrEqual(width);
          expect(
            await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
          ).toBeLessThanOrEqual(0);
        }

        await tabs.last().press('Home');
        await expect(tabs.first()).toBeFocused();
        await expect(tabs.first()).toHaveAttribute('aria-selected', 'true');
        await tabs.first().press('ArrowRight');
        await expect(tabs.nth(1)).toHaveAttribute('aria-selected', 'true');
      });
    });
  }
}

test('the served page carries every app before any script runs', async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  try {
    const page = await context.newPage();
    expect((await page.goto('/'))?.status()).toBe(200);
    for (const [, , href] of APPS) {
      await expect(page.locator(`[aria-labelledby="home-apps"] a[href="${href}"]`)).toHaveCount(1);
    }
  } finally {
    await context.close();
  }
});
