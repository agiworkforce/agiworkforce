import { expect, test, type Page } from '@playwright/test';

/**
 * The support desk and its refund review are staff pages: a signed-out visitor is sent
 * to sign in with the page kept as the destination, and nothing of a case renders on
 * the way. Signed-in role checks are covered by the route tests and the desk journey.
 */

async function expectSentToSignIn(page: Page, deepLink: string) {
  await page.goto(deepLink, { waitUntil: 'domcontentloaded' });
  await expect(page).toHaveURL(/\/login\?/);
  expect(new URL(page.url()).searchParams.get('redirectTo')).toBe(deepLink);
}

test.describe('support desk pages ask for an account first', () => {
  test('/admin/support', async ({ page }) => {
    await expectSentToSignIn(page, '/admin/support');
    await expect(page.getByText('Support desk')).toHaveCount(0);
  });

  test('/admin/support/refunds', async ({ page }) => {
    await expectSentToSignIn(page, '/admin/support/refunds');
    await expect(page.getByText('Refund review')).toHaveCount(0);
  });
});
