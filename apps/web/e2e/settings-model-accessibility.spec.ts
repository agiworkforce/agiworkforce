import { expect, test } from '@playwright/test';
import { getModelMetadataById, getModelsForTierAndSurface } from '@agiworkforce/types';
import { isLocalDatabaseUrl } from '../scripts/dev-accounts/environment';
import { settleConsent } from './lib/settle-consent';
import { signInAsDevAccount } from './qa-capability-harness';

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, reducedMotion: 'reduce' });

test('describes settings controls and shows the model usage warning on touch', async ({
  page,
  baseURL,
}, testInfo) => {
  const application = new URL(baseURL ?? '');
  expect(['localhost', '127.0.0.1', '[::1]']).toContain(application.hostname);
  expect(process.env['CLERK_SECRET_KEY']?.startsWith('sk_test_')).toBe(true);
  expect(process.env['NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY']?.startsWith('pk_test_')).toBe(true);
  expect(
    isLocalDatabaseUrl(process.env['AGI_DATABASE_URL'] || process.env['DATABASE_URL'] || ''),
  ).toBe(true);
  await signInAsDevAccount(page, 'max');
  await expect(page).toHaveURL(/\/chat(?:\?.*)?$/);
  await expect(page.getByRole('textbox', { name: 'Message input', exact: true })).toBeVisible();

  await page.goto('/settings/security', { waitUntil: 'domcontentloaded' });
  await settleConsent(page);
  await page.getByRole('button', { name: /^(Add|Change) password$/i }).click();
  await expect(page.getByLabel('New Password', { exact: true })).toHaveAccessibleDescription(
    /Min 8 characters/,
  );
  const confirmation = page.getByLabel('Confirm Password', { exact: true });
  await expect(confirmation).toBeVisible();
  await expect(confirmation).not.toHaveAttribute('aria-describedby');

  await page.goto('/settings/account', { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: 'API keys', exact: true }).click();
  await page.getByRole('button', { name: 'New Key', exact: true }).click();
  const scopes = page.getByRole('group', { name: 'Scopes', exact: true });
  await expect(scopes).toHaveAccessibleDescription(
    'Choose only the public API capabilities this key needs.',
  );
  await scopes.getByRole('checkbox', { name: /Read model catalog/ }).click();
  await scopes.getByRole('checkbox', { name: /Run inference/ }).click();
  await expect(scopes).toHaveAccessibleDescription(/Select at least one scope/);
  await expect(scopes).toHaveAttribute('aria-invalid', 'true');

  const highUsageModel = getModelsForTierAndSurface('max', 'web/cloud-chat', {
    modelTypes: ['chat', 'code', 'reasoning', 'multimodal', 'search'],
  }).find(
    (model) => model.tier === 'premium' && !getModelMetadataById(model.id)?.requiresEnvironment,
  );
  if (!highUsageModel) throw new Error('The Max web roster has no usable premium model.');

  await page.goto('/chat', { waitUntil: 'domcontentloaded' });
  expect(await page.evaluate(() => matchMedia('(pointer: coarse)').matches)).toBe(true);
  await page.locator('#model-selector').tap();
  const picker = page.getByRole('dialog', { name: 'Models', exact: true });
  await picker.getByRole('button', { name: /^More models/ }).tap();
  await picker.getByRole('textbox', { name: 'Search models' }).fill(highUsageModel.name);
  const row = picker
    .getByRole('option', {
      disabled: false,
      name: new RegExp(`^${highUsageModel.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:,|$)`),
    })
    .first();
  const warning = row.getByText('Higher usage', { exact: true });
  await expect(warning).toBeVisible();
  await expect(row).toHaveAccessibleDescription(/Can use plan limits faster than other models/);
  await warning.scrollIntoViewIfNeeded();
  expect(
    await warning.evaluate((element) => {
      const label = element.getBoundingClientRect();
      const line = element.closest('[role="option"]')?.getBoundingClientRect();
      return Boolean(line && label.left >= line.left && label.right <= line.right);
    }),
  ).toBe(true);
  await testInfo.attach('model-usage-touch', {
    body: await picker.screenshot(),
    contentType: 'image/png',
  });
});
