import { expect, test, type Page } from '@playwright/test';
import { SUBSCRIPTION_GUIDE } from '../lib/blog-posts';
import {
  getBillingPlanProductLimits,
  PRODUCT_BRAND,
  SELF_SERVE_INDIVIDUAL_UPGRADE_LADDER,
  type BillingPlanLimit,
} from '@agiworkforce/types';
import { formatBytes } from '@agiworkforce/utils';
import { PAID_UPGRADE_ACCESS_NOTE } from '../lib/billing/paid-upgrade-copy';

// The pricing table's own source: the catalog's limits for the plans the page lists, formatted
// the way the page formats them, so a catalog change moves the page and this spec together.
const individualPlanLimits = (['free', ...SELF_SERVE_INDIVIDUAL_UPGRADE_LADDER] as const).map(
  (plan) => getBillingPlanProductLimits(plan),
);

function limitText(limit: BillingPlanLimit | undefined, format: (value: number) => string): string {
  if (limit === undefined) throw new Error('A listed plan has no catalog limit for this row');
  if (limit === 'unlimited') return 'No set limit';
  if (limit === 'custom') return 'Custom';
  return format(limit);
}

const routes = [
  '/',
  '/web',
  '/pricing',
  '/blog',
  SUBSCRIPTION_GUIDE.path,
  '/about',
  '/desktop',
  '/docs',
  '/trust',
] as const;

test.describe('public branding', () => {
  test('keeps visible branding symbolic and search identity named', async ({ page }) => {
    await page.goto('/');
    await expect(page).toHaveTitle(/AGI Workforce/);
    for (const landmark of ['banner', 'contentinfo'] as const) {
      const mark = page.getByRole(landmark).locator('a[href="/"]').first();
      await expect(mark).toHaveAttribute('aria-label', PRODUCT_BRAND);
      await expect(mark).toHaveText('');
      await expect(mark.locator('img')).toHaveCount(1);
    }
    await expect(page.getByRole('heading', { level: 1 })).toBeInViewport();
    await page.goto('/pricing');
    await expect(page.locator('main')).not.toContainText(
      /Managed Cloud|Managed usage|Managed sandboxes/,
    );
  });
});

