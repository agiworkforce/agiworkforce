import { expect, test } from '@playwright/test';
import { HERO } from '../features/marketing/components/landing/landing-content';
import { routeIsServed } from './route-availability';

const ROUTES = ['/', '/dev/landing-preview'];
const PHONE = { width: 390, height: 844 };
const MIN_TARGET_PX = 44;
const SHEET_GROUPS = ['Products', 'Solutions', 'Resources'];
const SHEET_LINKS = [
  'Features',
  'Downloads',
  'All use cases',
  'Pricing',
  'Contact sales',
  'Sign in',
  HERO.primary.label,
];

for (const route of ROUTES) {
  test.describe(`marketing mobile navigation on ${route}`, () => {
    test.use({ viewport: PHONE });

    test.beforeEach(async ({ page }) => {
      const response = await page.goto(route, { waitUntil: 'networkidle' });
      // llm-guardrail-allow: the dev preview route answers 404 on a production build, so this is not a skipped check
      test.skip(!(await routeIsServed(page, response)), `${route} is not served by this build`);
    });

    test('the header nav is unreachable without the menu button below 768px', async ({ page }) => {
      await expect(page.locator('nav[aria-label="Primary"]')).toBeHidden();

      const trigger = page.getByRole('button', { name: 'Menu' });
      await expect(trigger).toBeVisible();

      const box = await trigger.boundingBox();
      expect(box).not.toBeNull();
      expect(box?.width ?? 0).toBeGreaterThanOrEqual(MIN_TARGET_PX);
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(MIN_TARGET_PX);
    });

    test('the sheet carries every header destination and the primary call to action', async ({
      page,
    }) => {
      await page.getByRole('button', { name: 'Menu' }).click();

      const sheet = page.getByRole('dialog');
      await expect(sheet).toBeVisible();

      const nav = sheet.getByRole('navigation', { name: 'Site' });
      for (const group of SHEET_GROUPS) {
        await expect(nav.getByText(group, { exact: true })).toBeVisible();
      }
      for (const label of SHEET_LINKS) {
        await expect(nav.getByRole('link', { name: label })).toBeVisible();
      }

      await expect(nav.getByRole('link', { name: 'Pricing' })).toHaveAttribute('href', '/pricing');
      await expect(nav.getByRole('link', { name: HERO.primary.label })).toHaveAttribute(
        'href',
        /^\/login\?redirectTo=/,
      );
    });

    test('escape closes the sheet and returns focus to the menu button', async ({ page }) => {
      const trigger = page.getByRole('button', { name: 'Menu' });
      await trigger.click();

      const sheet = page.getByRole('dialog');
      await expect(sheet).toBeVisible();

      await page.keyboard.press('Escape');
      await expect(sheet).toBeHidden();

      await expect(trigger).toBeFocused();
    });

    test('the close control stays visible while the long link list scrolls', async ({ page }) => {
      const trigger = page.getByRole('button', { name: 'Menu', exact: true });
      await trigger.click();
      const sheet = page.getByRole('dialog');
      const close = sheet.getByRole('button', { name: 'Close', exact: true });
      const before = await close.boundingBox();
      const list = sheet.locator('.agi-ds-mobile-nav-list');
      await list.evaluate((el) => {
        el.scrollTop = el.scrollHeight;
      });
      expect(await list.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
      await expect(close).toBeInViewport();
      await expect(
        sheet.getByRole('link', { name: HERO.primary.label, exact: true }),
      ).toBeInViewport();
      expect((await close.boundingBox())?.y).toBe(before?.y);
      await close.click();
      await expect(sheet).toBeHidden();
      await expect(trigger).toBeFocused();
    });

    test('the page behind the sheet cannot scroll while it is open', async ({ page }) => {
      const overflowWhileClosed = await page.evaluate(
        () => getComputedStyle(document.body).overflow,
      );
      expect(overflowWhileClosed).not.toBe('hidden');

      await page.getByRole('button', { name: 'Menu' }).click();
      await expect(page.getByRole('dialog')).toBeVisible();

      await expect
        .poll(() => page.evaluate(() => getComputedStyle(document.body).overflow))
        .toBe('hidden');

      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog')).toBeHidden();

      await expect
        .poll(() => page.evaluate(() => getComputedStyle(document.body).overflow))
        .not.toBe('hidden');
    });
  });
}
