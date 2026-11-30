import { expect, test, type Locator, type Page } from '@playwright/test';
import { PRODUCT_NAMES } from '@agiworkforce/types';

const EXPECTED_REVISION = process.env['PUBLIC_BASELINE_EXPECTED_REVISION'];
if (process.env['PLAYWRIGHT_REUSE_RUNNING_SERVER'] !== '1') {
  throw new Error('Run the public frontend baseline against an existing loopback build');
}
const RESOURCE_TIMING_CAPACITY = 512;
const MAX_TABS_TO_PRIMARY_ACTION = 12;
const VIEWPORTS = [
  { name: 'mobile-touch', width: 390, height: 844, hasTouch: true },
  { name: 'desktop', width: 1440, height: 900, hasTouch: false },
] as const;
const THEMES = ['light', 'dark'] as const;

const routes = [
  {
    path: '/',
    primary: (main: Locator) =>
      main
        .locator('section[aria-labelledby="agi-fl-hero-title"]')
        .getByRole('link', { name: 'Try chat', exact: true }),
  },
  {
    path: '/download',
    primary: (main: Locator) =>
      main.getByRole('link', { name: `Open ${PRODUCT_NAMES.chat}`, exact: true }).first(),
  },
  {
    path: '/login',
    primary: (main: Locator) => main.getByRole('textbox', { name: 'Email address', exact: true }),
  },
] as const;

async function measureFirstView(page: Page) {
  return page.evaluate((capacity) => {
    const entries = performance.getEntriesByType('resource') as PerformanceResourceTiming[];
    if (entries.length >= capacity) throw new Error('Public asset timing buffer reached capacity');
    const navigation = performance.getEntriesByType('navigation')[0] as
      PerformanceNavigationTiming | undefined;
    if (!navigation || navigation.transferSize <= 0) {
      throw new Error('Public document transfer was not observed');
    }
    const groups = ['javascript', 'stylesheet', 'font'] as const;
    const assets = entries.flatMap((entry) => {
      const url = new URL(entry.name);
      if (url.origin !== location.origin || !url.pathname.startsWith('/_next/static/')) return [];
      const type = url.pathname.endsWith('.js')
        ? 'javascript'
        : url.pathname.endsWith('.css')
          ? 'stylesheet'
          : url.pathname.endsWith('.woff2')
            ? 'font'
            : undefined;
      if (!type) return [];
      return [
        {
          type,
          path: url.pathname,
          initiator: entry.initiatorType,
          transferBytes: entry.transferSize,
          encodedBytes: entry.encodedBodySize,
          decodedBytes: entry.decodedBodySize,
        },
      ];
    });
    const totals = groups.map((type) => ({
      type,
      ...assets
        .filter((asset) => asset.type === type)
        .reduce(
          (total, asset) => ({
            count: total.count + 1,
            transferBytes: total.transferBytes + asset.transferBytes,
            encodedBytes: total.encodedBytes + asset.encodedBytes,
            decodedBytes: total.decodedBytes + asset.decodedBytes,
          }),
          { count: 0, transferBytes: 0, encodedBytes: 0, decodedBytes: 0 },
        ),
    }));
    return {
      document: {
        transferBytes: navigation.transferSize,
        encodedBytes: navigation.encodedBodySize,
        decodedBytes: navigation.decodedBodySize,
      },
      totals,
      assets: assets.sort((first, second) => first.path.localeCompare(second.path)),
    };
  }, RESOURCE_TIMING_CAPACITY);
}

function focusAppearance(control: Locator) {
  return control.evaluate((element) => {
    const style = getComputedStyle(element);
    return {
      outline: style.outline,
      shadow: style.boxShadow,
      border: style.borderColor,
    };
  });
}

async function expectVisibleKeyboardFocus(
  control: Locator,
  resting: Awaited<ReturnType<typeof focusAppearance>>,
) {
  await expect(control).toBeFocused();
  await expect
    .poll(
      () =>
        control.evaluate((element) => {
          const rect = element.getBoundingClientRect();
          const center = document.elementFromPoint(
            rect.left + rect.width / 2,
            rect.top + rect.height / 2,
          );
          return element.matches(':focus-visible') && center !== null && element.contains(center);
        }),
      { message: 'Keyboard focus must be visible and unobscured at the center of the control' },
    )
    .toBe(true);
  await expect
    .poll(() => focusAppearance(control), {
      message: 'Keyboard focus must visibly change the control outline, shadow, or border',
    })
    .not.toEqual(resting);
}

