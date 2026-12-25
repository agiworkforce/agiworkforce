import { expect, test, type Locator, type Page } from '@playwright/test';

import { signIn } from './qa-capability-harness';

/**
 * On the owner's 2026-12-04 decision the cookie banner is a card that floats
 * over the app shells instead of shrinking them: nothing under it may move
 * while it is up, and answering it must uncover what it sat over. The earlier
 * contract (the shells ending above the banner) existed because the card once
 * hid the Stop control from every first-time visitor; answering the banner is
 * now the step that frees it, so that is what these guards hold.
 *
 * Run in a fresh context so the banner is actually up; a profile that has
 * already answered it cannot see this.
 */
const HELD_OPEN_MS = 15_000;

async function openWithBanner(page: Page, route: string, width: number, height: number) {
  await signIn(page);
  await page.setViewportSize({ width, height });
  await page.goto(route, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(4000);
  const banner = page.locator('[aria-label="Cookie consent"]');
  await expect(banner, 'the banner must be up for this to mean anything').toBeVisible();
  return banner;
}

async function answerAndCompare(page: Page, banner: Locator, target: Locator) {
  const before = await target.boundingBox();
  expect(before, 'the control must be laid out under the banner').not.toBeNull();
  await page.getByRole('button', { name: 'Necessary only', exact: true }).click();
  await expect(banner).toBeHidden();
  const after = await target.boundingBox();
  expect(after?.y, 'answering the banner must not move the page').toBeCloseTo(before!.y, 0);
  expect(after?.height).toBeCloseTo(before!.height, 0);
}

for (const [label, width, height] of [
  ['desktop', 1440, 900],
  ['mobile', 390, 844],
] as const) {
  test(`the consent banner floats over the composer at ${label}`, async ({ page }) => {
    test.setTimeout(180_000);

    await page.route('**/chat/completions', async (route) => {
      await new Promise((resolve) => setTimeout(resolve, HELD_OPEN_MS));
      await route.fulfill({
        status: 200,
        headers: { 'content-type': 'text/event-stream' },
        body: 'data: [DONE]\n\n',
      });
    });

    const banner = await openWithBanner(page, '/chat', width, height);
    const composer = page.locator('textarea').first();
    await answerAndCompare(page, banner, composer);

    await composer.fill('hello there');
    await composer.press('Enter');
    await page.waitForTimeout(2500);

    // Clicking it for real is the assertion that matters: a hit test can pass
    // while an overlay still swallows the event.
    await page
      .getByRole('button', { name: /Stop the current response/i })
      .first()
      .click({ timeout: 10_000 });
  });
}

/**
 * Everything else authenticated goes through WebAppShell, a different layout
 * from /chat, so it gets its own guard.
 */
for (const [route, control] of [
  ['/chat/schedules', /Create your first schedule/i],
  ['/chat/library', /^\s*Preview/i],
] as const) {
  test(`${route} stays put under the banner and is usable once it is answered`, async ({
    page,
  }) => {
    test.setTimeout(180_000);
    const banner = await openWithBanner(page, route, 390, 844);

    const target = page.locator('button', { hasText: control }).first();
    await expect(target, 'the surface must offer its primary control').toBeVisible();
    await answerAndCompare(page, banner, target);

    await target.scrollIntoViewIfNeeded();
    await target.click({ timeout: 10_000 });
  });
}

for (const width of [320, 360, 390]) {
  test(`every choice of the banner is inside it at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 700 });
    await page.goto('/download', { waitUntil: 'domcontentloaded' });
    const banner = page.getByRole('region', { name: 'Cookie consent' });
    const answers = banner.getByRole('button');
    await expect(answers).toHaveCount(4);
    await expect(async () => {
      for (const answer of await answers.all()) {
        const box = await answer.boundingBox();
        const name = await answer.evaluate((button) => button.ariaLabel ?? button.textContent);
        expect(box, `${name} is drawn`).not.toBeNull();
        expect(box!.x, `${name} starts inside`).toBeGreaterThanOrEqual(12);
        expect(box!.x + box!.width, `${name} ends inside`).toBeLessThanOrEqual(width - 12);
      }
    }).toPass({ timeout: 10_000 });
  });
}
