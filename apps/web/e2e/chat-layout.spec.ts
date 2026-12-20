import { test, expect } from '@playwright/test';
import { getModelReasoning } from '@agiworkforce/types';

import { signIn } from './qa-capability-harness';
import { settleConsent } from './lib/settle-consent';

test.describe('chat surface layout', () => {
  test.beforeEach(async ({ page }) => {
    await signIn(page);
  });

  test('the composer and the message column share one set of edges', async ({ page }) => {
    await page.goto('/chat');
    const composer = page.getByRole('textbox').first();
    await expect(composer).toBeVisible({ timeout: 20000 });

    const probe = 'Layout probe: do the message column and the composer line up?';
    await composer.fill(probe);
    await composer.press('Enter');
    await expect(page.locator('.message-inner').first()).toBeVisible({ timeout: 30000 });

    const edges = {
      composer: await composer.evaluate((el: HTMLElement) => {
        const column = el.closest('.max-w-3xl') as HTMLElement | null;
        return column
          ? {
              left: Math.round(column.getBoundingClientRect().left),
              right: Math.round(column.getBoundingClientRect().right),
            }
          : null;
      }),
      message: await page
        .locator('.message-inner')
        .first()
        .evaluate((el: HTMLElement) => ({
          left: Math.round(el.getBoundingClientRect().left),
          right: Math.round(el.getBoundingClientRect().right),
        })),
    };

    expect(edges.composer).not.toBeNull();
    expect(edges.message).not.toBeNull();
    expect(Math.abs(edges.composer!.left - edges.message!.left)).toBeLessThanOrEqual(1);
    expect(Math.abs(edges.composer!.right - edges.message!.right)).toBeLessThanOrEqual(1);
  });

  // The rows sit directly on the composer block: the composer card and the notices attached above
  // it (usage, model, autonomy, study). The active list and anything else on the home go above the
  // rows, and a notice that lands after load must not move them.
  test('the empty home shows three starters as rows above the composer on a phone', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    // A server compiling /api/usage for the first time answers later than the rows wait for it, so
    // the measured load below would time a cold compile, not the product.
    expect((await page.request.get('/api/usage')).ok()).toBe(true);
    const usageRead = page.waitForResponse(
      (response) => new URL(response.url()).pathname === '/api/usage',
      { timeout: 30000 },
    );
    await page.goto('/chat');
    const list = page.getByRole('list', { name: 'Suggestions' });
    await expect(list).toBeVisible({ timeout: 20000 });
    const rows = list.getByRole('button');
    await expect(rows).toHaveCount(3);
    const firstTop = await list.evaluate((el) => Math.round(el.getBoundingClientRect().top));
    await usageRead;
    await page.waitForLoadState('networkidle').catch(() => undefined);

    const readStack = () =>
      page.evaluate(() => {
        const list = document.querySelector('ul[aria-label="Suggestions"]');
        const block = list?.parentElement?.nextElementSibling;
        const composer = document.querySelector('#chat-composer');
        const active = document.querySelector('[data-testid^="home-active-tasks"]');
        return {
          listTop: Math.round(list?.getBoundingClientRect().top ?? NaN),
          listBottom: list?.getBoundingClientRect().bottom ?? NaN,
          blockTop: block?.getBoundingClientRect().top ?? NaN,
          composerTop: composer?.getBoundingClientRect().top ?? NaN,
          blockHoldsComposer: Boolean(
            composer &&
            block &&
            (block.contains(composer) ||
              block.compareDocumentPosition(composer) & Node.DOCUMENT_POSITION_FOLLOWING),
          ),
          activeBottom: active ? active.getBoundingClientRect().bottom : null,
        };
      });
    let previous = '';
    let steadyReadings = 0;
    await expect
      .poll(
        async () => {
          const reading = JSON.stringify(await readStack());
          steadyReadings = reading === previous ? steadyReadings + 1 : 0;
          previous = reading;
          return steadyReadings;
        },
        { intervals: [500], timeout: 15000 },
      )
      .toBeGreaterThanOrEqual(2);

    const stack = await readStack();
    const geometry = await page.evaluate(() => {
      const list = document.querySelector('ul[aria-label="Suggestions"]');
      const rows = Array.from(list?.querySelectorAll('button') ?? []).map((row) =>
        row.getBoundingClientRect(),
      );
      return {
        rowHeights: rows.map((row) => Math.round(row.height)),
        rowTops: rows.map((row) => Math.round(row.top)),
        pageOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      };
    });
    for (const height of geometry.rowHeights) expect(height).toBeGreaterThanOrEqual(44);
    expect(geometry.rowTops).toEqual([...geometry.rowTops].sort((a, b) => a - b));
    expect(stack.blockHoldsComposer).toBe(true);
    expect(stack.composerTop).toBeGreaterThanOrEqual(stack.blockTop);
    expect(stack.blockTop - stack.listBottom).toBeGreaterThanOrEqual(0);
    expect(stack.blockTop - stack.listBottom).toBeLessThanOrEqual(24);
    if (stack.activeBottom !== null) {
      expect(stack.activeBottom).toBeLessThanOrEqual(stack.listTop);
    }
    expect(Math.abs(stack.listTop - firstTop)).toBeLessThanOrEqual(1);
    await expect(page.locator('#chat-composer')).toBeInViewport();
    expect(geometry.pageOverflow).toBeLessThanOrEqual(0);
  });

  test('the empty home shows three centred pills under the composer on a wide screen', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/chat');
    const list = page.getByRole('list', { name: 'Suggestions' });
    await expect(list).toBeVisible({ timeout: 20000 });
    await expect(list.getByRole('button')).toHaveCount(3);

    const geometry = await page.evaluate(() => {
      const list = document.querySelector('ul[aria-label="Suggestions"]');
      const composer = document.querySelector('#chat-composer');
      const buttons = Array.from(list?.querySelectorAll('button') ?? []).map((button) =>
        button.getBoundingClientRect(),
      );
      const left = Math.min(...buttons.map((box) => box.left));
      const right = Math.max(...buttons.map((box) => box.right));
      const card = composer?.getBoundingClientRect();
      return {
        listTop: list?.getBoundingClientRect().top ?? NaN,
        composerBottom: card?.bottom ?? NaN,
        pillHeights: buttons.map((box) => Math.round(box.height)),
        centreOffset: Math.abs((left + right) / 2 - ((card?.left ?? 0) + (card?.right ?? 0)) / 2),
      };
    });
    expect(geometry.listTop).toBeGreaterThanOrEqual(geometry.composerBottom);
    for (const height of geometry.pillHeights) expect(height).toBeGreaterThanOrEqual(36);
    expect(geometry.centreOffset).toBeLessThanOrEqual(2);
  });

  test('starters disappear while there is a draft and a prompt starter sends nothing', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/chat');
    const list = page.getByRole('list', { name: 'Suggestions' });
    await expect(list).toBeVisible({ timeout: 20000 });

    await list.getByRole('button', { name: 'Help me write' }).click();
    const composer = page.getByRole('textbox', { name: /message input/i });
    await expect(composer).toHaveValue('Help me write ');
    await expect(composer).toBeFocused();
    await expect(list).toBeHidden();

    await composer.fill('');
    await expect(list).toBeVisible();
    await list.getByRole('button', { name: 'Help me write' }).click();
    await expect(composer).toHaveValue('Help me write ');
  });

  // Expanding "All models" made the popover taller than the space above its
  // trigger, and it rendered 45px above the viewport with the search field
  // half cut off and no way to scroll it back.
  test('the model picker stays inside the viewport when its roster expands', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 600 });
    await page.goto('/chat');
    await page.getByRole('button', { name: 'Change model' }).click();
    const allModels = page.getByRole('button', { name: /All models/ });
    if (await allModels.count()) await allModels.first().click();

    const box = await page.evaluate(() => {
      const content = document.querySelector('[data-radix-popper-content-wrapper]')
        ?.firstElementChild as HTMLElement | undefined;
      if (!content) return null;
      const r = content.getBoundingClientRect();
      return { top: Math.round(r.top), bottom: Math.round(r.bottom), viewport: window.innerHeight };
    });

    expect(box).not.toBeNull();
    expect(box!.top).toBeGreaterThanOrEqual(0);
    expect(box!.bottom).toBeLessThanOrEqual(box!.viewport);
    await expect(page.getByRole('textbox', { name: 'Search models' })).toBeInViewport();
  });

  test('phone composer keeps model and reasoning controls separate', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto('/chat');
    await expect(page.getByRole('textbox').first()).toBeVisible({ timeout: 20000 });
    await settleConsent(page);

    const catalogueResponse = await page.request.get('/api/models/catalogue');
    expect(catalogueResponse.ok()).toBe(true);
    const catalogue = (await catalogueResponse.json()) as {
      models: {
        id: string;
        displayName: string;
        admitted: boolean;
        availability: string;
        temporarilyUnavailable: boolean;
        requiresEnvironment: string | null;
      }[];
    };
    const candidate = catalogue.models.find((entry) => {
      const reasoning = getModelReasoning(entry.id);
      return (
        entry.admitted &&
        entry.availability === 'live' &&
        !entry.temporarilyUnavailable &&
        !entry.requiresEnvironment &&
        reasoning.capable &&
        reasoning.control !== 'none' &&
        (reasoning.supportedEfforts?.length ?? 0) > 0
      );
    });
    expect(candidate, 'the QA plan has no selectable reasoning model').toBeDefined();

    const model = page.getByRole('button', { name: 'Change model' });
    const reasoning = page.getByRole('button', { name: /^Reasoning effort:/ });
    await expect(model).toBeVisible();
    await model.click();
    await page.getByRole('button', { name: /All models/ }).click();
    await page.getByRole('textbox', { name: 'Search models' }).fill(candidate!.displayName);
    await page.getByRole('option', { name: candidate!.displayName, exact: true }).click();
    await expect(reasoning).toBeVisible();

    const modelBox = await model.boundingBox();
    const reasoningBox = await reasoning.boundingBox();
    expect(modelBox).not.toBeNull();
    expect(reasoningBox).not.toBeNull();
    expect(modelBox!.x + modelBox!.width).toBeLessThanOrEqual(reasoningBox!.x);
    expect(reasoningBox!.x + reasoningBox!.width).toBeLessThanOrEqual(360);
  });

  test('the sidebar conversation list stays usable on a short viewport', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 600 });
    await page.goto('/chat');
    await expect(page.getByRole('textbox').first()).toBeVisible({ timeout: 20000 });

    const scroller = await page.evaluate(() => {
      const el = [...document.querySelectorAll('div')].find(
        (n) =>
          n.className.includes('overflow-y-auto') &&
          n.getBoundingClientRect().width < 300 &&
          n.getBoundingClientRect().width > 100,
      );
      if (!el) return null;
      return {
        height: Math.round(el.getBoundingClientRect().height),
        scrollHeight: el.scrollHeight,
      };
    });

    expect(scroller).not.toBeNull();
    expect(scroller!.height).toBeGreaterThan(120);
  });
});
