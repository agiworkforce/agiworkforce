import { expect, test } from '@playwright/test';

import { signInAsDevAccount } from './qa-capability-harness';
import {
  COOKIE_CONSENT_STORAGE_KEY,
  NECESSARY_ONLY_PREFERENCES,
  buildCookieConsentRecord,
} from '../shared/lib/cookie-consent';

/**
 * A real assistant turn through the messenger, signed in as a seeded dev
 * account (SUPPORT_DEV_ACCOUNT): one paid model call per surface. Run it on purpose (SUPPORT_ASSISTANT_E2E=1); it is skipped
 * otherwise so a routine e2e pass spends nothing.
 */
const OUT = process.env['SUPPORT_EVIDENCE_DIR'] ?? 'test-results/support-messenger-assistant';
const ACCOUNT = process.env['SUPPORT_DEV_ACCOUNT'] ?? 'free';
const DEV_ONLY_OVERLAYS = '.tsqd-open-btn-container{display:none!important}';
const SURFACES = [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
] as const;

// llm-guardrail-allow: each case makes one paid assistant turn on a Claude slot; run on purpose with SUPPORT_ASSISTANT_E2E=1, never in CI.
test.skip(process.env['SUPPORT_ASSISTANT_E2E'] !== '1', 'makes a paid model call');
test.use({
  colorScheme: 'dark',
  reducedMotion: 'reduce',
  storageState: { cookies: [], origins: [] },
});

test.beforeEach(async ({ page }) => {
  await page.addInitScript(
    ([key, record]) => {
      window.localStorage.setItem(key, record);
    },
    [
      COOKIE_CONSENT_STORAGE_KEY,
      JSON.stringify(buildCookieConsentRecord(NECESSARY_ONLY_PREFERENCES)),
    ] as const,
  );
});

for (const surface of SURFACES) {
  test.describe(`at ${String(surface.width)}`, () => {
    test.use({ viewport: surface });

    test('a suggested question is delivered, the assistant answers with sources, and feedback is recorded', async ({
      page,
    }) => {
      test.setTimeout(180_000);
      await page.goto('/help', { waitUntil: 'domcontentloaded' });
      await signInAsDevAccount(page, ACCOUNT);
      // Sign-in finishes with a client navigation that can abort the next one.
      await expect(async () => {
        await page.goto('/help', { waitUntil: 'domcontentloaded' });
      }).toPass({ timeout: 30_000 });
      await page.addStyleTag({ content: DEV_ONLY_OVERLAYS });
      await page.getByRole('button', { name: 'Open product support', exact: true }).click();
      const dialog = page.getByRole('dialog', { name: 'Product support', exact: true });
      await expect(dialog).toBeVisible();
      if (await dialog.getByRole('button', { name: 'Back to support home' }).isVisible()) {
        await dialog.getByRole('button', { name: 'Back to support home' }).click();
      }

      const question = 'Something is not working as expected';
      const sent = page.waitForResponse(
        (response) =>
          /\/api\/support\/conversations\/[^/]+\/messages$/u.test(
            new URL(response.url()).pathname,
          ) && response.request().method() === 'POST',
      );
      await dialog.getByRole('button', { name: question, exact: true }).click();
      const sendResponse = await sent;
      expect(sendResponse.ok(), String(sendResponse.status())).toBe(true);
      const stored = (await sendResponse.json()) as {
        message: { seq: number };
        assistantPending: boolean;
        conversation: { id: string };
      };
      test.info().annotations.push({ type: 'conversation', description: stored.conversation.id });
      await expect(
        dialog.locator('[data-author="user"]').filter({ hasText: question }),
      ).toBeVisible();
      if (stored.assistantPending) {
        await expect(
          dialog.getByRole('status', { name: 'The assistant is writing' }),
        ).toBeVisible();
        await page.screenshot({ path: `${OUT}/${String(surface.width)}-1-typing.png` });
      }

      const answer = dialog
        .locator('[data-author="ai"]')
        .filter({ has: page.locator('p') })
        .last();
      await expect(answer).toContainText('AGI Workforce Support assistant', { timeout: 90_000 });
      await expect(dialog.getByRole('status', { name: 'The assistant is writing' })).toHaveCount(0);
      await page.screenshot({ path: `${OUT}/${String(surface.width)}-2-answer.png` });

      const sources = answer.getByRole('list', { name: 'Sources' });
      if ((await sources.count()) > 0) {
        for (const link of await sources.getByRole('link').all()) {
          const href = (await link.getAttribute('href')) ?? '';
          expect(href.startsWith('/') || href.startsWith('https://')).toBe(true);
        }
      }

      const feedback = page.waitForResponse(
        (response) =>
          /\/feedback$/u.test(new URL(response.url()).pathname) &&
          response.request().method() === 'POST',
      );
      await answer.getByRole('button', { name: 'This answer helped', exact: true }).click();
      expect((await feedback).ok()).toBe(true);
      await expect(answer.getByText('Thanks for telling us.')).toBeVisible();
      await page.screenshot({ path: `${OUT}/${String(surface.width)}-3-feedback.png` });
    });
  });
}

test.describe('an answer that solves it', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('asks whether it solved it, and a yes records it and closes the conversation', async ({
    page,
  }) => {
    test.setTimeout(180_000);
    await page.goto('/help', { waitUntil: 'domcontentloaded' });
    await signInAsDevAccount(page, ACCOUNT);
    await expect(async () => {
      await page.goto('/help', { waitUntil: 'domcontentloaded' });
    }).toPass({ timeout: 30_000 });
    await page.addStyleTag({ content: DEV_ONLY_OVERLAYS });
    await page.getByRole('button', { name: 'Open product support', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Product support', exact: true });
    await expect(dialog).toBeVisible();
    if (await dialog.getByRole('button', { name: 'Back to support home' }).isVisible()) {
      await dialog.getByRole('button', { name: 'Back to support home' }).click();
    }
    await dialog.getByRole('button', { name: /send us a message/i }).click();
    await dialog
      .getByRole('textbox', { name: 'Message support' })
      .fill('How do I export a copy of my data?');
    await dialog.getByRole('button', { name: 'Send message', exact: true }).click();

    const prompt = dialog.getByRole('region', { name: 'Did that solve it?' });
    await expect(prompt).toBeVisible({ timeout: 90_000 });
    await page.screenshot({ path: `${OUT}/answer-1-did-that-solve-it.png` });

    const closed = page.waitForResponse(
      (response) =>
        /\/close$/u.test(new URL(response.url()).pathname) &&
        response.request().method() === 'POST',
    );
    await prompt.getByRole('button', { name: 'Yes, it is resolved' }).click();
    expect((await closed).ok()).toBe(true);
    // A rating belongs to a resolved case; an assistant-only conversation is not rated.
    await expect(dialog.getByText('Thanks. Glad that sorted it.')).toBeVisible();
    await expect(dialog.getByRole('group', { name: 'How was your support?' })).toHaveCount(0);
    await page.screenshot({ path: `${OUT}/answer-2-closed.png` });
  });
});
