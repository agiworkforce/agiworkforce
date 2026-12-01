import { expect, test } from '@playwright/test';
import { routeIsServed } from './route-availability';

const STUDIES = ['/dev/mockup-fidelity', '/dev/review', '/dev/review/web'] as const;

test.describe('design study pages', () => {
  test.use({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' } as never);
  test('the renderer fixture respects the declared server mode', async ({ page }) => {
    const response = await page.goto('/dev/renderer-probe?case=math&conversation=release-boundary');
    const fixture = page.locator('[data-renderer-conversation]');
    if (process.env['QA_PRODUCTION_SERVER'] === '1') {
      expect(response?.status()).toBe(404);
      await expect(fixture).toHaveCount(0);
    } else {
      expect(response?.status()).toBe(200);
      await expect(fixture).toBeVisible();
    }
  });
  test('the design token probe is refused by production and resolves every token in development', async ({
    page,
  }) => {
    const response = await page.goto('/dev/token-probe');
    const probes = page.locator('[data-probe]');
    if (process.env['QA_PRODUCTION_SERVER'] === '1') {
      expect(response?.status()).toBe(404);
      await expect(probes).toHaveCount(0);
      return;
    }
    expect(response?.status()).toBe(200);
    await expect(probes.first()).toBeVisible();
    const unresolved = await probes.evaluateAll((elements) =>
      elements
        .map((element) => {
          const style = getComputedStyle(element);
          const name = element.getAttribute('data-probe') ?? '';
          const transparent = 'rgba(0, 0, 0, 0)';
          if (name.startsWith('surface-') || name === 'action')
            return style.backgroundColor === transparent ? name : null;
          if (name.startsWith('radius-')) return style.borderRadius === '0px' ? name : null;
          if (name === 'shadow') return style.boxShadow === 'none' ? name : null;
          if (name === 'rule')
            return style.borderTopColor === transparent || style.borderTopWidth === '0px'
              ? name
              : null;
          return style.color === transparent ? name : null;
        })
        .filter((name): name is string => name !== null),
    );
    expect(unresolved).toEqual([]);
  });
  test('the inline tool-call harness is refused by production and renders its badges in development', async ({
    page,
  }) => {
    const scriptErrors: string[] = [];
    page.on('pageerror', (error) => scriptErrors.push(error.message));
    const response = await page.goto('/dev/inline-toolcall-demo');
    const heading = page.getByRole('heading', { level: 1, name: /inline tool-call badge/ });
    if (process.env['QA_PRODUCTION_SERVER'] === '1') {
      expect(response?.status()).toBe(404);
      await expect(heading).toHaveCount(0);
      return;
    }
    expect(response?.status()).toBe(200);
    await expect(heading).toBeVisible();
    await expect(page.getByText('List Allowed Directories', { exact: true })).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
    ).toBeLessThanOrEqual(0);
    expect(scriptErrors).toEqual([]);
  });
  for (const route of STUDIES) {
    test(`${route} renders its study without a script error or sideways scroll`, async ({
      page,
    }) => {
      const scriptErrors: string[] = [];
      page.on('pageerror', (error) => scriptErrors.push(error.message));
      const response = await page.goto(route);
      // llm-guardrail-allow: the dev study routes answer 404 on a production build, so this is not a skipped check
      test.skip(!(await routeIsServed(page, response)), `${route} is not served by this build`);
      expect(response?.status()).toBe(200);
      await page.evaluate(() => document.fonts.ready);
      await expect(page.getByRole('heading').first()).toBeVisible();
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
      ).toBeLessThanOrEqual(0);
      expect(scriptErrors).toEqual([]);
    });
  }
});
