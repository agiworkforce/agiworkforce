import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

const PRIMARY_ACTION = 'Try chat';
const MENU_TEXT_FLOOR_PX = 14;

for (const viewport of [
  { width: 1180, height: 757 },
  { width: 390, height: 844 },
]) {
  test.describe(`public header at ${viewport.width}px`, () => {
    test.use({ viewport });

    for (const colorScheme of ['dark', 'light'] as const) {
      if (viewport.width >= 1000) {
        test(`the resources menu opens by pointer and by key, and toggles, in ${colorScheme}`, async ({
          page,
        }) => {
          await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
          expect((await page.goto('/security'))?.status()).toBe(200);
          const nav = page.getByRole('navigation', { name: 'Primary' });
          const trigger = nav.getByRole('button', { name: 'Resources', exact: true });
          const panel = page.locator(`[id="${await trigger.getAttribute('aria-controls')}"]`);
          await page.evaluate(() => document.fonts.ready);
          await page.mouse.move(viewport.width - 1, viewport.height - 1);
          await expect(trigger).toHaveAttribute('aria-expanded', 'false');
          await expect(panel).toBeHidden();

          await trigger.click();
          await expect(trigger).toHaveAttribute('aria-expanded', 'true');
          await expect(panel.getByRole('link').first()).toBeVisible();
          await expect(nav.locator('[aria-expanded="true"]')).toHaveCount(1);

          await trigger.press('Escape');
          await expect(panel).toBeHidden();
          await expect(trigger).toBeFocused();

          await trigger.press('Space');
          await expect(panel).toBeVisible();
          await trigger.press('Space');
          await expect(trigger).toHaveAttribute('aria-expanded', 'false');
          await expect(panel).toBeHidden();
        });

        test(`opened menus have readable, fitting text in ${colorScheme}`, async ({ page }) => {
          await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
          expect((await page.goto('/security'))?.status()).toBe(200);
          await page.evaluate(() => document.fonts.ready);
          const nav = page.getByRole('navigation', { name: 'Primary' });
          for (const label of ['Products', 'Solutions', 'Resources']) {
            const trigger = nav.getByRole('button', { name: label, exact: true });
            await trigger.focus();
            await trigger.press('Space');
            const panel = page.locator(`[id="${await trigger.getAttribute('aria-controls')}"]`);
            await expect(panel).toBeVisible();
            const rows = await panel.getByRole('link').evaluateAll((links) =>
              links.map((link) => {
                const box = link.getBoundingClientRect();
                return {
                  text: link.textContent?.trim(),
                  size: Math.min(
                    ...[link, ...link.querySelectorAll('span')].map((element) =>
                      Number.parseFloat(getComputedStyle(element).fontSize),
                    ),
                  ),
                  fits:
                    box.left >= 0 &&
                    box.right <= innerWidth &&
                    link.scrollWidth <= link.clientWidth + 1,
                };
              }),
            );
            expect(rows.length).toBeGreaterThan(0);
            for (const row of rows) {
              expect(row.text).toBeTruthy();
              expect(row.size, row.text).toBeGreaterThanOrEqual(MENU_TEXT_FLOOR_PX);
              expect(row.fits, row.text).toBe(true);
            }
            await trigger.press('Escape');
            await expect(trigger).toHaveAttribute('aria-expanded', 'false');
          }
        });
      }

      test(`stays in place and readable while the page scrolls in ${colorScheme}`, async ({
        page,
      }) => {
        await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
        expect((await page.goto('/pricing'))?.status()).toBe(200);
        await page.evaluate(() => document.fonts.ready);
        await expect(page.locator('html')).toHaveAttribute('data-theme', colorScheme);
        const header = page.getByRole('banner');
        const action = header.getByRole('link', { name: PRIMARY_ACTION, exact: true });
        await expect(action).toBeVisible();
        const actionBefore = await action.boundingBox();
        for (const scroll of [0, 600, 0]) {
          await page.evaluate((top) => scrollTo({ top, behavior: 'instant' }), scroll);
          if (scroll) await expect(header).toHaveAttribute('data-scrolled');
          else await expect(header).not.toHaveAttribute('data-scrolled');
          await expect(action).toBeInViewport();
          expect((await action.boundingBox())?.x).toBe(actionBefore?.x);
          const accessibility = await new AxeBuilder({ page })
            .include('header')
            .withRules(['color-contrast'])
            .analyze();
          expect(accessibility.violations).toEqual([]);
        }
        expect(
          await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
        ).toBeLessThanOrEqual(0);
      });
    }

    test('identifies the current page inside its navigation group', async ({ page }) => {
      expect((await page.goto('/security'))?.status()).toBe(200);
      if (viewport.width >= 1000) {
        const nav = page.getByRole('navigation', { name: 'Primary' });
        await nav.locator('button[data-current="true"]').click();
        const current = nav.locator('[aria-current="page"]').filter({ visible: true });
        await expect(current).toHaveCount(1);
        await expect(current).toHaveAttribute('href', '/security');
      } else {
        await page.getByRole('button', { name: 'Menu', exact: true }).click();
        const nav = page.getByRole('dialog').getByRole('navigation', { name: 'Site' });
        await expect(nav.locator('[aria-current="page"]')).toHaveCount(1);
        await expect(nav.locator('[aria-current="page"]')).toHaveAttribute('href', '/security');
      }
    });
  });
}
