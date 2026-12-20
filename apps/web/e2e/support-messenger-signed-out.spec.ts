import { expect, test, type Locator, type Page } from '@playwright/test';

import {
  COOKIE_CONSENT_STORAGE_KEY,
  NECESSARY_ONLY_PREFERENCES,
  buildCookieConsentRecord,
} from '../shared/lib/cookie-consent';

/**
 * Journey 1 signed out: a visitor asks on the help centre, closes the
 * messenger, moves to another page, reopens it and finds the same
 * conversation; then the browser is restarted with the same cookies and the
 * conversation is still theirs. One conversation start and one assistant turn
 * from the shared signed-out allowance, so it runs on purpose
 * (SUPPORT_ASSISTANT_E2E=1).
 */
const OUT = process.env['SUPPORT_EVIDENCE_DIR'] ?? 'test-results/support-messenger-signed-out';
const QUESTION = 'How do I export a copy of my data?';

// llm-guardrail-allow: one signed-out assistant turn and one anonymous conversation start from the shared per-IP allowance; run on purpose with SUPPORT_ASSISTANT_E2E=1, never in CI.
test.skip(process.env['SUPPORT_ASSISTANT_E2E'] !== '1', 'uses the shared signed-out allowance');
test.use({ viewport: { width: 1440, height: 900 }, colorScheme: 'dark', reducedMotion: 'reduce' });

async function settleConsent(page: Page): Promise<void> {
  await page.addInitScript(
    ([key, record]) => {
      window.localStorage.setItem(key, record);
    },
    [
      COOKIE_CONSENT_STORAGE_KEY,
      JSON.stringify(buildCookieConsentRecord(NECESSARY_ONLY_PREFERENCES)),
    ] as const,
  );
}

async function openMessenger(page: Page): Promise<Locator> {
  await page.getByRole('button', { name: 'Open product support', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Product support', exact: true });
  await expect(dialog).toBeVisible({ timeout: 30_000 });
  return dialog;
}

test('a signed-out visitor keeps one conversation across close, navigation and a browser restart', async ({
  browser,
}) => {
  test.setTimeout(240_000);
  const first = await browser.newContext({ storageState: { cookies: [], origins: [] } });
  const page = await first.newPage();
  await settleConsent(page);
  await page.goto('/help', { waitUntil: 'domcontentloaded' });
  let dialog = await openMessenger(page);
  await dialog.getByRole('button', { name: /send us a message/i }).click();
  await dialog.getByRole('textbox', { name: 'Message support' }).fill(QUESTION);
  const sent = page.waitForResponse(
    (response) =>
      /\/messages$/u.test(new URL(response.url()).pathname) &&
      response.request().method() === 'POST',
  );
  await dialog.getByRole('button', { name: 'Send message', exact: true }).click();
  const stored = (await (await sent).json()) as { conversation: { id: string } };
  const conversationId = stored.conversation.id;
  test.info().annotations.push({ type: 'conversation', description: conversationId });

  const question = dialog.locator('[data-author="user"]').filter({ hasText: QUESTION });
  const answer = dialog
    .locator('[data-author="ai"]')
    .filter({ has: page.locator('p') })
    .last();
  await expect(question).toBeVisible();
  await expect(answer).toBeVisible({ timeout: 90_000 });
  const answerText = (await answer.locator('p').first().innerText()).slice(0, 40);
  await page.screenshot({ path: `${OUT}/1-answered.png` });

  await dialog.getByRole('button', { name: 'Close support', exact: true }).click();
  await expect(dialog).toBeHidden();
  await page.goto('/pricing', { waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('dialog', { name: 'Product support' })).toHaveCount(0);
  dialog = await openMessenger(page);
  await expect(dialog.locator('[data-author="user"]').filter({ hasText: QUESTION })).toBeVisible({
    timeout: 30_000,
  });
  await expect(dialog.getByText(answerText, { exact: false })).toBeVisible();
  await page.screenshot({ path: `${OUT}/2-reopened-on-pricing.png` });

  const saved = await first.storageState();
  await first.close();

  // The same cookies and local storage in a new browser context: a restart.
  const second = await browser.newContext({ storageState: saved });
  const again = await second.newPage();
  await again.goto('/help', { waitUntil: 'domcontentloaded' });
  dialog = await openMessenger(again);
  const row = dialog.getByRole('button').filter({ hasText: QUESTION }).first();
  await expect(row).toBeVisible({ timeout: 30_000 });
  await row.click();
  await expect(dialog.locator('[data-author="user"]').filter({ hasText: QUESTION })).toBeVisible();
  await expect(dialog.getByText(answerText, { exact: false })).toBeVisible();
  await again.screenshot({ path: `${OUT}/3-after-restart.png` });
  await second.close();
});
