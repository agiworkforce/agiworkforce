import { expect, test, type Page } from '@playwright/test';
import { PRODUCT_NAMES } from '@agiworkforce/types';

const ROUTES = ['/cli', '/agi-code', '/vscode-extension', '/local', '/byok', '/api-docs'] as const;
const WITH_TERMINAL = ['/cli', '/agi-code', '/vscode-extension', '/local', '/byok'] as const;
const PROFILES = [
  { width: 320, height: 844, theme: 'light' },
  { width: 390, height: 844, theme: 'dark' },
  { width: 768, height: 1024, theme: 'light' },
  { width: 1440, height: 900, theme: 'dark' },
] as const;
const MIN_TERMINAL_TEXT_PX = 12;

const sideways = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

for (const profile of PROFILES) {
  test.describe(`developer pages at ${profile.width}px in ${profile.theme}`, () => {
    test.use({
      viewport: { width: profile.width, height: profile.height },
      colorScheme: profile.theme,
      reducedMotion: 'reduce',
    });

    test.beforeEach(async ({ page }) => {
      await page.addInitScript((theme) => localStorage.setItem('theme', theme), profile.theme);
    });

    for (const route of ROUTES) {
      test(`${route} has one first heading and never scrolls sideways`, async ({ page }) => {
        expect((await page.goto(route))?.status()).toBe(200);
        await page.evaluate(() => document.fonts.ready);
        await expect(page.getByRole('main').getByRole('heading', { level: 1 })).toHaveCount(1);
        expect(await sideways(page)).toBeLessThanOrEqual(0);
      });
    }

    for (const route of WITH_TERMINAL) {
      test(`${route} sets its terminals in text that fits them`, async ({ page }) => {
        expect((await page.goto(route))?.status()).toBe(200);
        await page.evaluate(() => document.fonts.ready);
        const terminals = await page.locator('main [data-terminal]').evaluateAll((nodes) =>
          nodes.map((node) => {
            const box = node.getBoundingClientRect();
            const rows = [...node.querySelectorAll<HTMLElement>('p, dd, dt')].filter(
              (row) => row.getClientRects().length > 0,
            );
            return {
              label: node.getAttribute('aria-label'),
              width: box.width,
              spill: rows
                .filter((row) => row.getBoundingClientRect().right > box.right + 1)
                .map((row) => row.textContent),
              smallest: Math.min(
                ...rows.map((row) => Number.parseFloat(getComputedStyle(row).fontSize)),
              ),
            };
          }),
        );
        expect(terminals.length).toBeGreaterThan(0);
        for (const terminal of terminals) {
          expect(terminal.label).toBeTruthy();
          expect(terminal.width, terminal.label!).toBeGreaterThan(0);
          expect(terminal.spill, terminal.label!).toEqual([]);
          expect(terminal.smallest, terminal.label!).toBeGreaterThanOrEqual(MIN_TERMINAL_TEXT_PX);
        }
      });
    }

    test('/cli stops at the approval prompt and does what the answer says', async ({ page }) => {
      await page.goto('/cli');
      const prompt = page.getByRole('toolbar', { name: 'Answer the approval prompt' });
      await prompt.getByRole('button', { name: 'Yes' }).focus();
      await page.keyboard.press('ArrowRight');
      await expect(prompt.getByRole('button', { name: 'No', exact: true })).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(page.getByText('I left src/greet.ts as it was.')).toBeVisible();
      await expect(page.getByRole('button', { name: 'Ask again' })).toBeFocused();
      await page.keyboard.press('Enter');
      await page.keyboard.press('y');
      await expect(page.getByText(/Updated src\/greet\.ts/)).toBeVisible();
    });

    test('/cli prints the help of the command that is typed', async ({ page }) => {
      await page.goto('/cli');
      const input = page.getByRole('textbox', { name: 'Type a command to read its help' });
      await input.fill('agi resume -h');
      await input.press('Enter');
      await expect(page.getByRole('tab', { name: /^resume/ })).toHaveAttribute(
        'aria-selected',
        'true',
      );
      await expect(page.getByRole('tabpanel', { name: /^resume/ })).toContainText('--teleport');
    });

    test('/agi-code brings each frame of the run into view', async ({ page }) => {
      await page.goto('/agi-code');
      const last = page.getByRole('tab', { name: 'Picks up in VS Code' });
      await last.click();
      await expect(last).toHaveAttribute('aria-selected', 'true');
      await expect(
        page.locator(`figure[aria-label="Authored example of ${PRODUCT_NAMES.code} for VS Code"]`),
      ).toBeInViewport({ ratio: 0.3 });
      await page.getByRole('radio', { name: /Plan only/ }).check();
      await expect(
        page.getByRole('button', { name: /Copy the command: .*--permission-mode plan/ }),
      ).toBeVisible();
    });
  });
}
