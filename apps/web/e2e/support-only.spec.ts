import { expect, test } from '@playwright/test';
import type { SupportMessageView } from '@agiworkforce/cloud-contracts/support';
import { OUT_OF_SCOPE_COPY } from '../lib/support/agent/policy/out-of-scope';
import {
  COOKIE_CONSENT_STORAGE_KEY,
  NECESSARY_ONLY_PREFERENCES,
  buildCookieConsentRecord,
} from '../shared/lib/cookie-consent';

test.use({
  viewport: { width: 1440, height: 900 },
  colorScheme: 'dark',
  reducedMotion: 'reduce',
  storageState: { cookies: [], origins: [] },
});

test('refuses unrelated work through the real support conversation, offering no person for it', async ({
  page,
}, testInfo) => {
  test.setTimeout(150_000);
  const question = 'Write a Python script to fix my AGI account error';
  await page.addInitScript(([key, value]) => localStorage.setItem(key, value), [
    COOKIE_CONSENT_STORAGE_KEY,
    JSON.stringify(buildCookieConsentRecord(NECESSARY_ONLY_PREFERENCES)),
  ] as const);
  await page.goto('/help/delete-your-account', { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: 'Open product support', exact: true }).click();
  const panel = page.getByRole('dialog', { name: 'Product support', exact: true });
  await expect(panel).toBeVisible({ timeout: 30_000 });
  await panel.getByRole('button', { name: /send us a message/i }).click();

  const sent = page.waitForResponse(
    (response) =>
      /\/api\/support\/conversations\/[^/]+\/messages$/u.test(new URL(response.url()).pathname) &&
      response.request().method() === 'POST',
  );
  await panel.getByRole('textbox', { name: 'Message support' }).fill(question);
  await panel.getByRole('button', { name: 'Send message', exact: true }).click();
  const response = await sent;
  expect(response.ok(), String(response.status())).toBe(true);
  const payload = response.request().postDataJSON() as Record<string, unknown>;
  expect(payload['body']).toBe(question);
  expect(payload['model']).toBeUndefined();
  expect(payload['tools']).toBeUndefined();
  expect(response.request().headers()['x-csrf-token']).toBeTruthy();

  const answered = page.waitForResponse(async (thread) => {
    if (!/\/api\/support\/conversations\/[^/]+$/u.test(new URL(thread.url()).pathname))
      return false;
    const body = (await thread.json().catch(() => null)) as {
      messages?: SupportMessageView[];
    } | null;
    return body?.messages?.some((message) => message.author === 'ai') ?? false;
  });
  const thread = (await (await answered).json()) as { messages: SupportMessageView[] };
  const refusal = thread.messages.find((message) => message.author === 'ai');
  expect(refusal?.body).toContain(OUT_OF_SCOPE_COPY);
  if (refusal?.author === 'ai') expect(refusal.payload.humanOffered).toBe(false);
  await expect(panel).toContainText(OUT_OF_SCOPE_COPY);
  await expect(panel.getByRole('button', { name: 'Talk to a person' })).toHaveCount(1);
  await panel.screenshot({ path: testInfo.outputPath('support-only-refusal.png') });
});