test.describe('public buying guidance', () => {
  test.use({ reducedMotion: 'reduce', locale: 'en-US' });
  const runtimeErrors = new WeakMap<Page, string[]>();

  test.beforeEach(({ page }) => {
    const errors: string[] = [];
    runtimeErrors.set(page, errors);
    page.on('pageerror', (error) => errors.push(error.message));
  });

  test.afterEach(({ page }) => {
    expect(runtimeErrors.get(page)).toEqual([]);
  });

  test('connects the index, guide, metadata and discovery feeds', async ({ page, request }) => {
    const response = await page.goto('/blog');
    expect(response?.status()).toBe(200);
    await expect(page.getByRole('button', { name: /^Switch to (light|dark) mode$/ })).toHaveCount(
      1,
    );
    await page.getByRole('link', { name: SUBSCRIPTION_GUIDE.title, exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`${SUBSCRIPTION_GUIDE.path}$`));
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(SUBSCRIPTION_GUIDE.title);
    await expect(page.locator('link[rel="canonical"]')).toHaveCount(1);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
      'href',
      new RegExp(`${SUBSCRIPTION_GUIDE.path}$`),
    );
    expect(await page.locator('meta[name="robots"]').getAttribute('content')).not.toContain(
      'noindex',
    );

    const blocks = await page.locator('script[type="application/ld+json"]').allTextContents();
    const schemas = blocks.map((block) => JSON.parse(block) as Record<string, unknown>);
    const article = schemas.find((schema) => schema['@type'] === 'Article');
    expect(article).toMatchObject({
      headline: await page.locator('h1').innerText(),
      dateModified: SUBSCRIPTION_GUIDE.updated,
    });
    expect(schemas.some((schema) => schema['@type'] === 'BreadcrumbList')).toBe(true);
    await expect(page.locator('time')).toHaveAttribute('datetime', SUBSCRIPTION_GUIDE.updated);
    await expect(page.getByRole('table')).toHaveCount(2);
    await expect(page.getByRole('link', { name: 'OpenAI’s current guidance' })).toHaveAttribute(
      'href',
      'https://help.openai.com/en/articles/20001542-using-your-chatgpt-plan-in-other-apps-and-sites',
    );

    const xml = await request.get('/sitemap.xml');
    expect(xml.status()).toBe(200);
    expect(await xml.text()).toContain(SUBSCRIPTION_GUIDE.path);
    const missing = await request.get('/blog/this-guide-does-not-exist');
    expect(missing.status()).toBe(404);
  });

  test('keeps plan conditions and buying guidance below the pricing cards', async ({ page }) => {
    await page.goto('/pricing');
    const notice = page.getByText(PAID_UPGRADE_ACCESS_NOTE, { exact: true });
    await expect(notice).toBeVisible();
    expect(
      await notice.evaluate((element) => {
        const cards = document.querySelector('#pricing-individual-plans');
        return (
          cards !== null &&
          Boolean(element.compareDocumentPosition(cards) & Node.DOCUMENT_POSITION_PRECEDING)
        );
      }),
    ).toBe(true);
    await expect(
      page.getByRole('link', { name: 'Compare a multi-model plan with separate AI subscriptions' }),
    ).toHaveAttribute('href', SUBSCRIPTION_GUIDE.path);
  });

  for (const route of routes) {
    for (const theme of ['light', 'dark'] as const) {
      for (const width of [1440, 1024, 390, 320]) {
        test(`${route} is readable at ${width}px in ${theme}`, async ({ page }, testInfo) => {
          await page.setViewportSize({ width, height: 900 });
          await page.emulateMedia({ colorScheme: theme });
          const response = await page.goto(route, { waitUntil: 'domcontentloaded' });
          expect(response?.status()).toBe(200);
          await expect(page.locator('h1')).toBeVisible();
          const themeSwitch = page.getByRole('button', { name: /^Switch to (light|dark) mode$/ });
          // The narrowest phones have no room for it in the bar, so it is in the menu.
          const switchIsInMenu = width < 360;
          if (switchIsInMenu) {
            // The page has only been parsed, so the menu button may not be listening yet.
            await expect(async () => {
              await page
                .getByRole('button', { name: 'Menu', exact: true })
                .click({ timeout: 1000 });
              await expect(page.getByRole('dialog', { name: 'Menu' })).toBeVisible({
                timeout: 1000,
              });
            }).toPass();
          }
          await expect(themeSwitch).toHaveCount(1);
          if (switchIsInMenu) {
            await page.keyboard.press('Escape');
            await expect(page.getByRole('dialog', { name: 'Menu' })).toHaveCount(0);
          }
          await expect(page.locator('[data-route-state="not-found"]')).toHaveCount(0);
          await page.evaluate(async () => {
            await document.fonts.ready;
            for (let position = 0; position < document.body.scrollHeight; position += innerHeight) {
              scrollTo(0, position);
              await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
            }
            scrollTo(0, 0);
            await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
          });
          const layout = await page.evaluate(() => ({
            viewport: innerWidth,
            page: document.documentElement.scrollWidth,
            theme: document.documentElement.getAttribute('data-theme'),
          }));
          expect(layout.theme).toBe(theme);
          expect(layout.page).toBeLessThanOrEqual(layout.viewport);
          await expect(page.locator('h1')).toHaveCount(1);
          const necessaryCookies = page.getByRole('button', {
            name: 'Necessary only',
            exact: true,
          });
          if (await necessaryCookies.isVisible()) {
            await necessaryCookies.click();
            await expect(page.locator('[data-cookie-banner]')).toHaveCount(0);
          }
          if (route === SUBSCRIPTION_GUIDE.path) {
            await expect(page.locator('main')).toContainText('These are assumed inputs');
            await expect(page.locator('main')).toContainText(
              'Agreement between models is not proof',
            );
          }
          if (route === '/web') {
            await expect(page.locator('main section').first()).toContainText(
              'Chat with models from OpenAI, Anthropic, Google and more in one tab',
            );
            await expect(page.locator('main')).toContainText('public alpha');
            const question = page.locator('figure[data-scene="research-ask"]');
            const measurement = await question.evaluate((frame) => {
              const composer = frame.querySelector('.agi-app-composer');
              if (!composer) throw new Error('The Ask preview must contain a composer.');
              const frameBox = frame.getBoundingClientRect();
              const composerBox = composer.getBoundingClientRect();
              const draft = composer.querySelector('.agi-app-draft');
              if (!draft) throw new Error('The Ask preview must contain its question.');
              return {
                frameWidth: frameBox.width,
                composerWidth: composerBox.width,
                composerHeight: composerBox.height,
                share: composerBox.width / frameBox.width,
                questionSize: Number.parseFloat(getComputedStyle(draft).fontSize),
              };
            });
            expect(measurement.share).toBeLessThanOrEqual(1);
            expect(measurement.share).toBeGreaterThan(0.6);
            expect(measurement.questionSize).toBeGreaterThanOrEqual(12);
            await testInfo.attach('ask-scale', {
              body: JSON.stringify(measurement),
              contentType: 'application/json',
            });
            const toolbar = await question.locator('.agi-app-composer-row').evaluate((row) =>
              [...row.children].map((child) => {
                const box = child.getBoundingClientRect();
                return box.top + box.height / 2;
              }),
            );
            expect(Math.max(...toolbar) - Math.min(...toolbar)).toBeLessThanOrEqual(1);
            await question.scrollIntoViewIfNeeded();
            await question.screenshot({ path: testInfo.outputPath('research-ask.png') });
          }
          if (route === '/pricing') {
            await expect(
              page.locator('#pricing-individual-plans [data-part="plan-name"]'),
            ).toHaveText(['Free', 'Premium', 'Max', 'Ultra']);
            await expect(page.locator('#pricing-individual-plans')).toContainText(
              'No session limit',
            );
            await expect(page.locator('#pricing-ultra-usage-note')).toContainText(
              'Weekly and monthly allowances',
            );
            const cardFeatures = await page
              .locator('#pricing-individual-plans [data-part="plan-features"]')
              .allTextContents();
            for (const features of cardFeatures) expect(features).not.toMatch(/\d/);
            // Under 768px the comparison is one picked plan at a time, not the table (wave 13,
            // commit 131d10bdc9); both are rendered and CSS shows exactly one of them.
            const comparisonIsList = width < 768;
            const comparisonTable = page
              .getByRole('region', { name: 'Compare plans' })
              .locator('table');
            const comparisonList = page.getByTestId('plan-comparison-list');
            const planPicker = comparisonList
              .getByRole('group', { name: 'Compare plans', exact: true })
              .getByRole('button');
            await expect(comparisonIsList ? comparisonList : comparisonTable).toBeVisible();
            await expect(comparisonIsList ? comparisonTable : comparisonList).toBeHidden();
            const comparedPlanNames = comparisonIsList
              ? planPicker
              : comparisonTable.locator('thead [data-part="compare-plan-name"]');
            const expectComparisonValues = async (label: string, expected: string[]) => {
              if (!comparisonIsList) {
                await expect(
                  comparisonTable
                    .getByRole('row')
                    .filter({ has: page.getByRole('rowheader', { name: label, exact: true }) })
                    .getByRole('cell'),
                ).toHaveText(expected);
                return;
              }
              await expect(planPicker).toHaveCount(expected.length);
              for (const [index, value] of expected.entries()) {
                const plan = planPicker.nth(index);
                await plan.click();
                await expect(plan).toHaveAttribute('aria-pressed', 'true');
                await expect(
                  comparisonList.locator(
                    '[data-part="picked-plan"] [data-part="compare-plan-name"]',
                  ),
                ).toHaveText((await plan.textContent()) ?? '');
                await expect(
                  comparisonList
                    .locator('[data-part="compare-row"]')
                    .filter({ has: page.getByText(label, { exact: true }) })
                    .locator('dd'),
                ).toHaveText(value);
              }
            };
            await expectComparisonValues(
              'Knowledge storage',
              individualPlanLimits.map((limits) =>
                limitText(limits?.knowledgeStorageBytes, (bytes) => formatBytes(bytes, 0)),
              ),
            );
            await expectComparisonValues(
              'File downloads a month',
              individualPlanLimits.map((limits) =>
                limitText(limits?.monthlyDownloadBytes, (bytes) => formatBytes(bytes, 1)),
              ),
            );
            await expectComparisonValues(
              'Chats at once',
              individualPlanLimits.map((limits) =>
                limitText(limits?.maxConcurrentTurns, (count) => String(count)),
              ),
            );
            await page.getByRole('button', { name: 'Team & Enterprise', exact: true }).click();
            await page.locator('#team-seat-count').fill('3');
            await page.getByRole('button', { name: 'Individual', exact: true }).click();
            await expect(page.locator('#pricing-individual-plans')).toBeVisible();
            await expect(comparedPlanNames).toHaveText(['Free', 'Premium', 'Max', 'Ultra']);
            await page.evaluate(async () => {
              scrollTo(0, 0);
              await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
              await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
            });
            await page.screenshot({ path: testInfo.outputPath('individual.png') });
            await page
              .locator('#pricing-individual-plans')
              .screenshot({ path: testInfo.outputPath('individual-plans.png') });
            await page.getByRole('button', { name: 'Team & Enterprise', exact: true }).click();
            await expect(page.locator('#team-seat-count')).toHaveValue('3');
            await expect(page.locator('#pricing-individual-plans')).toBeHidden();
            await expect(comparedPlanNames).toHaveText(['Team', 'Enterprise']);
            const audienceLayout = await page.evaluate(() => {
              const team = document.querySelector('[data-part="team"]')!.getBoundingClientRect();
              const enterprise = document
                .querySelector('[data-part="enterprise"]')!
                .getBoundingClientRect();
              const title = document.querySelector('h1')!.parentElement!.getBoundingClientRect();
              const toggle = document
                .querySelector('[data-part="audience"]')!
                .getBoundingClientRect();
              return {
                teamTop: team.top,
                teamBottom: team.bottom,
                enterpriseTop: enterprise.top,
                titleLeft: title.left,
                titleBottom: title.bottom,
                toggleLeft: toggle.left,
                toggleTop: toggle.top,
              };
            });
            // From a tablet up the switch stands at the end of the title's own row.
            if (width >= 768)
              expect(audienceLayout.toggleTop).toBeLessThan(audienceLayout.titleBottom);
            else
              expect(
                Math.abs(audienceLayout.titleLeft - audienceLayout.toggleLeft),
              ).toBeLessThanOrEqual(1);
            if (width >= 1024)
              expect(
                Math.abs(audienceLayout.teamTop - audienceLayout.enterpriseTop),
              ).toBeLessThanOrEqual(1);
            else
              expect(audienceLayout.enterpriseTop).toBeGreaterThanOrEqual(
                audienceLayout.teamBottom,
              );
            const team = page.locator('[data-part="team"]');
            await team.scrollIntoViewIfNeeded();
            await team.screenshot({ path: testInfo.outputPath('team-plan.png') });
          }
          await page.evaluate(() => scrollTo(0, 0));
          await page.screenshot({ path: testInfo.outputPath('page.png'), fullPage: true });
          await page.screenshot({ path: testInfo.outputPath('viewport.png') });
        });
      }
    }
  }
});

test.describe('shared public footer layout', () => {
  for (const theme of ['light', 'dark'] as const) {
    for (const width of [1440, 1024, 390, 320]) {
      test(`keeps footer geometry consistent at ${width}px in ${theme}`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
        const samples = [];
        for (const route of ['/', '/pricing', '/web', '/blog']) {
          await page.goto(route);
          await page.evaluate(() => document.fonts.ready);
          const footer = page.getByRole('contentinfo');
          await footer.scrollIntoViewIfNeeded();
          samples.push(
            await footer.evaluate((element) => ({
              links: [...element.querySelectorAll('a, button')].map((link) => {
                const box = link.getBoundingClientRect();
                const style = getComputedStyle(link);
                return {
                  x: box.x,
                  width: box.width,
                  font: style.fontFamily,
                  size: style.fontSize,
                };
              }),
              overflow: document.documentElement.scrollWidth > innerWidth,
            })),
          );
        }
        expect(samples[0]!.links.length).toBeGreaterThan(0);
        for (const sample of samples) {
          expect(sample).toEqual(samples[0]);
          expect(sample.overflow).toBe(false);
        }
      });
    }
  }
});
