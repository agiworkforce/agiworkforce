import { expect, test } from '@playwright/test';

/** The two pages that open on a form: a heading that says what it is for, then the form itself. */

const TITLE_MIN_WEIGHT = 600;
const LEDE_MIN_PX = 17;
const LEDE_MAX_PX = 21;
const LABEL_MIN_PX = 13;

const VIEWPORTS = [
  { name: '1180x757', width: 1180, height: 757, title: { min: 48, max: 66 } },
  { name: '390x844', width: 390, height: 844, title: { min: 36, max: 48 } },
] as const;

const PAGES = [
  { route: '/beta', submit: 'Apply to test' },
  { route: '/waitlist', submit: 'Discuss Enterprise access' },
] as const;

for (const viewport of VIEWPORTS) {
  test.describe(`public page header at ${viewport.name}`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } });

    for (const { route, submit } of PAGES) {
      test(`${route} opens on a visible heading, its lead and its form`, async ({ page }) => {
        const response = await page.goto(route, { waitUntil: 'load' });
        expect(response?.status(), `${route} must be served`).toBe(200);
        await page.evaluate(() => document.fonts.ready);

        const header = page.locator('main > section').first();
        const title = header.getByRole('heading', { level: 1 });
        await expect(title).toBeInViewport();
        await expect(title).not.toHaveClass(/sr-only/u);
        await expect(header.getByRole('button', { name: submit, exact: true })).toBeVisible();

        const measured = await header.evaluate((element) => {
          const px = (value: string) => Number.parseFloat(value);
          const family = (value: string) =>
            (value.split(',')[0] ?? '').trim().replace(/^["']|["']$/g, '');
          const heading = getComputedStyle(element.querySelector('h1')!);
          const lead = getComputedStyle(element.querySelector('.s-lead')!);
          return {
            title: {
              size: px(heading.fontSize),
              weight: Number(heading.fontWeight),
              style: heading.fontStyle,
              family: family(heading.fontFamily),
            },
            lead: { size: px(lead.fontSize), family: family(lead.fontFamily) },
            texts: [...element.querySelectorAll<HTMLElement>('*')]
              .filter((node) =>
                [...node.childNodes].some(
                  (child) => child.nodeType === Node.TEXT_NODE && child.textContent?.trim(),
                ),
              )
              .map((node) => ({
                text: (node.textContent ?? '').trim().slice(0, 40),
                size: px(getComputedStyle(node).fontSize),
                style: getComputedStyle(node).fontStyle,
                transform: getComputedStyle(node).textTransform,
              })),
            scroll: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          };
        });

        expect(measured.title.size).toBeGreaterThanOrEqual(viewport.title.min);
        expect(measured.title.size).toBeLessThanOrEqual(viewport.title.max);
        expect(measured.title.weight).toBeGreaterThanOrEqual(TITLE_MIN_WEIGHT);
        expect(measured.title.style).toBe('normal');
        expect(measured.title.family).not.toBe('');
        expect(measured.title.family).toBe(measured.lead.family);
        expect(measured.lead.size).toBeGreaterThanOrEqual(LEDE_MIN_PX);
        expect(measured.lead.size).toBeLessThanOrEqual(LEDE_MAX_PX);
        for (const text of measured.texts) {
          expect(text.size, `${text.text} is under ${LABEL_MIN_PX}px`).toBeGreaterThanOrEqual(
            LABEL_MIN_PX,
          );
          expect(text.style, `${text.text} is italic`).toBe('normal');
          expect(text.transform, `${text.text} is transformed`).toBe('none');
        }
        expect(measured.scroll).toBeLessThanOrEqual(0);
      });
    }
  });
}
