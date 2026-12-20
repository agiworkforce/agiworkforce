import { expect, test } from '@playwright/test';
import { EMBEDDED_PAGE_PARAM, EMBEDDED_PAGE_PARAM_VALUE } from '@agiworkforce/types';

import {
  COOKIE_CONSENT_STORAGE_KEY,
  NECESSARY_ONLY_PREFERENCES,
  buildCookieConsentRecord,
} from '../shared/lib/cookie-consent';

/**
 * The messenger inside the other shells that load the hosted web app.
 * - The phone app's in-app browser opens help pages with the embedded marker;
 *   it has no messenger of its own, so none mounts and nothing opens one.
 * - The AGI Desktop window loads the hosted app with the host bridge injected
 *   before the page; the messenger mounts once and names the desktop as the
 *   product surface. The bridge is stood in for here by a Cloud-only stub, the
 *   shape an Electron shell exposes, and the conversation start is captured
 *   and refused in the browser, so nothing is written.
 */
test.use({
  viewport: { width: 1440, height: 900 },
  colorScheme: 'dark',
  storageState: { cookies: [], origins: [] },
});

test.beforeEach(async ({ page }) => {
  await page.addInitScript(
    ([key, record]) => {
      window.localStorage.setItem(key, record);
    },
    [
      COOKIE_CONSENT_STORAGE_KEY,
      JSON.stringify(buildCookieConsentRecord(NECESSARY_ONLY_PREFERENCES)),
    ] as const,
  );
});

for (const path of ['/help', '/support', '/help/getting-started']) {
  test(`${path} in the phone app's in-app browser mounts no messenger`, async ({ page }) => {
    await page.goto(`${path}?${EMBEDDED_PAGE_PARAM}=${EMBEDDED_PAGE_PARAM_VALUE}`, {
      waitUntil: 'networkidle',
    });
    await expect(page.locator('main#main-content, main').first()).toBeVisible();
    await expect(page.locator('[data-support-widget]')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Open product support' })).toHaveCount(0);
    await expect(page.getByRole('link', { name: /message support/i })).toHaveCount(0);
  });
}

test('in the Desktop window the messenger mounts once and names the desktop surface', async ({
  page,
}) => {
  await page.addInitScript(() => {
    (window as unknown as { agiHost: { shell: string } }).agiHost = { shell: 'electron' };
  });
  let created: Record<string, unknown> | null = null;
  await page.route('**/api/support/conversations', async (route) => {
    if (route.request().method() !== 'POST') return route.continue();
    created = route.request().postDataJSON() as Record<string, unknown>;
    return route.abort('failed');
  });

  await page.goto('/help', { waitUntil: 'domcontentloaded' });
  const launcher = page.getByRole('button', { name: 'Open product support', exact: true });
  await expect(launcher).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('[data-support-widget]')).toHaveCount(1);
  await launcher.click();
  const dialog = page.getByRole('dialog', { name: 'Product support', exact: true });
  await expect(dialog).toHaveCount(1);
  await dialog.getByRole('button', { name: /send us a message/i }).click();
  await dialog.getByRole('textbox', { name: 'Message support' }).fill('Desktop surface check');
  await dialog.getByRole('button', { name: 'Send message', exact: true }).click();

  await expect.poll(() => created).not.toBeNull();
  expect(created).toMatchObject({ productSurface: 'desktop', surface: 'marketing' });
  await expect(
    dialog.locator('[data-author="user"]').filter({ hasText: 'Desktop surface check' }),
  ).toContainText('You appear to be offline');
  await expect(page.locator('[data-support-widget]')).toHaveCount(1);
});
