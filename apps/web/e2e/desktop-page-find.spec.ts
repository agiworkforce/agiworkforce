import { expect, test } from '@playwright/test';

/**
 * Edit > Find in the AGI Desktop window, typed one key at a time. Only a real
 * browser keeps the caret of a field in the document selection, so only one can
 * show a mark that takes the letters after the first away from the field. The
 * bridge is a stub with the one member the menu line uses.
 */
test.use({ storageState: { cookies: [], origins: [] } });

test('Find takes a word typed at normal speed and marks its first match', async ({ page }) => {
  await page.addInitScript(() => {
    const host = window as unknown as { agiHost: unknown; __find?: () => void };
    const none = () => () => undefined;
    host.agiHost = {
      shell: 'electron',
      platform: 'electron-darwin',
      appVersion: '0.0.1',
      onHostCommand: (deliver: (command: string) => void) => {
        host.__find = () => deliver('find');
        return () => undefined;
      },
      onRuntimeEvent: none,
      onDeepLink: none,
      invokeRuntime: async () => ({ ok: false, error: { code: 'unavailable', message: 'stub' } }),
    };
  });
  await page.goto('/connectors', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => '__find' in window, undefined, { timeout: 30_000 });
  await page.evaluate(() => (window as unknown as { __find: () => void }).__find());

  const field = page.getByRole('textbox', { name: 'Find in page' });
  await expect(field).toBeFocused();
  await page.keyboard.type('connector', { delay: 60 });

  await expect(field).toHaveValue('connector');
  await expect(page.getByRole('search', { name: 'Find in page' })).toContainText(/1 of \d+/);
  const marked = await page.evaluate(() =>
    [...(CSS.highlights.get('agi-page-find-match') ?? [])].map((range) => range.toString()),
  );
  expect(marked.map((text) => text.toLowerCase())).toEqual(['connector']);
});
