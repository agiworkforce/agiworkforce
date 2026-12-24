import { expect, test, type Locator } from '@playwright/test';
import { modelsCatalog } from '@agiworkforce/types';
import { BYOK_PROVIDER_IDS } from '../app/byok/byok-providers';
import { GATEWAY_PROVIDER_IDS } from '../lib/catalog-scopes';
import { CLI_LOCAL_RUNTIMES } from '../lib/marketing-constants';
import { settlePublicPage } from './lib/public-page-readiness';
import { evaluatePublicTextContrast } from './lib/public-text-contrast';
import { scanPublicTypography } from './lib/public-typography';

const cases = [
  { width: 320, theme: 'dark' },
  { width: 390, theme: 'light' },
  { width: 1440, theme: 'dark' },
  { width: 1440, theme: 'light' },
] as const;
const KIND_LABEL = { cloud: 'Your key', gateway: 'Gateway', local: 'Local runtime' } as const;
const models = Object.values(modelsCatalog.models);
const cloud = BYOK_PROVIDER_IDS.flatMap((id) => {
  const provider = modelsCatalog.providers[id];
  return provider
    ? [
        {
          label: provider.label,
          defaultModel: provider.defaultModel ?? '',
          modelNames: models.filter((model) => model.provider === id).map((model) => model.name),
          kind: GATEWAY_PROVIDER_IDS.has(id) ? ('gateway' as const) : ('cloud' as const),
          billing: 'Billed by provider',
        },
      ]
    : [];
});
const local = CLI_LOCAL_RUNTIMES.names.map((label) => ({
  label,
  defaultModel: '',
  modelNames: [] as string[],
  kind: 'local' as const,
  billing: 'No key, no meter',
}));
const owners = [
  { label: 'Cloud providers and gateways', providers: cloud },
  { label: 'Local runtimes', providers: local },
] as const;
// Interface text on public pages is 15px and its notes 14px (docs/standards/public-site-design.md).
const NAME_MIN = 17;
const TEXT_MIN = 14;

/** Words of running text that start on one line and end on another, which only a broken word does. */
function brokenWords(line: Locator) {
  return line.evaluate((root) => {
    const words = new Intl.Segmenter('en', { granularity: 'word' });
    const texts = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const read: string[] = [];
    const broken: string[] = [];
    while (texts.nextNode()) {
      const text = texts.currentNode as Text;
      if (!text.parentElement || text.parentElement.closest('code, .sr-only')) continue;
      for (const part of words.segment(text.data)) {
        if (!part.isWordLike) continue;
        const range = document.createRange();
        range.setStart(text, part.index);
        range.setEnd(text, part.index + part.segment.length);
        const boxes = [...range.getClientRects()].filter((box) => box.width > 0 && box.height > 0);
        const first = boxes[0];
        if (!first) continue;
        read.push(part.segment);
        const together = boxes.every(
          (box) => Math.min(box.bottom, first.bottom) - Math.max(box.top, first.top) > 1,
        );
        if (!together) broken.push(part.segment);
      }
    }
    return { read: read.length, broken };
  });
}

test.describe.configure({ retries: 0 });
test.setTimeout(90_000);

