import { expect, test } from '@playwright/test';

const ROUTE = '/';
const PHONE = { width: 390, height: 844 };
const MIN_TARGET_PX = 44;
const PRIMARY_ACTION = 'Try chat';
const GROUPS: Record<string, readonly string[]> = {
  Products: ['Features', 'Downloads'],
  Solutions: ['All use cases'],
  Resources: ['Help center'],
};

test.describe(`marketing mobile navigation on ${ROUTE}`, () => {
  test.use({ viewport: PHONE });

  test.beforeEach(async ({ page }) => {
    expect((await page.goto(ROUTE, { waitUntil: 'networkidle' }))?.status()).toBe(200);
  });

  test('the header nav is unreachable without the menu button on a phone', async ({ page }) => {
    await expect(page.locator('nav[aria-label="Primary"]')).toBeHidden();

    const trigger = page.getByRole('button', { name: 'Menu', exact: true });
    await expect(trigger).toBeVisible();

    const box = await trigger.boundingBox();
    expect(box?.width ?? 0).toBeGreaterThanOrEqual(MIN_TARGET_PX);
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(MIN_TARGET_PX);
  });

  test('the sheet opens every group in place and carries the ways in', async ({ page }) => {
    await page.getByRole('button', { name: 'Menu', exact: true }).click();

    const sheet = page.getByRole('dialog');
    const nav = sheet.getByRole('navigation', { name: 'Site' });
    for (const [group, links] of Object.entries(GROUPS)) {
      const name = nav.getByRole('button', { name: group, exact: true });
      if ((await name.getAttribute('aria-expanded')) !== 'true') await name.click();
      await expect(name).toHaveAttribute('aria-expanded', 'true');
      for (const link of links) {
        await expect(nav.getByRole('link', { name: link, exact: true })).toBeVisible();
      }
    }

    await expect(nav.getByRole('link', { name: 'Pricing', exact: true })).toHaveAttribute(
      'href',
      '/pricing',
    );
    await expect(nav.getByRole('link', { name: 'Contact sales', exact: true })).toBeVisible();
    await expect(sheet.getByRole('link', { name: 'Sign in', exact: true })).toBeVisible();
    await expect(sheet.getByRole('link', { name: PRIMARY_ACTION, exact: true })).toHaveAttribute(
      'href',
      /^\/login\?redirectTo=/,
    );
  });

  test('escape closes the sheet and returns focus to the menu button', async ({ page }) => {
    const trigger = page.getByRole('button', { name: 'Menu', exact: true });
    await trigger.click();

    const sheet = page.getByRole('dialog');
    await expect(sheet).toBeVisible();

    await page.keyboard.press('Escape');
    await expect(sheet).toBeHidden();

    await expect(trigger).toBeFocused();
  });

  test('the close control and the action stay in reach while the links scroll', async ({
    page,
  }) => {
    const trigger = page.getByRole('button', { name: 'Menu', exact: true });
    await trigger.click();
    const sheet = page.getByRole('dialog');
    const close = sheet.getByRole('button', { name: 'Close', exact: true });
    const before = await close.boundingBox();
    const nav = sheet.getByRole('navigation', { name: 'Site' });
    await nav.getByRole('button', { name: 'Products', exact: true }).click();
    await expect
      .poll(() => nav.evaluate((element) => element.scrollHeight - element.clientHeight))
      .toBeGreaterThan(0);
    await nav.evaluate((element) => {
      element.scrollTop = element.scrollHeight;
    });
    expect(await nav.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
    await expect(close).toBeInViewport();
    await expect(sheet.getByRole('link', { name: PRIMARY_ACTION, exact: true })).toBeInViewport();
    expect((await close.boundingBox())?.y).toBe(before?.y);
    await close.click();
    await expect(sheet).toBeHidden();
    await expect(trigger).toBeFocused();
  });

  test('the page behind the sheet cannot scroll while it is open', async ({ page }) => {
    const overflow = () => page.evaluate(() => getComputedStyle(document.body).overflow);
    expect(await overflow()).not.toBe('hidden');

    await page.getByRole('button', { name: 'Menu', exact: true }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await expect.poll(overflow).toBe('hidden');

    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toBeHidden();
    await expect.poll(overflow).not.toBe('hidden');
  });
});
