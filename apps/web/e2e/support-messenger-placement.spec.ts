import { expect, test, type Page } from '@playwright/test';

import { SUPPORT_WIDGET_ROUTE_PREFIXES } from '../features/support/lib/route-visibility';
import {
  COOKIE_CONSENT_STORAGE_KEY,
  NECESSARY_ONLY_PREFERENCES,
  buildCookieConsentRecord,
} from '../shared/lib/cookie-consent';

const OUT = process.env['SUPPORT_EVIDENCE_DIR'] ?? 'test-results/support-messenger-placement';
const SURFACES = [
  { width: 390, height: 844, touch: true },
  { width: 768, height: 1024, touch: true },
  { width: 1440, height: 900, touch: false },
] as const;
const SCROLL_STOPS = [0, 0.5, 1] as const;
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

interface Covered {
  label: string;
  share: number;
}

/** Interactive page controls the launcher hides more than a quarter of, at the current scroll. */
async function controlsUnderLauncher(page: Page): Promise<Covered[]> {
  return page.evaluate(() => {
    const widget = document.querySelector('[data-support-widget]');
    const launcher = widget?.querySelector('[data-support-launcher]');
    if (!widget || !launcher) throw new Error('The support launcher is absent');
    const box = launcher.getBoundingClientRect();
    const covered: { label: string; share: number }[] = [];
    for (const control of document.querySelectorAll<HTMLElement>(
      'a[href], button, input, select, textarea, [role="button"]',
    )) {
      if (widget.contains(control)) continue;
      const rect = control.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) continue;
      const style = getComputedStyle(control);
      if (style.visibility === 'hidden' || style.display === 'none') continue;
      const x = Math.min(rect.right, box.right) - Math.max(rect.left, box.left);
      const y = Math.min(rect.bottom, box.bottom) - Math.max(rect.top, box.top);
      if (x <= 0 || y <= 0) continue;
      const share = (x * y) / (rect.width * rect.height);
      if (share > 0.25) {
        covered.push({
          label: (control.getAttribute('aria-label') ?? control.textContent ?? '')
            .trim()
            .slice(0, 60),
          share: Math.round(share * 100) / 100,
        });
      }
    }
    return covered;
  });
}

async function scrollTo(page: Page, fraction: number): Promise<void> {
  await page.evaluate((share) => {
    const scroller = document.documentElement;
    window.scrollTo({
      top: Math.round((scroller.scrollHeight - scroller.clientHeight) * share),
      behavior: 'instant',
    });
  }, fraction);
  await page.waitForTimeout(150);
}

for (const surface of SURFACES) {
  test.describe(`public support pages at ${String(surface.width)}`, () => {
    test.use({
      viewport: { width: surface.width, height: surface.height },
      hasTouch: surface.touch,
    });

    for (const route of SUPPORT_WIDGET_ROUTE_PREFIXES) {
      test(`${route}: the launcher leaves the page's controls usable and opens the messenger`, async ({
        page,
      }) => {
        test.setTimeout(120_000);
        expect((await page.goto(route, { waitUntil: 'domcontentloaded' }))?.status()).toBe(200);
        await page.addStyleTag({ content: DEV_ONLY_OVERLAYS });
        const launcher = page.getByRole('button', { name: 'Open product support', exact: true });
        await expect(launcher).toBeVisible({ timeout: 30_000 });

        const findings: Record<string, Covered[]> = {};
        for (const stop of SCROLL_STOPS) {
          await scrollTo(page, stop);
          const covered = await controlsUnderLauncher(page);
          if (covered.length > 0) findings[String(stop)] = covered;
        }
        test.info().annotations.push({
          type: 'controls under the launcher',
          description: JSON.stringify(findings),
        });
        expect(
          findings['1'] ?? [],
          'controls hidden by the launcher at the end of the page',
        ).toEqual([]);

        await scrollTo(page, 0);
        await page.screenshot({
          path: `${OUT}/${String(surface.width)}${route.replaceAll('/', '_')}-closed.png`,
        });

        if (surface.touch) await launcher.tap();
        else await launcher.click();
        const dialog = page.getByRole('dialog', { name: 'Product support', exact: true });
        await expect(dialog).toBeVisible();
        await expect(dialog).toContainText('stored and read by the AGI Workforce support team');
        const panel = await dialog.boundingBox();
        expect(panel, 'the messenger has a box').not.toBeNull();
        if (panel) {
          expect(panel.x).toBeGreaterThanOrEqual(0);
          expect(panel.y).toBeGreaterThanOrEqual(0);
          expect(panel.x + panel.width).toBeLessThanOrEqual(surface.width + 0.5);
          expect(panel.y + panel.height).toBeLessThanOrEqual(surface.height + 0.5);
        }
        await page.screenshot({
          path: `${OUT}/${String(surface.width)}${route.replaceAll('/', '_')}-open.png`,
        });

        if (surface.width < 640) {
          await dialog.getByRole('button', { name: 'Close support', exact: true }).click();
        } else {
          await page.keyboard.press('Escape');
        }
        await expect(dialog).toBeHidden();
        await expect(launcher).toBeFocused();
      });
    }
  });
}

// The documentation has no gutter for the launcher, so it shows none: measured
// on 2026-12-13, a launcher there lay over article text at 1024, 768 and 390.
for (const path of ['/docs', '/docs/get-started/web']) {
  test(`${path} shows no floating launcher over the documentation`, async ({ page }) => {
    expect((await page.goto(path, { waitUntil: 'networkidle' }))?.status()).toBe(200);
    await expect(page.locator('main').first()).toBeVisible();
    await expect(page.locator('[data-support-launcher]')).toHaveCount(0);
  });
}

test.describe('an article opened from messenger search on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test('leaves the article readable instead of covering it with the messenger', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await page.goto('/help', { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: 'Open product support', exact: true }).tap();
    const dialog = page.getByRole('dialog', { name: 'Product support', exact: true });
    await dialog.getByRole('searchbox', { name: 'Search help articles' }).fill('refund');
    const result = dialog.getByRole('list', { name: 'Help articles' }).getByRole('link').first();
    await expect(result).toBeVisible({ timeout: 30_000 });
    const href = (await result.getAttribute('href')) ?? '';
    await result.tap();
    await page.waitForURL((url) => url.pathname === new URL(href, 'http://x').pathname);
    await expect(page.locator('#help-article-title')).toBeVisible({ timeout: 30_000 });
    await expect(dialog).toHaveCount(0);
    await expect(
      page.getByRole('button', { name: 'Open product support', exact: true }),
    ).toBeVisible();
  });
});
