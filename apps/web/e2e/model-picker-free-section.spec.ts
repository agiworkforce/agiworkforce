import { test, expect, type Page } from '@playwright/test';
import { getProviderOfferings } from '@agiworkforce/types';
import { signIn } from './qa-capability-harness';

const FAMILY = /^[a-z]+/;

const chatOfferings = Object.entries(getProviderOfferings()).filter(
  ([, offering]) => offering.provider === 'qwen' && offering.quotaProbeProtocol === 'chat',
);
const [readyKey, readyOffering] = chatOfferings[0]!;
const [unavailableKey] = chatOfferings.find(
  ([, offering]) =>
    FAMILY.exec(offering.providerModelId ?? '')?.[0] !==
    FAMILY.exec(readyOffering.providerModelId ?? '')?.[0],
)!;
const [imageKey] = Object.entries(getProviderOfferings()).find(
  ([, offering]) => offering.category === 'image' && offering.quotaProbeProtocol === 'image-sync',
)!;
const sameFamilyKeys = chatOfferings
  .filter(
    ([, offering]) =>
      FAMILY.exec(offering.providerModelId ?? '')?.[0] ===
      FAMILY.exec(readyOffering.providerModelId ?? '')?.[0],
  )
  .map(([key]) => key);

function freeCatalogue(issuer: string, entries: ReadonlyArray<readonly [string, string]>) {
  return {
    issuer,
    observedOn: '2026-10-01',
    evidenceUrl: 'https://provider.example/free',
    reportedEligible: entries.length,
    reportedUnavailable: 0,
    models: entries.map(([key, status]) => {
      const offering = getProviderOfferings()[key]!;
      return {
        key,
        displayName: offering.displayName,
        providerModelId: offering.providerModelId,
        category: offering.category,
        limit: null,
        unit: null,
        consumedApproximate: null,
        expiresOn: null,
        status,
      };
    }),
  };
}

function catalogue() {
  return freeCatalogue('Fixture Cloud', [
    [readyKey, 'ready'],
    [unavailableKey, 'unavailable'],
  ]);
}

/** The free section lives under More models, which is the first level's only way into it. */
async function openMoreModels(page: Page) {
  await page.locator('#model-selector').click();
  const panel = page.getByRole('dialog', { name: 'Models' });
  await panel.getByRole('button', { name: /^More models/ }).click();
  const toggle = panel.getByRole('button', { name: 'Free models', exact: true });
  if ((await toggle.getAttribute('aria-expanded')) === 'false') await toggle.click();
  return panel;
}

async function stubFreeModels(page: Page, delayMs = 0) {
  await page.route('**/api/models/free-quota', async (route) => {
    if (delayMs > 0) await new Promise((resolve) => setTimeout(resolve, delayMs));
    await route.fulfill({ json: catalogue() });
  });
}

const LAYOUTS = [
  { name: 'desktop popover', viewport: { width: 1440, height: 900 } },
  { name: 'phone drawer', viewport: { width: 390, height: 844 } },
] as const;

for (const layout of LAYOUTS) {
  test.describe(`model picker free section (${layout.name})`, () => {
    test.use({ viewport: layout.viewport });

    test.beforeEach(async ({ page }) => {
      await signIn(page);
      await stubFreeModels(page);
      await page.goto('/chat', { waitUntil: 'domcontentloaded' });
      await page.locator('#model-selector').waitFor({ timeout: 30_000 });
    });

    test('lists the ready free model and nothing about the one that is not', async ({ page }) => {
      const panel = await openMoreModels(page);
      const free = panel.getByRole('group', { name: 'Fixture Cloud free models' });

      await expect(free.getByRole('button')).toHaveCount(1, { timeout: 15_000 });
      await expect(panel.getByRole('button', { name: /Unavailable/ })).toHaveCount(0);
      await expect(panel.locator('[aria-disabled="true"]')).toHaveCount(0);
      await expect(panel.getByText(/not available right now|paused right now/)).toHaveCount(0);
    });

    test('a slow free catalogue never holds back the rest of the menu', async ({ page }) => {
      await page.unroute('**/api/models/free-quota');
      await stubFreeModels(page, 5_000);
      await page.locator('#model-selector').click();
      const panel = page.getByRole('dialog', { name: 'Models' });

      await expect(panel.getByRole('button', { name: /^More models/ })).toBeVisible({
        timeout: 2_000,
      });
      await panel.getByRole('button', { name: /^More models/ }).click();
      const toggle = panel.getByRole('button', { name: 'Free models', exact: true });
      if ((await toggle.getAttribute('aria-expanded')) === 'false') await toggle.click();
      await expect(panel.getByText('Checking free models…')).toBeVisible();
      await expect(
        panel.getByRole('group', { name: 'Fixture Cloud free models' }).getByRole('button'),
      ).toHaveCount(1, { timeout: 15_000 });
    });
  });
}

test.describe('model picker free section (coarse pointer)', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test('controls between the free model rows give a thumb a 44px target', async ({ page }) => {
    await signIn(page);
    await page.route('**/api/models/free-quota', (route) =>
      route.fulfill({
        json: freeCatalogue('Fixture Cloud', [
          ...sameFamilyKeys.map((key) => [key, 'ready'] as const),
          [imageKey, 'ready'],
        ]),
      }),
    );
    await page.goto('/chat', { waitUntil: 'domcontentloaded' });
    await page.locator('#model-selector').waitFor({ timeout: 30_000 });
    const panel = await openMoreModels(page);
    await panel.getByRole('button', { name: /More free models/ }).click();

    await expect(panel.getByRole('link', { name: 'Data use' })).toHaveCount(0);
    for (const control of [
      panel.getByRole('combobox', { name: 'Free model category' }),
      panel.getByRole('searchbox', { name: 'Search free models' }),
    ]) {
      await expect(control).toBeVisible();
      const box = await control.boundingBox();
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
    }
  });
});
