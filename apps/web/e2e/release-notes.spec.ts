import { test, expect } from '@playwright/test';

test.use({ colorScheme: 'dark' });

test.describe('/release-notes', () => {
  test('lists dated releases with a maturity state', async ({ page }) => {
    const response = await page.goto('/release-notes');
    expect(response?.status()).toBe(200);

    await expect(page.getByRole('heading', { name: 'Releases, newest first.' })).toBeVisible();

    const releases = page.getByRole('region', { name: 'Releases, newest first.' });
    await expect(releases).toBeVisible();
    const newest = releases.locator('time').first();
    await expect(newest).toBeVisible();
    await expect(newest).toHaveText(/^(Today|\d+ (day|week|month|year)s? ago)$/);
    await expect(newest).toHaveAttribute('datetime', /^\d{4}-\d{2}-\d{2}$/);
    await expect(releases.getByText(/^(GA|Beta|Alpha): \D/).first()).toBeVisible();

    await expect(page.getByRole('heading', { name: 'Forthcoming.' })).toBeVisible();
  });

  test('shows the changes of one app when that app is chosen, and all of them again', async ({
    page,
  }) => {
    await page.goto('/release-notes');
    const releases = page.getByRole('region', { name: 'Releases, newest first.' });
    const all = await releases.getByRole('article').count();
    const apps = releases.getByRole('radiogroup', { name: 'Show changes to' });

    await apps.getByRole('radio', { name: 'CLI' }).check();
    const shown = releases.getByRole('article');
    expect(await shown.count()).toBeGreaterThan(0);
    expect(await shown.count()).toBeLessThan(all);
    for (const release of await shown.all()) {
      await expect(release).toHaveAttribute('data-apps', /(?:^| )cli(?: |$)/u);
    }

    await apps.getByRole('radio', { name: 'Every app' }).check();
    await expect(shown).toHaveCount(all);
  });

  test('/changelog sends a reader to the ledger', async ({ page }) => {
    const response = await page.goto('/changelog');
    expect(response?.status()).toBe(200);
    await expect(page).toHaveURL(/\/release-notes$/u);
    await expect(page.getByRole('region', { name: 'Releases, newest first.' })).toBeVisible();
  });
});
