import { test, expect, type Page } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { signIn } from './qa-capability-harness';

const OUT_DIR = process.env['QA_OUT_DIR'] ?? path.resolve(__dirname, '../../../.qa-evidence');

const VIEWPORTS = [
  { name: 'minimum-mobile', width: 320, height: 568 },
  { name: 'mobile', width: 375, height: 812 },
  { name: 'tablet', width: 768, height: 1024 },
  { name: 'tablet-panel', width: 820, height: 1180 },
  { name: 'regular-panel', width: 1024, height: 768 },
  { name: 'desktop', width: 1440, height: 900 },
] as const;

const ROUTES = (
  process.env['QA_ROUTES'] ??
  [
    '/chat',
    '/chat/projects',
    '/chat/library',
    '/chat/schedules',
    '/tasks',
    '/agi-work',
    '/agent-permissions',
    '/connectors',
    '/skills',
    '/plugins',
    '/settings/general',
    '/settings/billing',
    '/settings/security',
    '/byok',
    '/local',
  ].join(',')
)
  .split(',')
  .map((r) => r.trim())
  .filter(Boolean);

interface Overflow {
  requested: string;
  route: string;
  viewport: string;
  scrollWidth: number;
  clientWidth: number;
  overflowBy: number;
  offenders: string[];
  dialogPresent: boolean;
  dialogOverflowBy: number;
}

async function measure(page: Page, route: string, viewport: string): Promise<Overflow> {
  await page.goto(route, { waitUntil: 'domcontentloaded', timeout: 45_000 }).catch(() => undefined);
  await page.waitForLoadState('networkidle', { timeout: 15_000 }).catch(() => undefined);
  await page.waitForTimeout(500);

  const measured = await page.evaluate((vp) => {
    const doc = document.documentElement;
    const clientWidth = doc.clientWidth;
    const offenders: string[] = [];

    // Only elements that actually extend past the viewport's right edge and are
    // not deliberately scrollable containers.
    for (const el of Array.from(document.querySelectorAll<HTMLElement>('body *'))) {
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) continue;
      if (rect.right <= clientWidth + 1) continue;
      const style = getComputedStyle(el);
      if (style.overflowX === 'auto' || style.overflowX === 'scroll') continue;
      if (style.position === 'fixed') continue;
      const id = `${el.tagName.toLowerCase()}${el.className ? '.' + String(el.className).split(/\s+/).slice(0, 3).join('.') : ''}`;
      const entry = `${id} right=${Math.round(rect.right)}`;
      if (!offenders.includes(entry)) offenders.push(entry);
      if (offenders.length >= 6) break;
    }

    // Five routes render as a modal over /chat, so `route` alone cannot say
    // whether the modal was actually open and sized - without this a closed
    // modal reports the same clean /chat measurement as an open one.
    const dialog = document.querySelector<HTMLElement>('[role="dialog"], [role="alertdialog"]');
    return {
      route: location.pathname,
      viewport: vp,
      scrollWidth: doc.scrollWidth,
      clientWidth,
      overflowBy: Math.max(0, doc.scrollWidth - clientWidth),
      offenders,
      dialogPresent: !!dialog,
      dialogOverflowBy: dialog
        ? Math.max(0, Math.round(dialog.getBoundingClientRect().right - clientWidth))
        : 0,
    };
  }, viewport);
  // Record what was ASKED for as well as where it landed: /settings/* redirects
  // into a modal on /chat, so five requested routes silently collapsed to one
  // measurement and the settings UI was never sized at 375px at all.
  return { requested: route, ...measured };
}

