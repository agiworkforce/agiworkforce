import { expect, test } from '@playwright/test';

import { CONTACT_EMAIL } from '@/lib/legal-constants';
import { signInAsDevAccount } from './qa-capability-harness';

test('chat reaches the published support email in two clicks', async ({ page }) => {
  await page.goto('/help', { waitUntil: 'domcontentloaded' });
  await signInAsDevAccount(page, process.env['SUPPORT_DEV_ACCOUNT'] ?? 'premium');
  await expect(async () => {
    await page.goto('/chat', { waitUntil: 'domcontentloaded' });
  }).toPass({ timeout: 30_000 });
  await page.waitForLoadState('networkidle').catch(() => undefined);

  await page
    .getByRole('button', { name: /account menu for/i })
    .first()
    .click();
  await page.getByRole('menuitem', { name: 'Get help', exact: true }).first().click();

  const emailSupport = page.getByRole('menuitem', { name: 'Email support', exact: true });
  await expect(emailSupport).toHaveAttribute('href', `mailto:${CONTACT_EMAIL}`);
  await emailSupport.evaluate((node) => {
    node.addEventListener(
      'click',
      (event) => {
        event.preventDefault();
        document.body.dataset['supportMailto'] = (event.currentTarget as HTMLAnchorElement).href;
      },
      { once: true },
    );
  });
  await emailSupport.click();

  await expect(page.locator('body')).toHaveAttribute(
    'data-support-mailto',
    `mailto:${CONTACT_EMAIL}`,
  );
  await expect(page.locator('[data-support-widget]')).toHaveCount(0);
});
