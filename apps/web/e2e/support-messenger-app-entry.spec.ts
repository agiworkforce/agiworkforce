import { expect, test, type Page } from '@playwright/test';

import { signInAsDevAccount } from './qa-capability-harness';
import {
  COOKIE_CONSENT_STORAGE_KEY,
  NECESSARY_ONLY_PREFERENCES,
  buildCookieConsentRecord,
} from '../shared/lib/cookie-consent';

const OUT = process.env['SUPPORT_EVIDENCE_DIR'] ?? 'test-results/support-messenger-app-entry';
const ACCOUNT = process.env['SUPPORT_DEV_ACCOUNT'] ?? 'free';
const SURFACES = [
  { width: 390, height: 844 },
  { width: 768, height: 1024 },
  { width: 1440, height: 900 },
] as const;
const DEV_ONLY_OVERLAYS = '.tsqd-open-btn-container{display:none!important}';

test.use({
  colorScheme: 'dark',
  reducedMotion: 'reduce',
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

async function openChat(page: Page): Promise<void> {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      await page.goto('/chat', { waitUntil: 'domcontentloaded' });
      break;
    } catch {
      await page.waitForTimeout(2000);
    }
  }
  await expect(page.locator('#chat-composer')).toBeVisible({ timeout: 90_000 });
  await page.addStyleTag({ content: DEV_ONLY_OVERLAYS });
}

async function openAccountMenu(page: Page): Promise<void> {
  const trigger = page.getByRole('button', { name: /account menu for/i }).first();
  if (!(await trigger.isVisible())) {
    await page
      .getByRole('button', { name: /open (navigation|sidebar|menu)/i })
      .first()
      .click();
  }
  await page
    .getByRole('button', { name: /account menu for/i })
    .first()
    .click();
}

for (const surface of SURFACES) {
  test.describe(`the app at ${String(surface.width)}`, () => {
    test.use({ viewport: { width: surface.width, height: surface.height } });

    test('has no floating launcher over the composer, and Get help opens the same messenger in place', async ({
      page,
    }) => {
      test.setTimeout(240_000);
      await page.goto('/help', { waitUntil: 'domcontentloaded' });
      await signInAsDevAccount(page, ACCOUNT);
      await openChat(page);

      await expect(page.locator('[data-support-launcher]')).toHaveCount(0);
      await page.screenshot({ path: `${OUT}/${String(surface.width)}-chat.png` });

      await openAccountMenu(page);
      await page.getByRole('menuitem', { name: 'Get help', exact: true }).first().click();
      // The submenu trigger and the item in it share the name; the item opens no submenu.
      await page
        .locator('[role="menuitem"]:not([aria-haspopup])')
        .filter({ hasText: /^Get help$/u })
        .click();

      const dialog = page.getByRole('dialog', { name: 'Product support', exact: true });
      // The messenger's code loads on first open; under `next dev` that compile is slow.
      await expect(dialog).toBeVisible({ timeout: 30_000 });
      await expect(page).toHaveURL(/\/chat/u);
      await expect(page.locator('[data-support-launcher]')).toHaveCount(0);
      await page.screenshot({ path: `${OUT}/${String(surface.width)}-chat-messenger.png` });

      if (surface.width >= 640) {
        const panel = await dialog.boundingBox();
        expect(panel, 'the messenger has a box').not.toBeNull();
        if (panel) expect(panel.x + panel.width).toBeLessThanOrEqual(surface.width);
      }

      await page.keyboard.press('Escape');
      await expect(dialog).toBeHidden();
      // Focus goes back to the control that opened it, not to the page body.
      await expect
        .poll(() => page.evaluate(() => document.activeElement?.getAttribute('aria-label') ?? ''))
        .toMatch(/account menu for|open navigation/iu);
      await expect(page.locator('#chat-composer')).toBeVisible();
    });
  });
}

test.describe('Settings, Help at 1440', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('offers Report an accessibility barrier, which opens the messenger on that report', async ({
    page,
  }) => {
    test.setTimeout(240_000);
    await page.goto('/help', { waitUntil: 'domcontentloaded' });
    await signInAsDevAccount(page, ACCOUNT);
    await expect(async () => {
      await page.goto('/settings/help', { waitUntil: 'domcontentloaded' });
    }).toPass({ timeout: 30_000 });
    const entry = page.getByRole('button', { name: 'Report an accessibility barrier' });
    await expect(entry).toBeVisible({ timeout: 60_000 });
    await page.addStyleTag({ content: DEV_ONLY_OVERLAYS });
    await page.screenshot({ path: `${OUT}/settings-help-accessibility-entry.png` });
    await entry.click();

    const dialog = page.getByRole('dialog', { name: 'Product support', exact: true });
    await expect(dialog).toBeVisible({ timeout: 30_000 });
    await expect(
      dialog.getByRole('heading', { name: 'Report an accessibility barrier' }),
    ).toBeVisible();
    await expect(dialog.getByLabel('What is it about?')).toHaveValue('accessibility');
    await expect(dialog.getByLabel('Your email')).toHaveCount(0);
    await page.screenshot({ path: `${OUT}/settings-help-accessibility-report.png` });
  });
});
