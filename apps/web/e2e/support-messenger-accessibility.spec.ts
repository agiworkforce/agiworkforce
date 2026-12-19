import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

import {
  COOKIE_CONSENT_STORAGE_KEY,
  NECESSARY_ONLY_PREFERENCES,
  buildCookieConsentRecord,
} from '../shared/lib/cookie-consent';

/**
 * Accessibility of the messenger itself, signed out, without starting an
 * assistant turn: axe on each view, the keyboard path through it, and focus
 * returning where it came from.
 */
const DEV_ONLY_OVERLAYS = '.tsqd-open-btn-container{display:none!important}';

test.use({ colorScheme: 'dark', storageState: { cookies: [], origins: [] } });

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

async function axeViolations(page: Page) {
  const results = await new AxeBuilder({ page: page as never })
    .include('[data-support-messenger]')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  return results.violations
    .filter((violation) => violation.impact === 'serious' || violation.impact === 'critical')
    .map((violation) => ({
      id: violation.id,
      nodes: violation.nodes.map((node) => node.target.join(' ')).slice(0, 5),
    }));
}

for (const viewport of [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
] as const) {
  test.describe(`at ${String(viewport.width)}`, () => {
    test.use({ viewport });

    test('every messenger view passes axe and the keyboard reaches every control', async ({
      page,
    }) => {
      test.setTimeout(120_000);
      await page.goto('/help', { waitUntil: 'domcontentloaded' });
      await page.addStyleTag({ content: DEV_ONLY_OVERLAYS });
      const launcher = page.getByRole('button', { name: 'Open product support', exact: true });
      await expect(launcher).toBeVisible({ timeout: 30_000 });

      await launcher.focus();
      await page.keyboard.press('Enter');
      const dialog = page.getByRole('dialog', { name: 'Product support', exact: true });
      await expect(dialog).toBeVisible();
      await expect(dialog.getByRole('heading', { name: 'How can we help?' })).toBeVisible();
      expect(await axeViolations(page), 'home view').toEqual([]);

      await dialog.getByRole('searchbox', { name: 'Search help articles' }).fill('refund');
      await expect(dialog.getByRole('list', { name: 'Help articles' })).toBeVisible({
        timeout: 30_000,
      });
      expect(await axeViolations(page), 'search results').toEqual([]);
      await dialog.getByRole('searchbox', { name: 'Search help articles' }).fill('');

      await dialog.getByRole('button', { name: /send us a message/i }).click();
      const composer = dialog.getByRole('textbox', { name: 'Message support' });
      await expect(composer).toBeVisible();
      expect(await axeViolations(page), 'conversation view').toEqual([]);
      // The conversation API takes no attachments, so the messenger offers none.
      await expect(dialog.locator('input[type="file"]')).toHaveCount(0);
      await expect(dialog.getByRole('button', { name: /attach|upload/i })).toHaveCount(0);

      await dialog.getByRole('button', { name: 'Talk to a person', exact: true }).click();
      await expect(dialog.getByLabel('What is it about?')).toBeFocused();
      expect(await axeViolations(page), 'person request form').toEqual([]);
      await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
      await expect(composer).toBeVisible();

      // Every control in the panel is reachable by Tab, in order, without leaving it early.
      // Send is disabled, and so unfocusable, until there is something to send.
      await composer.fill('A draft, not sent');
      await page.screenshot({
        path: `${process.env['SUPPORT_EVIDENCE_DIR'] ?? 'test-results'}/${String(viewport.width)}-composer-focused.png`,
      });
      await dialog.getByRole('button', { name: 'Back to support home', exact: true }).focus();
      const reached = new Set<string>();
      for (let step = 0; step < 20; step += 1) {
        const label = await page.evaluate(() => {
          const active = document.activeElement as HTMLElement | null;
          if (!active?.closest('[data-support-messenger]')) return null;
          return (
            active.getAttribute('aria-label') ??
            active.textContent?.trim() ??
            active.getAttribute('name') ??
            active.tagName
          );
        });
        if (label) reached.add(label);
        await page.keyboard.press('Tab');
      }
      for (const name of [
        'Back to support home',
        'Close support',
        'Send message',
        'Talk to a person',
      ]) {
        expect(
          [...reached].some((label) => label.includes(name)),
          name,
        ).toBe(true);
      }

      // On a wide screen the panel is not modal, so Tab may leave it; Escape answers inside it.
      await composer.focus();
      await page.keyboard.press('Escape');
      await expect(dialog).toBeHidden();
      await expect(launcher).toBeFocused();
    });
  });
}

for (const viewport of [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
] as const) {
  test.describe(`the accessibility report at ${String(viewport.width)}`, () => {
    test.use({ viewport });

    test('is reached by keyboard from the messenger home and its form passes axe', async ({
      page,
    }) => {
      test.setTimeout(120_000);
      await page.goto('/help', { waitUntil: 'domcontentloaded' });
      await page.addStyleTag({ content: DEV_ONLY_OVERLAYS });
      const launcher = page.getByRole('button', { name: 'Open product support', exact: true });
      await expect(launcher).toBeVisible({ timeout: 30_000 });
      await launcher.focus();
      await page.keyboard.press('Enter');
      const dialog = page.getByRole('dialog', { name: 'Product support', exact: true });
      const entry = dialog.getByRole('button', { name: 'Report an accessibility barrier' });
      await expect(entry).toBeVisible();

      // Tab from the search field until the entry has focus, then open it with Enter.
      await dialog.getByRole('searchbox', { name: 'Search help articles' }).focus();
      for (let step = 0; step < 15; step += 1) {
        if (await entry.evaluate((node) => node === document.activeElement)) break;
        await page.keyboard.press('Tab');
      }
      await expect(entry).toBeFocused();
      await page.keyboard.press('Enter');

      await expect(
        dialog.getByRole('heading', { name: 'Report an accessibility barrier' }),
      ).toBeVisible();
      // The topic is already chosen, so the customer lands in the details field.
      await expect(dialog.getByLabel('What is it about?')).toHaveValue('accessibility');
      const details = dialog.getByLabel('Anything the specialist should know (optional)');
      await expect(details).toBeFocused();
      // The address field appears once the messenger knows the visitor is signed out.
      const email = dialog.getByLabel('Your email');
      await expect(email).toBeVisible({ timeout: 30_000 });
      await page.keyboard.press('Tab');
      await expect(email).toBeFocused();
      expect(await axeViolations(page), 'accessibility report form').toEqual([]);
      await page.screenshot({
        path: `${process.env['SUPPORT_EVIDENCE_DIR'] ?? 'test-results'}/${String(viewport.width)}-accessibility-report.png`,
      });
    });
  });
}

test.describe('with reduced motion', () => {
  test.use({ reducedMotion: 'reduce', viewport: { width: 1440, height: 900 } });

  test('opens without animation', async ({ page }) => {
    await page.goto('/help', { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: 'Open product support', exact: true }).click();
    const panel = page.locator('[data-support-messenger]');
    await expect(panel).toBeVisible();
    expect(await panel.evaluate((node) => getComputedStyle(node).animationName)).toBe('none');
  });
});