for (const { width, theme } of cases) {
  test(`every provider states its facts and opens onto its models at ${width}px in ${theme}`, async ({
    browser,
  }, info) => {
    const baseURL = info.project.use.baseURL;
    if (typeof baseURL !== 'string') throw new Error('Provider proof needs configured baseURL');
    const context = await browser.newContext({
      baseURL,
      viewport: { width, height: 900 },
      colorScheme: theme,
      reducedMotion: 'reduce',
      storageState: { cookies: [], origins: [] },
    });
    try {
      const page = await context.newPage();
      await settlePublicPage(page, {
        path: '/providers',
        expectedHttpStatuses: [200],
        expectedFinalPath: '/providers',
        expectedOrigin: new URL(baseURL).origin,
        expectedQuery: '',
      });
      const banner = page.getByRole('region', { name: 'Cookie consent', exact: true });
      await banner.getByRole('button', { name: 'Necessary only', exact: true }).click();
      await expect(banner).toHaveCount(0);
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme);

      for (const owner of owners) {
        const list = page.getByRole('list', { name: owner.label, exact: true });
        const lines = list.locator(':scope > li');
        await expect(lines).toHaveCount(owner.providers.length);
        await expect(lines.locator('[data-part="name"]')).toHaveText(
          owner.providers.map((provider) => provider.label),
        );
        await expect(lines.locator('[data-part="kind"]')).toHaveText(
          owner.providers.map((provider) => KIND_LABEL[provider.kind]),
        );
        await expect(lines.locator('[data-part="count"]')).toHaveText(
          owner.providers.map(({ modelNames }) =>
            modelNames.length > 0
              ? `${modelNames.length} ${modelNames.length === 1 ? 'model' : 'models'}`
              : 'Lists its own models',
          ),
        );

        for (const [index, provider] of owner.providers.entries()) {
          const line = lines.nth(index);
          const details = line.locator('details');
          if ((await details.getAttribute('open')) === null) await line.locator('summary').click();
          await expect(details).toHaveAttribute('open', '');
          await expect(page.locator('#roster details[open]')).toHaveCount(1);
          await expect(line.locator('[data-part="billing"]')).toHaveText(provider.billing);
          await expect(line.locator('[data-part="default"]')).toHaveText(
            provider.defaultModel ? [provider.defaultModel] : [],
          );
          await expect(line.getByRole('button', { name: /^Copy command: agi / })).toBeVisible();
          if (provider.modelNames.length > 0) {
            await expect(
              line.getByRole('list', { name: `Models under ${provider.label}` }).locator('li'),
            ).toHaveText(provider.modelNames);
          }
          const words = await brokenWords(line);
          expect(words.read).toBeGreaterThan(provider.modelNames.length);
          expect(words.broken, `${provider.label} breaks a word across lines`).toEqual([]);
        }

        const sizes = await list.evaluate((root) => {
          const size = (selector: string) =>
            Math.min(
              ...[...root.querySelectorAll(selector)].map((node) =>
                Number.parseFloat(getComputedStyle(node).fontSize),
              ),
            );
          return {
            name: size('[data-part="name"]'),
            text: size('[data-part="kind"], [data-part="count"], [data-part="billing"]'),
            overflow: root.scrollWidth - root.clientWidth,
            left: root.getBoundingClientRect().left,
            right: root.getBoundingClientRect().right,
            page: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          };
        });
        expect(sizes.name).toBeGreaterThanOrEqual(NAME_MIN);
        expect(sizes.text).toBeGreaterThanOrEqual(TEXT_MIN);
        expect(sizes.overflow).toBeLessThanOrEqual(1);
        expect(sizes.left).toBeGreaterThanOrEqual(0);
        expect(sizes.right).toBeLessThanOrEqual(width);
        expect(sizes.page).toBeLessThanOrEqual(1);

        // A long list scrolls inside its line; laid out in full, every name in it can be read too.
        await page.addStyleTag({
          content: '[data-long]{max-block-size:none!important;overflow:visible!important}',
        });
        // The page's ground runs from one of these to the other, so the words are read on each.
        for (const ground of ['--s-mist', '--s-paper']) {
          await page.evaluate((token) => {
            const root = document.querySelector<HTMLElement>('[data-site="page"]');
            root?.style.setProperty('background', `var(${token})`, 'important');
          }, ground);
          const typography = await page.evaluate(scanPublicTypography, {
            pageType: 'marketing' as const,
            pathname: '/providers',
            scopeSelector: `ul[aria-label=${JSON.stringify(owner.label)}]`,
          });
          if (!typography.canvasColor) throw new Error('Provider contrast canvas is unresolved');
          const contrast = evaluatePublicTextContrast(typography.samples, typography.canvasColor);
          expect(contrast.findings).toEqual([]);
          expect(contrast.unmeasured).toEqual([]);
        }
        await info.attach(`providers-${owner.label}-${width}-${theme}.png`, {
          body: await page.screenshot({ fullPage: false }),
          contentType: 'image/png',
        });
      }
    } finally {
      await context.close();
    }
  });
}
