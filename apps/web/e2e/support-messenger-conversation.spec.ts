import { expect, test, type Locator, type Page } from '@playwright/test';

import { signInAsDevAccount } from './qa-capability-harness';
import {
  COOKIE_CONSENT_STORAGE_KEY,
  NECESSARY_ONLY_PREFERENCES,
  buildCookieConsentRecord,
} from '../shared/lib/cookie-consent';

/**
 * Journey 1 through the real messenger and the real conversation API, signed
 * in as a seeded dev account (SUPPORT_DEV_ACCOUNT, or signed out with
 * SUPPORT_SIGNED_OUT=1, which shares the per-IP anonymous limits). The conversation starts with a request for a person, so the assistant
 * never runs and no model is called: what is under test is persistence,
 * delivery, the conversation list, continuity across close, navigation and
 * reload, and the case status the server reports.
 */
const OUT = process.env['SUPPORT_EVIDENCE_DIR'] ?? 'test-results/support-messenger-conversation';
const ACCOUNT = process.env['SUPPORT_DEV_ACCOUNT'] ?? 'free';
const SIGNED_OUT = process.env['SUPPORT_SIGNED_OUT'] === '1';
const DEV_ONLY_OVERLAYS = '.tsqd-open-btn-container{display:none!important}';
const SURFACES = [
  { width: 1440, height: 900, touch: false },
  { width: 390, height: 844, touch: true },
] as const;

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

async function openMessenger(page: Page): Promise<Locator> {
  const launcher = page.getByRole('button', { name: 'Open product support', exact: true });
  await expect(launcher).toBeVisible({ timeout: 30_000 });
  await launcher.click();
  const dialog = page.getByRole('dialog', { name: 'Product support', exact: true });
  await expect(dialog).toBeVisible();
  return dialog;
}

for (const surface of SURFACES) {
  test.describe(`at ${String(surface.width)}`, () => {
    test.use({ viewport: { width: surface.width, height: surface.height } });

    test('a request for a person starts a stored conversation that survives close, navigation and reload', async ({
      page,
    }) => {
      test.setTimeout(180_000);
      const stamp = `${String(surface.width)}-${String(Date.now())}`;
      const detail = `Journey one check ${stamp}`;
      const followUp = `Follow-up message ${stamp}`;

      await page.goto('/help', { waitUntil: 'domcontentloaded' });
      if (!SIGNED_OUT) {
        await signInAsDevAccount(page, ACCOUNT);
        await page.goto('/help', { waitUntil: 'domcontentloaded' });
      }
      await page.addStyleTag({ content: DEV_ONLY_OVERLAYS });
      let dialog = await openMessenger(page);
      await page.screenshot({ path: `${OUT}/${String(surface.width)}-1-home.png` });

      await dialog.getByRole('button', { name: /send us a message/i }).click();
      await dialog.getByRole('button', { name: 'Talk to a person', exact: true }).click();
      await dialog.getByLabel('What is it about?').selectOption('account_access');
      await dialog.getByLabel(/anything the specialist should know/i).fill(detail);
      if (SIGNED_OUT) await dialog.getByLabel('Your email').fill('support-journey@example.invalid');
      else await expect(dialog.getByLabel('Your email')).toHaveCount(0);
      await page.screenshot({ path: `${OUT}/${String(surface.width)}-2-request.png` });

      const escalated = page.waitForResponse(
        (response) =>
          /\/api\/support\/conversations\/[^/]+\/escalate$/u.test(
            new URL(response.url()).pathname,
          ) && response.request().method() === 'POST',
      );
      await dialog.getByRole('button', { name: 'Request a person', exact: true }).click();
      const escalateResponse = await escalated;
      expect(escalateResponse.ok(), String(escalateResponse.status())).toBe(true);
      const escalation = (await escalateResponse.json()) as {
        case: { statusLabel: string };
        events: { body: string }[];
      };
      await expect(
        dialog.getByRole('status').filter({ hasText: escalation.case.statusLabel }),
      ).toBeVisible();
      for (const event of escalation.events) await expect(dialog).toContainText(event.body);
      await expect(
        dialog.getByRole('button', { name: 'Talk to a person', exact: true }),
      ).toHaveCount(0);

      const sent = page.waitForResponse(
        (response) =>
          /\/api\/support\/conversations\/[^/]+\/messages$/u.test(
            new URL(response.url()).pathname,
          ) && response.request().method() === 'POST',
      );
      await dialog.getByRole('textbox', { name: 'Message support' }).fill(followUp);
      await dialog.getByRole('button', { name: 'Send message', exact: true }).click();
      const sendResponse = await sent;
      expect(sendResponse.ok(), String(sendResponse.status())).toBe(true);
      const stored = (await sendResponse.json()) as {
        message: { seq: number; body: string };
        assistantPending: boolean;
      };
      expect(stored.message.body).toBe(followUp);
      expect(stored.assistantPending).toBe(false);
      const bubble = dialog.locator('[data-author="user"]').filter({ hasText: followUp });
      await expect(bubble).toBeVisible();
      await expect(bubble.getByText('Sending')).toHaveCount(0);
      await page.screenshot({ path: `${OUT}/${String(surface.width)}-3-conversation.png` });

      await dialog.getByRole('button', { name: 'Close support', exact: true }).click();
      await expect(dialog).toBeHidden();
      dialog = await openMessenger(page);
      await expect(
        dialog.locator('[data-author="user"]').filter({ hasText: followUp }),
      ).toBeVisible();

      await page.goto('/pricing', { waitUntil: 'domcontentloaded' });
      dialog = page.getByRole('dialog', { name: 'Product support', exact: true });
      await expect(dialog).toBeVisible({ timeout: 30_000 });
      await expect(
        dialog.locator('[data-author="user"]').filter({ hasText: followUp }),
      ).toBeVisible();

      await page.reload({ waitUntil: 'domcontentloaded' });
      dialog = page.getByRole('dialog', { name: 'Product support', exact: true });
      await expect(dialog).toBeVisible({ timeout: 30_000 });
      await expect(
        dialog.locator('[data-author="user"]').filter({ hasText: followUp }),
      ).toBeVisible();

      await dialog.getByRole('button', { name: 'Back to support home', exact: true }).click();
      const row = dialog
        .getByRole('button')
        .filter({ hasText: escalation.case.statusLabel })
        .first();
      await expect(row).toBeVisible();
      await page.screenshot({ path: `${OUT}/${String(surface.width)}-4-list.png` });
      await row.click();
      await expect(
        dialog.locator('[data-author="user"]').filter({ hasText: followUp }),
      ).toBeVisible();
    });
  });
}