test.describe('public frontend baseline', () => {
  test.beforeAll(async ({ baseURL, request }) => {
    if (!baseURL || !EXPECTED_REVISION || !/^[a-f0-9]{40}$/.test(EXPECTED_REVISION)) {
      throw new Error(
        'Public frontend baseline requires a loopback origin and full expected revision',
      );
    }
    const origin = new URL(baseURL);
    if (
      origin.protocol !== 'http:' ||
      !['127.0.0.1', 'localhost', '[::1]'].includes(origin.hostname) ||
      baseURL !== origin.origin
    ) {
      throw new Error('Public frontend baseline requires an exact HTTP loopback origin');
    }
    const identity = await request.get('/api/version', { maxRedirects: 0 });
    await expect(identity).toBeOK();
    expect(await identity.json()).toMatchObject({ commit: EXPECTED_REVISION });
  });

  for (const viewport of VIEWPORTS) {
    for (const theme of THEMES) {
      test.describe(`${viewport.name} ${theme}`, () => {
        test.use({
          viewport: { width: viewport.width, height: viewport.height },
          deviceScaleFactor: 1,
          hasTouch: viewport.hasTouch,
          locale: 'en-US',
          colorScheme: theme,
          reducedMotion: 'reduce',
          serviceWorkers: 'block',
          storageState: { cookies: [], origins: [] },
        });

        for (const route of routes) {
          test(`${route.path} captures first view and reaches its primary control by keyboard`, async ({
            page,
            baseURL,
            browser,
          }, testInfo) => {
            await page.context().route('**/*', async (intercepted) => {
              const resource = new URL(intercepted.request().url());
              const method = intercepted.request().method();
              if (resource.origin === baseURL && (method === 'GET' || method === 'HEAD')) {
                return intercepted.continue();
              }
              return intercepted.abort('blockedbyclient');
            });
            await page.addInitScript((capacity) => {
              performance.setResourceTimingBufferSize(capacity);
            }, RESOURCE_TIMING_CAPACITY);

            const response = await page.goto(route.path, { waitUntil: 'load' });
            expect(response?.status()).toBe(200);
            await expect(page).toHaveURL(new URL(route.path, baseURL).href);
            await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
            const main = page.getByRole('main');
            await expect(main).toHaveCount(1);
            await expect(main.getByRole('heading', { level: 1 })).toBeVisible();
            await expect(main.locator('[aria-busy="true"]')).toHaveCount(0);
            const action = route.primary(main);
            await expect(action).toBeVisible();
            await expect(
              page.getByRole('region', { name: 'Cookie consent', exact: true }),
            ).toHaveCSS('opacity', '1');
            await page.evaluate(async () => {
              await document.fonts.ready;
            });

            const measured = await measureFirstView(page);
            for (const asset of measured.totals) {
              expect(
                asset.decodedBytes,
                `Observed ${asset.type} bytes on this route`,
              ).toBeGreaterThan(0);
            }
            await testInfo.attach('public-first-view-assets.json', {
              body: JSON.stringify(
                {
                  revision: EXPECTED_REVISION,
                  route: route.path,
                  viewport,
                  theme,
                  browser: browser.version(),
                  platform: process.platform,
                  scope:
                    'Fresh signed-out loopback Chromium. Same-origin Next assets observed before keyboard input. Browser routing blocks cross-origin requests.',
                  ...measured,
                },
                null,
                2,
              ),
              contentType: 'application/json',
            });
            await testInfo.attach('public-first-view.png', {
              body: await page.screenshot({ animations: 'disabled', caret: 'hide', scale: 'css' }),
              contentType: 'image/png',
            });
            const horizontalOverflow = await page.evaluate(
              () => document.documentElement.scrollWidth - window.innerWidth,
            );
            expect(
              horizontalOverflow,
              'No horizontal page overflow in the first view',
            ).toBeLessThanOrEqual(0);
            await expect(action).toBeInViewport();

            const skipLink = page.getByRole('link', { name: 'Skip to main content', exact: true });
            const [skipResting, actionResting] = await Promise.all([
              focusAppearance(skipLink),
              focusAppearance(action),
            ]);
            await page.keyboard.press('Tab');
            await expectVisibleKeyboardFocus(skipLink, skipResting);
            await page.keyboard.press('Enter');
            await expect(page).toHaveURL(new URL(`${route.path}#main-content`, baseURL).href);
            for (let step = 0; step < MAX_TABS_TO_PRIMARY_ACTION; step += 1) {
              await page.keyboard.press('Tab');
              if (await action.evaluate((element) => element === document.activeElement)) break;
              const withinMain = await main.evaluate((element) =>
                element.contains(document.activeElement),
              );
              expect(
                withinMain,
                'The skip link must move sequential focus into the main content',
              ).toBe(true);
            }
            await expectVisibleKeyboardFocus(action, actionResting);
          });
        }
      });
    }
  }
});
