import { expect, test, type Page } from '@playwright/test';

import { AUTH_ERROR_SOURCE_COPY } from '../lib/auth/error-taxonomy.copy';

/**
 * Pages people reach from a link outside the app: a deep link into an agent, a
 * provider returning from consent, GitHub returning from an install, an old
 * device sign-in address. Each is checked signed out, the way that link first
 * lands.
 */

async function expectSentToSignIn(page: Page, deepLink: string) {
  await page.goto(deepLink, { waitUntil: 'domcontentloaded' });
  await expect(page).toHaveURL(/\/login\?/);
  expect(new URL(page.url()).searchParams.get('redirectTo')).toBe(deepLink);
}

test.describe('app deep links keep their destination through sign in', () => {
  test('/chat/agents/:id/edit returns to that agent’s settings', async ({ page }) => {
    await expectSentToSignIn(page, '/chat/agents/agent-entry-check/edit');
  });

  test('/chat/computer/:agentId returns to that agent’s computer', async ({ page }) => {
    await expectSentToSignIn(page, '/chat/computer/agent-entry-check');
  });

  test('/chat/from-share/:token returns to the shared chat it continues', async ({ page }) => {
    await expectSentToSignIn(page, '/chat/from-share/share-entry-check');
  });

  test('/operator/support asks for an account before any handoff renders', async ({ page }) => {
    await expectSentToSignIn(page, '/operator/support');
    await expect(page.getByText('Live support handoff')).toHaveCount(0);
  });

  test('/quick-ask/dictate asks for an account before the dictation bar opens', async ({
    page,
  }) => {
    await expectSentToSignIn(page, '/quick-ask/dictate');
  });
});

test.describe('sign-in provider callback', () => {
  test('/auth/sso-callback explains a cancelled consent and retries toward the same place', async ({
    page,
  }) => {
    const copy = AUTH_ERROR_SOURCE_COPY.provider_cancelled;
    await page.goto('/auth/sso-callback?error=access_denied&redirectTo=%2Fchat%2Fagents', {
      waitUntil: 'domcontentloaded',
    });

    await expect(page.getByRole('heading', { name: copy.title })).toBeVisible();
    await expect(page.getByTestId('auth-notice')).toHaveText(copy.message);
    const retry = page.getByRole('link', { name: copy.action, exact: true });
    await expect(retry).toBeVisible();
    const href = new URL((await retry.getAttribute('href')) ?? '', page.url());
    expect(href.pathname).toBe('/login');
    expect(href.searchParams.get('redirectTo')).toBe('/chat/agents');
    await expect(page.getByText('Finishing sign-in')).toHaveCount(0);
  });

  test('/auth/sso-callback names a provider failure as the provider’s, not the account’s', async ({
    page,
  }) => {
    const copy = AUTH_ERROR_SOURCE_COPY.provider_outage;
    await page.goto('/auth/sso-callback?error=server_error', { waitUntil: 'domcontentloaded' });

    await expect(page.getByRole('heading', { name: copy.title })).toBeVisible();
    await expect(page.getByTestId('auth-notice')).toHaveText(copy.message);
    await expect(page.getByRole('link', { name: copy.action, exact: true })).toBeVisible();
  });
});

test.describe('device sign-in address', () => {
  test('/device-auth opens the device approval page', async ({ page }) => {
    await page.goto('/device-auth', { waitUntil: 'domcontentloaded' });
    await expect(page).toHaveURL(/\/auth\/device$/);
  });
});

test.describe('GitHub return pages', () => {
  test('/github/connect without a live request offers nothing to continue', async ({ page }) => {
    for (const query of ['', '?state=not-a-request', `?state=${'0'.repeat(64)}`]) {
      const response = await page.goto(`/github/connect${query}`);
      expect(response?.status(), query).toBe(200);
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(
        'This GitHub link has expired',
      );
      await expect(page.getByRole('link', { name: 'Continue to GitHub' })).toHaveCount(0);
      await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
      await expect(page.locator('meta[name="referrer"]')).toHaveAttribute('content', 'no-referrer');
    }
  });

  test('/github/installed drops the code GitHub returned and sends the person to their phone', async ({
    page,
  }) => {
    await page.goto(
      '/github/installed?code=entry-check-code&installation_id=1&setup_action=install',
    );

    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Finish in AGI Mobile');
    await expect(page.getByText('Nothing was linked here.', { exact: false })).toBeVisible();
    await expect.poll(() => new URL(page.url()).search).toBe('');
    await expect(page.locator('meta[name="referrer"]')).toHaveAttribute('content', 'no-referrer');
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
  });
});
