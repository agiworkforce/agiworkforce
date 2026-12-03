import { expect, test } from '@playwright/test';
import { signInAsDevAccount } from './qa-capability-harness';

const SHORT_SCREENS = [
  { width: 320, height: 568 },
  { width: 390, height: 664 },
] as const;

test.describe('Code home on a short phone screen', () => {
  test.use({ reducedMotion: 'reduce' } as never);

  for (const viewport of SHORT_SCREENS) {
    test(`keeps the blank draft and reachable composer at ${viewport.width}x${viewport.height}`, async ({
      page,
    }) => {
      await signInAsDevAccount(page, 'lane-desktop');
      await page.setViewportSize(viewport);
      await page.goto('/code', { waitUntil: 'domcontentloaded' });
      await expect(page.getByTestId('code-home')).toBeEmpty();
      await expect(page.getByTestId('code-composer-area')).toBeVisible();
      await page.waitForLoadState('networkidle', { timeout: 15_000 }).catch(() => undefined);

      const measured = await page.evaluate(() => {
        const home = document.querySelector('[data-testid="code-home"]')!;
        const notices = document.querySelector('[data-testid="code-notices"]');
        const composer = document.querySelector('[data-testid="code-composer-area"]')!;
        const input = composer.querySelector('textarea')!;
        return {
          overflowX: document.documentElement.scrollWidth - window.innerWidth,
          homeBottom: Math.round(home.getBoundingClientRect().bottom),
          nextTop: Math.round((notices ?? composer).getBoundingClientRect().top),
          composerBottom: Math.round(composer.getBoundingClientRect().bottom),
          viewportHeight: window.innerHeight,
          inputHeight: input.clientHeight,
          placeholderHeight: input.scrollHeight,
        };
      });
      const context = JSON.stringify(measured);

      expect(measured.overflowX, context).toBeLessThanOrEqual(0);
      expect(measured.homeBottom, context).toBeLessThanOrEqual(measured.nextTop + 1);
      expect(measured.composerBottom, context).toBeLessThanOrEqual(measured.viewportHeight);
      expect(measured.inputHeight, context).toBeGreaterThanOrEqual(measured.placeholderHeight);
    });
  }
});
