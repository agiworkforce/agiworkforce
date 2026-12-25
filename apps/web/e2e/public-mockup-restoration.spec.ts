import { expect, test, type Locator, type Page } from '@playwright/test';

const routes = [
  '/vscode-extension',
  '/features/agents',
  '/features/artifacts',
  '/features/deep-research',
  '/features/memory',
  '/features/projects',
  '/features/ai-chat',
  '/features/images',
  '/features/video',
  '/features/voice',
] as const;

/** A frame wider than this shows the design as drawn; a narrower one is laid out again. */
const RELAID_BELOW_PX = 832;
const RATIO_TOLERANCE = 0.01;
const SETTLE_TIMEOUT_MS = 5000;

/** A frame that waits behind a tab is opened by its own tab, the way a visitor opens it. */
async function openFrame(page: Page, frame: Locator) {
  if (await frame.isVisible()) return;
  const panel = await frame.evaluate((element) => {
    const owner = element.closest('[role="tabpanel"][hidden]');
    return owner?.id ?? null;
  });
  expect(panel, 'A hidden preview must wait behind a tab').not.toBeNull();
  await page.locator(`[role="tab"][aria-controls="${panel}"]`).click();
  await expect(frame).toBeVisible();
}

/** What a frame cuts off, prints on top of itself, or draws too small to read. */
function readWindow(frame: Locator) {
  return frame.evaluate((element) => {
    const drawn = element.querySelector('.agi-app-window')!;
    const layout = getComputedStyle(drawn);
    const nameOf = (node: Element) => node.getAttribute('class') ?? node.localName;
    const cut: { part: string; by: string; sideways: number; down: number }[] = [];
    for (const part of drawn.querySelectorAll('*')) {
      if (part instanceof SVGElement && part.localName !== 'svg') continue;
      // A recording's trace runs on past the end of its field.
      if (part.closest('.agi-voice-wave')) continue;
      const style = getComputedStyle(part);
      const box = part.getBoundingClientRect();
      if (style.visibility !== 'visible' || box.width < 1 || box.height < 1) continue;
      for (
        let owner = part.parentElement;
        owner && owner !== element;
        owner = owner.parentElement
      ) {
        const clip = getComputedStyle(owner);
        if (clip.overflowX === 'visible' && clip.overflowY === 'visible') continue;
        const edge = owner.getBoundingClientRect();
        const sideways = Math.max(box.right - edge.right, edge.left - box.left);
        const down = Math.max(box.bottom - edge.bottom, edge.top - box.top);
        const shortened = clip.textOverflow === 'ellipsis';
        if (down > 1 || (sideways > 1 && !shortened))
          cut.push({ part: nameOf(part), by: nameOf(owner), sideways, down });
        break;
      }
    }
    // Under an open dialog the page behind it is meant to be covered.
    const front = drawn.querySelector('.agi-scene-dialog, .agi-scene-settings-dialog') ?? drawn;
    const lines: { text: string; node: Text; box: DOMRect }[] = [];
    const walker = document.createTreeWalker(front, NodeFilter.SHOW_TEXT);
    let smallestText = Number.POSITIVE_INFINITY;
    while (walker.nextNode()) {
      const node = walker.currentNode as Text;
      const owner = node.parentElement;
      if (!owner || !node.data.trim()) continue;
      const style = getComputedStyle(owner);
      if (style.visibility !== 'visible') continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      const boxes = [...range.getClientRects()].filter((box) => box.width > 1 && box.height > 1);
      if (boxes.length) smallestText = Math.min(smallestText, Number.parseFloat(style.fontSize));
      lines.push(...boxes.map((box) => ({ text: node.data.trim(), node, box })));
    }
    // An open menu lies over the page on a surface of its own; text over text has none between.
    const onOwnSurface = (line: { node: Text }, other: { node: Text }) => {
      for (
        let owner = line.node.parentElement;
        owner && !owner.contains(other.node);
        owner = owner.parentElement
      ) {
        const style = getComputedStyle(owner);
        // A computed colour names its alpha only when it is below one.
        const opaque = !/^rgba\(|\//u.test(style.backgroundColor);
        if (style.position === 'absolute' && opaque) return true;
      }
      return false;
    };
    const printedOver = lines.flatMap((line, index) =>
      lines.slice(index + 1).flatMap((other) => {
        if (other.node === line.node) return [];
        const across =
          Math.min(line.box.right, other.box.right) - Math.max(line.box.left, other.box.left);
        const down =
          Math.min(line.box.bottom, other.box.bottom) - Math.max(line.box.top, other.box.top);
        const shorter = Math.min(line.box.height, other.box.height);
        return across > 1 &&
          down > shorter / 3 &&
          !onOwnSurface(line, other) &&
          !onOwnSurface(other, line)
          ? [`${line.text} / ${other.text}`]
          : [];
      }),
    );
    return {
      layoutWidth: Number.parseFloat(layout.getPropertyValue('--app-w')),
      layoutHeight: Number.parseFloat(layout.getPropertyValue('--app-h')),
      cut,
      printedOver,
      smallestText,
    };
  });
}

for (const profile of [
  { width: 320, theme: 'light', smallestTextPx: 7.5 },
  { width: 1440, theme: 'dark', smallestTextPx: 11 },
  { width: 1440, theme: 'light', smallestTextPx: 11 },
  { width: 390, theme: 'dark', smallestTextPx: 9 },
] as const) {
  test.describe(`restored illustrations at ${profile.width}px in ${profile.theme}`, () => {
    test.use({ viewport: { width: profile.width, height: 1000 }, colorScheme: profile.theme });
    for (const route of routes) {
      test(`${route} keeps contained previews whole and readable`, async ({ page }, info) => {
        await page.addInitScript((theme) => localStorage.setItem('theme', theme), profile.theme);
        expect((await page.goto(route))?.status()).toBe(200);
        await page.evaluate(() => document.fonts.ready);
        const frames = page.locator('main figure.agi-dev[data-geometry]');
        await expect(frames.filter({ visible: true }).first()).toBeVisible();
        const measurements = [];
        for (const element of await frames.all()) {
          await openFrame(page, element);
          await element.scrollIntoViewIfNeeded();
          const frame = await element.evaluate((root) => {
            const box = root.getBoundingClientRect();
            return {
              label: root.getAttribute('aria-label'),
              left: box.left,
              right: box.right,
              width: box.width,
              viewport: innerWidth,
              mask: getComputedStyle(root).maskImage,
              scaledPreview: root.classList.contains('agi-app'),
              height: box.height,
              geometry: root.getAttribute('data-geometry'),
            };
          });
          const where = frame.label ?? route;
          expect(frame.width, where).toBeGreaterThan(0);
          expect(frame.left, where).toBeGreaterThanOrEqual(0);
          expect(frame.right, where).toBeLessThanOrEqual(frame.viewport);
          expect(frame.scaledPreview, where).toBe(true);
          const [designWidth, designHeight] = (frame.geometry ?? '').split('x').map(Number);
          expect(designWidth, where).toBeGreaterThan(0);
          expect(designHeight, where).toBeGreaterThan(0);
          const drawn = await readWindow(element);
          measurements.push({ ...frame, ...drawn });
          const relaid = frame.width <= RELAID_BELOW_PX;
          if (relaid) expect(drawn.layoutWidth, where).toBeLessThan(designWidth!);
          const shape = relaid
            ? drawn.layoutWidth / drawn.layoutHeight
            : designWidth! / designHeight!;
          expect(Math.abs(frame.width / frame.height - shape), where).toBeLessThan(RATIO_TOLERANCE);
          expect(frame.mask, where).toBe('none');
          // A scene acts once as it comes into view; the promise is about where it comes to rest.
          await expect(async () => {
            const rest = await readWindow(element);
            expect(rest.cut, `${where}: cut off`).toEqual([]);
            expect(rest.printedOver, `${where}: printed over`).toEqual([]);
            expect(rest.smallestText, where).toBeGreaterThanOrEqual(profile.smallestTextPx);
          }).toPass({ timeout: SETTLE_TIMEOUT_MS });
        }
        const composerOverflow = await page
          .locator('main .agi-app-composer')
          .evaluateAll((composers) =>
            composers.flatMap((composer) => {
              const parent = composer.getBoundingClientRect();
              const send = composer.querySelector('.agi-app-send');
              const style = getComputedStyle(composer);
              const scale = parent.width / (composer as HTMLElement).offsetWidth;
              const rightInset =
                (Number.parseFloat(style.paddingRight) +
                  Number.parseFloat(style.borderRightWidth)) *
                scale;
              const sendOffset = send
                ? Math.abs(send.getBoundingClientRect().right - (parent.right - rightInset))
                : 0;
              const controls = composer.querySelectorAll(
                '.agi-app-composer-modes > *, .agi-app-composer-controls > *',
              );
              const overflow = [...controls].flatMap((control) => {
                if (!control.getClientRects().length) return [];
                const box = control.getBoundingClientRect();
                return box.left < parent.left - 1 ||
                  box.right > parent.right + 1 ||
                  box.top < parent.top - 1 ||
                  box.bottom > parent.bottom + 1
                  ? [
                      {
                        preview: composer.closest('figure')?.getAttribute('aria-label'),
                        text: control.textContent,
                      },
                    ]
                  : [];
              });
              return sendOffset > 1
                ? [
                    ...overflow,
                    {
                      preview: composer.closest('figure')?.getAttribute('aria-label'),
                      text: 'The send control is detached from the right edge',
                    },
                  ]
                : overflow;
            }),
          );
        expect(composerOverflow).toEqual([]);
        expect(
          await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
        ).toBeLessThanOrEqual(0);
        await info.attach('geometry', {
          body: JSON.stringify(measurements, null, 2),
          contentType: 'application/json',
        });
        const shown = frames.filter({ visible: true }).first();
        await shown.scrollIntoViewIfNeeded();
        await expect
          .poll(() =>
            shown.evaluate((element) => {
              const unfinished = [];
              for (
                let ancestor: Element | null = element;
                ancestor;
                ancestor = ancestor.parentElement
              ) {
                if (Number(getComputedStyle(ancestor).opacity) < 1)
                  unfinished.push(ancestor.className);
              }
              return unfinished;
            }),
          )
          .toEqual([]);
        const capture = info.outputPath('restored-preview.png');
        await page.screenshot({ path: capture });
        await info.attach('restored preview', { path: capture, contentType: 'image/png' });
      });
    }
  });
}