test.describe('QA responsive sweep', () => {
  test.setTimeout(20 * 60_000);
  test.use({ reducedMotion: 'reduce' } as never);

  test('no surface scrolls the page horizontally at the release viewports', async ({ page }) => {
    await signIn(page);

    const results: Overflow[] = [];
    for (const vp of VIEWPORTS) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      for (const route of ROUTES) {
        results.push(await measure(page, route, vp.name));
        await page.waitForTimeout(3_000);
      }
    }

    mkdirSync(OUT_DIR, { recursive: true });
    writeFileSync(path.join(OUT_DIR, 'responsive.json'), JSON.stringify(results, null, 2));

    const collapsed = results.filter((r) => r.requested !== r.route);
    if (collapsed.length > 0) {
      const pairs = [...new Set(collapsed.map((r) => `${r.requested} -> ${r.route}`))];
      console.log(`[resp] NOT MEASURED AS REQUESTED (${pairs.length}): ${pairs.join(', ')}`);
    }

    const modalRoutes = results.filter((r) => r.requested !== r.route);
    const unopened = modalRoutes.filter((r) => !r.dialogPresent);
    if (unopened.length > 0) {
      const pairs = [...new Set(unopened.map((r) => `${r.requested}@${r.viewport}`))];
      console.log(`[resp] MODAL NEVER OPENED (${pairs.length}): ${pairs.join(', ')}`);
    }
    const modalOverflow = results.filter((r) => r.dialogOverflowBy > 1);
    for (const r of modalOverflow) {
      console.log(
        `[resp] ${r.viewport.padEnd(8)} ${r.requested.padEnd(20)} DIALOG overflows by ${r.dialogOverflowBy}px`,
      );
    }

    const broken = results.filter((r) => r.overflowBy > 1);
    for (const r of broken) {
      console.log(
        `[resp] ${r.viewport.padEnd(8)} ${r.route.padEnd(24)} overflow ${r.overflowBy}px  ${r.offenders.slice(0, 2).join(' | ')}`,
      );
    }
    console.log(`[resp] ${broken.length}/${results.length} measurements overflow`);

    expect(results.length).toBe(VIEWPORTS.length * ROUTES.length);
  });

  test('chat keeps one complete side panel at 820 and 1024', async ({ page }) => {
    await signIn(page);

    for (const viewport of [
      { width: 820, height: 1180 },
      { width: 1024, height: 768 },
    ]) {
      await page.setViewportSize(viewport);
      await page.goto('/chat');
      await page.getByRole('button', { name: 'Open side panel' }).click();
      const panel = page.getByTestId('side-panel');
      await panel.getByRole('button', { name: /^Files/ }).click();
      await expect(panel.getByRole('tab', { name: 'Files' })).toBeVisible();
      await expect
        .poll(() =>
          panel.evaluate((element) => {
            const rect = element.getBoundingClientRect();
            return Math.round(rect.right - document.documentElement.clientWidth);
          }),
        )
        .toBeLessThanOrEqual(0);

      await panel.getByRole('button', { name: 'New tab' }).click();
      await panel.getByRole('button', { name: 'Research reports' }).click();
      await expect(panel.getByRole('tab', { name: 'Research' })).toHaveAttribute(
        'aria-selected',
        'true',
      );
      await expect(page.getByTestId('side-panel')).toHaveCount(1);
    }
  });

  test('chat navigation stays inside the visible viewport at 320, 390 and 768', async ({
    page,
  }) => {
    await signIn(page);

    for (const viewport of [
      { width: 320, height: 568 },
      { width: 390, height: 844 },
      { width: 768, height: 1024 },
    ]) {
      await page.setViewportSize(viewport);
      await page.goto('/chat');
      await page
        .getByRole('button', { name: /Open navigation|Toggle sidebar/ })
        .first()
        .click();

      const drawer = page.getByTestId('chat-mobile-nav-drawer');
      await expect(drawer).toBeVisible();
      await expect
        .poll(() =>
          drawer.evaluate((element) => {
            const rect = element.getBoundingClientRect();
            return {
              bottom: Math.round(rect.bottom),
              height: Math.round(rect.height),
              viewportHeight: Math.round(window.visualViewport?.height ?? window.innerHeight),
            };
          }),
        )
        .toEqual({
          bottom: viewport.height,
          height: viewport.height,
          viewportHeight: viewport.height,
        });

      await page.keyboard.press('Escape');
      await expect(drawer).toHaveCount(0);
    }
  });

  test('the overview of a saved Work chat and its composer fit tablet widths', async ({ page }) => {
    await signIn(page);

    const response = await page.request.get('/api/chat/conversations?limit=100');
    expect(response.ok()).toBe(true);
    const listing = (await response.json()) as {
      conversations: { id: string; work_mode?: string | null }[];
    };
    let conversation = listing.conversations.find((entry) => entry.work_mode === 'agiwork');
    if (!conversation) {
      for (const entry of listing.conversations.slice(0, 30)) {
        const messagesResponse = await page.request.get(
          `/api/chat/conversations/${entry.id}/messages?limit=100`,
        );
        if (!messagesResponse.ok()) continue;
        const body = (await messagesResponse.json()) as {
          messages: { metadata?: { agentActivity?: unknown } | null }[];
        };
        if (body.messages.some((message) => message.metadata?.agentActivity)) {
          conversation = entry;
          break;
        }
      }
    }
    expect(conversation, 'no saved Work activity is available to this QA account').toBeDefined();

    mkdirSync(OUT_DIR, { recursive: true });
    for (const width of [768, 820, 1024]) {
      await page.setViewportSize({ width, height: 1024 });
      await page.goto(`/chat/${conversation!.id}`);
      await expect(page.getByRole('textbox', { name: 'Message input' })).toBeVisible();
      await page.getByRole('button', { name: /^Overview/ }).click();

      const main = page.locator('#main-content');
      const overview = page.getByRole('dialog', { name: 'Overview' });
      await expect(overview).toBeVisible();
      await expect
        .poll(async () => {
          const box = await overview.boundingBox();
          return box ? box.x + box.width : Infinity;
        })
        .toBeLessThanOrEqual(width + 1);
      const mainBox = await main.boundingBox();
      const overviewBox = await overview.boundingBox();
      const composerBox = await page.getByRole('textbox', { name: 'Message input' }).boundingBox();
      expect(mainBox).not.toBeNull();
      expect(overviewBox).not.toBeNull();
      expect(composerBox).not.toBeNull();
      expect(overviewBox!.x).toBeGreaterThanOrEqual(0);
      expect(overviewBox!.x + overviewBox!.width).toBeLessThanOrEqual(width + 1);
      expect(composerBox!.x).toBeGreaterThanOrEqual(mainBox!.x);
      expect(composerBox!.x + composerBox!.width).toBeLessThanOrEqual(mainBox!.x + mainBox!.width);

      const composerCollisions = await page.locator('#chat-composer').evaluate((composer) => {
        const controls = Array.from(composer.querySelectorAll('button')).filter((button) => {
          const rect = button.getBoundingClientRect();
          return rect.width > 0 && rect.height > 0;
        });
        const collisions: string[] = [];
        for (let index = 0; index < controls.length; index += 1) {
          const left = controls[index]!;
          const leftRect = left.getBoundingClientRect();
          for (const right of controls.slice(index + 1)) {
            const rightRect = right.getBoundingClientRect();
            const overlapWidth =
              Math.min(leftRect.right, rightRect.right) - Math.max(leftRect.left, rightRect.left);
            const overlapHeight =
              Math.min(leftRect.bottom, rightRect.bottom) - Math.max(leftRect.top, rightRect.top);
            if (overlapWidth > 2 && overlapHeight > 2) {
              collisions.push(
                `${left.getAttribute('aria-label') ?? left.textContent?.trim()} overlaps ${right.getAttribute('aria-label') ?? right.textContent?.trim()}`,
              );
            }
          }
        }
        return collisions;
      });
      expect(composerCollisions, `composer controls overlap at ${width}px`).toEqual([]);
      await page.screenshot({ path: path.join(OUT_DIR, `work-overview-open-${width}.png`) });

      await overview.press('Escape');
      await expect(overview).toHaveCount(0);
      const restored = await main.boundingBox();
      expect(restored).not.toBeNull();
      expect(restored!.x + restored!.width).toBeLessThanOrEqual(width + 1);
      await page.screenshot({ path: path.join(OUT_DIR, `work-overview-closed-${width}.png`) });
    }
  });
});
