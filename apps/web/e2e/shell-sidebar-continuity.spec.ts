import { test, expect, type Page } from '@playwright/test';

import { signIn } from './qa-capability-harness';

/**
 * The rail is chrome, not page content: its list scrolls independently of the
 * page beside it, it never leaves the screen while another destination loads,
 * and its place and its folded state outlive a route change.
 *
 * A browser spec rather than a jsdom one for two reasons named in
 * .claude/rules/ui-colour-and-interaction.md. Computed overflow and element
 * identity across a client-side navigation need a real layout and a real
 * router, neither of which jsdom has. And the rail's own window-level
 * arrow-key handler competes with the composer for the same keys, which is
 * exactly the listener ordering jsdom does not reproduce.
 */

const DESKTOP_VIEWPORT = { width: 1440, height: 900 } as const;
const LOAD_TIMEOUT_MS = 20_000;
const SETTLE_MS = 700;
const RAIL_SELECTOR = 'nav[aria-label="Chat history"]';

async function openChat(page: Page): Promise<void> {
  await signIn(page);
  await page.goto('/chat', { waitUntil: 'domcontentloaded' }).catch(() => undefined);
  await page.waitForLoadState('networkidle', { timeout: LOAD_TIMEOUT_MS }).catch(() => undefined);
  await expect(page.getByRole('textbox').first()).toBeVisible({ timeout: LOAD_TIMEOUT_MS });
}

function railWidth(page: Page) {
  return page.evaluate(
    (selector) => document.querySelector(selector)?.getBoundingClientRect().width ?? Number.NaN,
    RAIL_SELECTOR,
  );
}

test.describe('app shell rail continuity', () => {
  test.setTimeout(5 * 60_000);
  test.use({ reducedMotion: 'reduce', viewport: DESKTOP_VIEWPORT } as never);

  test('the rail and the content column each own a scroll container', async ({ page }) => {
    await openChat(page);
    await page.goto('/chat/library', { waitUntil: 'domcontentloaded' });
    await expect(page.locator(RAIL_SELECTOR)).toBeVisible({ timeout: LOAD_TIMEOUT_MS });

    const regions = await page.evaluate((selector) => {
      const rail = document.querySelector(selector);
      const railRegion = rail?.querySelector<HTMLElement>('.overflow-y-auto') ?? null;
      const content = document.getElementById('main-content');
      const overflowOf = (element: HTMLElement | null) =>
        element ? getComputedStyle(element).overflowY : null;
      return {
        railOverflow: overflowOf(railRegion),
        contentOverflow: overflowOf(content),
        railInsideContent: Boolean(content && railRegion && content.contains(railRegion)),
        contentInsideRail: Boolean(rail && content && rail.contains(content)),
      };
    }, RAIL_SELECTOR);

    expect(['auto', 'scroll']).toContain(regions.railOverflow);
    expect(['auto', 'scroll']).toContain(regions.contentOverflow);
    expect(regions.railInsideContent).toBe(false);
    expect(regions.contentInsideRail).toBe(false);
  });

  test('the rail stays on the screen while another destination loads', async ({ page }) => {
    await openChat(page);

    await page.evaluate((selector) => {
      const widths = ((window as unknown as { railWidths: number[] }).railWidths = [] as number[]);
      const look = () => {
        widths.push(document.querySelector(selector)?.getBoundingClientRect().width ?? 0);
        requestAnimationFrame(look);
      };
      look();
    }, RAIL_SELECTOR);

    await page.getByRole('button', { name: 'Library' }).first().click();
    await page.waitForURL(/\/chat\/library/, { timeout: LOAD_TIMEOUT_MS });
    await page.waitForTimeout(SETTLE_MS);

    const widths = await page.evaluate(() => [
      ...new Set((window as unknown as { railWidths: number[] }).railWidths),
    ]);
    expect(widths, 'the list left the screen or changed its width').toHaveLength(1);
    expect(widths[0]).toBeGreaterThan(0);
  });

  test('the folded rail stays folded across a route change', async ({ page }) => {
    await openChat(page);

    const expanded = await railWidth(page);
    await page.getByRole('button', { name: 'Close list' }).click();
    await page.waitForTimeout(SETTLE_MS);

    const folded = await railWidth(page);
    expect(expanded).toBeGreaterThan(0);
    expect(folded).toBe(0);

    await page.goto('/chat/library', { waitUntil: 'domcontentloaded' }).catch(() => undefined);
    await page.waitForLoadState('networkidle', { timeout: LOAD_TIMEOUT_MS }).catch(() => undefined);
    await page.waitForTimeout(SETTLE_MS);

    expect(await railWidth(page)).toBe(folded);
    await expect(page.getByRole('button', { name: 'Open list' })).toBeVisible();
  });

  test('the rail list handler never takes an arrow key from the composer', async ({ page }) => {
    await openChat(page);

    const composer = page.getByRole('textbox').first();
    await composer.click();
    await composer.fill('first line');
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('ArrowDown');
    await page.waitForTimeout(SETTLE_MS);

    const focus = await page.evaluate(() => {
      const active = document.activeElement as HTMLElement | null;
      return {
        editable: Boolean(
          active &&
          (active.tagName === 'TEXTAREA' || active.tagName === 'INPUT' || active.isContentEditable),
        ),
        insideRail: Boolean(active?.closest('[data-sidebar-session-index]')),
      };
    });

    expect(focus.editable).toBe(true);
    expect(focus.insideRail).toBe(false);
    await expect(composer).toHaveValue('first line');
  });
});
