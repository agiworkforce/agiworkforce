import { test, expect, type Locator } from '@playwright/test';
import { signIn } from './qa-capability-harness';

const ROUTES = (
  process.env['QA_TARGET_ROUTES'] ?? '/chat,/chat/projects,/chat/library,/tasks,/agi-work'
)
  .split(',')
  .map((r) => r.trim())
  .filter(Boolean);

/**
 * WCAG 2.2 SC 2.5.8 Target Size (Minimum): 24x24 CSS px. The "Inline"
 * exception covers links sitting in a sentence, whose size is constrained by
 * the surrounding line-height - the composer disclaimer row is the only such
 * case here, so those are excluded rather than resized.
 */
/**
 * Both widths. A control that clears 24px in a 1920px layout can be squeezed
 * under it when the same layout reflows to a phone, and this ran at the
 * project's desktop viewport only - so the width where target size actually
 * gets tight was the one width never measured.
 */
const VIEWPORTS = [
  { name: 'desktop', width: 1440, height: 900 },
  { name: 'mobile', width: 390, height: 844 },
] as const;

test.describe('WCAG 2.2 target size', () => {
  test.setTimeout(15 * 60_000);
  test.use({ reducedMotion: 'reduce' } as never);

  for (const viewport of VIEWPORTS) {
    test(`every non-inline control is at least 24x24 at ${viewport.name} width`, async ({
      page,
    }) => {
      await signIn(page);
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      const offenders: string[] = [];

      for (const route of ROUTES) {
        await page
          .goto(route, { waitUntil: 'domcontentloaded', timeout: 45_000 })
          .catch(() => undefined);
        await page.waitForLoadState('networkidle', { timeout: 15_000 }).catch(() => undefined);
        await page.waitForTimeout(900);

        const small = await page.evaluate(() => {
          const out: { name: string; w: number; h: number }[] = [];
          for (const el of Array.from(
            document.querySelectorAll<HTMLElement>(
              'button, a[href], [role="button"], [role="tab"]',
            ),
          )) {
            const rect = el.getBoundingClientRect();
            if (rect.width === 0 || rect.height === 0) continue;
            if (rect.width >= 24 && rect.height >= 24) continue;
            // SC 2.5.8 "Inline": links sitting in a run of text, whose size is
            // constrained by the surrounding line-height. Marked at the source
            // rather than inferred, so a genuinely small button cannot slip
            // through by happening to sit next to some text.
            if (el.closest('[data-inline-link="true"]')) continue;
            const ownText = (el.textContent ?? '').trim();
            const name = (el.getAttribute('aria-label') || ownText)
              .replace(/\s+/g, ' ')
              .slice(0, 50);
            out.push({ name, w: Math.round(rect.width), h: Math.round(rect.height) });
          }
          return out;
        });

        for (const s of small) offenders.push(`${route} :: ${s.w}x${s.h} "${s.name}"`);
      }

      expect(
        offenders,
        `controls under 24x24 at ${viewport.name} (${viewport.width}px):\n${offenders.join('\n')}`,
      ).toEqual([]);
    });
  }
});

test.describe('coarse-pointer primary controls', () => {
  test.use({
    hasTouch: true,
    viewport: { width: 390, height: 844 },
  });

  test('composer and sidebar controls provide 44px touch targets', async ({ page }) => {
    await signIn(page);
    await page.goto('/chat', { waitUntil: 'domcontentloaded', timeout: 45_000 });
    await page.waitForLoadState('networkidle', { timeout: 15_000 }).catch(() => undefined);

    await page.getByRole('textbox', { name: 'Message input' }).fill('touch target probe');
    const composerControl = page.getByRole('button', { name: 'Send message', exact: true });
    await expect(composerControl).toBeVisible();
    const composerArea = await touchArea(composerControl);
    expect(composerArea.width).toBeGreaterThanOrEqual(44);
    expect(composerArea.height).toBeGreaterThanOrEqual(44);

    const modelControl = page.getByRole('button', { name: 'Change model' });
    await expect(modelControl).toBeVisible();
    expect((await touchArea(modelControl)).height).toBeGreaterThanOrEqual(44);

    await page.getByRole('button', { name: 'Open list' }).click();
    const drawer = page.getByTestId('chat-mobile-nav-drawer');
    const sidebarRow = drawer.locator('[data-sidebar-session-index]').first();
    await expect(
      sidebarRow,
      'no conversation in the sidebar, the account fixture this spec needs is gone',
    ).toBeVisible();
    const rowBox = await sidebarRow.getByRole('link').boundingBox();
    expect(rowBox?.height).toBeGreaterThanOrEqual(44);

    const sidebarAction = sidebarRow.getByRole('button', { name: /^More options for / });
    const sidebarBox = await sidebarAction.boundingBox();
    expect(sidebarBox?.width).toBeGreaterThanOrEqual(44);
    expect(sidebarBox?.height).toBeGreaterThanOrEqual(44);
  });
});

/** What answers a finger, with the invisible margin a small control has around it. */
function touchArea(control: Locator): Promise<{ width: number; height: number }> {
  return control.evaluate((element) => {
    const box = element.getBoundingClientRect();
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    const answers = (atX: number, atY: number) =>
      element.contains(document.elementFromPoint(atX, atY));
    const reach = (stepX: number, stepY: number) => {
      let distance = 0;
      while (distance < 200 && answers(x + stepX * (distance + 1), y + stepY * (distance + 1)))
        distance += 1;
      return distance;
    };
    return { width: reach(-1, 0) + reach(1, 0) + 1, height: reach(0, -1) + reach(0, 1) + 1 };
  });
}
