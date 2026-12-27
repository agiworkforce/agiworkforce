import { expect, test, type Page } from '@playwright/test';

import { signInAsDevAccount } from './qa-capability-harness';
import { captureConsoleIssues } from './support-console-capture';
import {
  COOKIE_CONSENT_STORAGE_KEY,
  NECESSARY_ONLY_PREFERENCES,
  buildCookieConsentRecord,
} from '../shared/lib/cookie-consent';

/**
 * Journey 4 from the customer's side: a customer asks for a person in the
 * messenger, a specialist replies from the desk, and the reply, the case
 * status and the resolution reach the customer's same conversation. Two
 * browser contexts signed in as seeded dev accounts: the customer
 * (SUPPORT_DEV_ACCOUNT) and a platform admin who works the desk (SUPPORT_STAFF_ACCOUNT).
 * No assistant turn runs: the conversation starts with the request for a person.
 */
const CUSTOMER_ACCOUNT = process.env['SUPPORT_DEV_ACCOUNT'] ?? 'free';
const STAFF_ACCOUNT = process.env['SUPPORT_STAFF_ACCOUNT'] ?? 'max';
const OUT = process.env['SUPPORT_EVIDENCE_DIR'] ?? 'test-results/support-messenger-specialist';
const DEV_ONLY_OVERLAYS = '.tsqd-open-btn-container{display:none!important}';

test.use({ colorScheme: 'dark', reducedMotion: 'reduce' });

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

async function staffReply(
  page: Page,
  ticketId: string,
  body: string,
  then: 'awaiting_customer' | 'in_progress' | 'resolved',
): Promise<{ status: number; text: string }> {
  return page.evaluate(
    async ({ id, message, next }) => {
      const csrf = (await fetch('/api/csrf').then((response) => response.json())) as {
        token?: string;
      };
      const casePath = `/api/support/staff/tickets/${encodeURIComponent(id)}`;
      const read = (await fetch(casePath).then((response) => response.json())) as {
        nextAfter?: number;
      };
      const response = await fetch(`${casePath}/replies`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-csrf-token': csrf.token ?? '' },
        body: JSON.stringify({
          clientMessageId: `journey4${Math.random().toString(36).slice(2, 14)}`,
          body: message,
          then: next,
          lastSeenSeq: read.nextAfter,
        }),
      });
      return { status: response.status, text: (await response.text()).slice(0, 400) };
    },
    { id: ticketId, message: body, next: then },
  );
}

for (const viewport of [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
] as const) {
  test(`at ${String(viewport.width)}: a specialist's reply, the case status and the resolution reach the customer's conversation`, async ({
    browser,
  }) => {
    test.setTimeout(240_000);
    const width = String(viewport.width);
    const stamp = `${width}-${String(Date.now())}`;
    const customer = await browser.newContext({
      storageState: { cookies: [], origins: [] },
      viewport,
      colorScheme: 'dark',
      reducedMotion: 'reduce',
    });
    const specialist = await browser.newContext({
      storageState: { cookies: [], origins: [] },
      viewport: { width: 1440, height: 900 },
    });
    try {
      const page = await customer.newPage();
      const reportIssues = captureConsoleIssues(page, test.info());
      await settleConsent(page);
      await page.goto('/help', { waitUntil: 'domcontentloaded' });
      await signInAsDevAccount(page, CUSTOMER_ACCOUNT);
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
      await dialog.getByRole('button', { name: 'Talk to a person', exact: true }).click();
      await dialog.getByLabel('What is it about?').selectOption('billing');
      await dialog
        .getByLabel(/anything the specialist should know/i)
        .fill(`Journey four ${stamp}: my invoice shows the wrong plan.`);
      const escalated = page.waitForResponse(
        (response) =>
          /\/escalate$/u.test(new URL(response.url()).pathname) &&
          response.request().method() === 'POST',
      );
      await dialog.getByRole('button', { name: 'Request a person', exact: true }).click();
      const escalation = (await (await escalated).json()) as {
        case: { ticketId: string; statusLabel: string };
      };
      await expect(
        dialog.getByRole('status').filter({ hasText: escalation.case.statusLabel }),
      ).toBeVisible();
      await page.screenshot({ path: `${OUT}/${width}-1-requested.png` });

      const desk = await specialist.newPage();
      await desk.goto('/help', { waitUntil: 'domcontentloaded' });
      await signInAsDevAccount(desk, STAFF_ACCOUNT);
      await expect(async () => {
        await desk.goto('/admin/support', { waitUntil: 'domcontentloaded' });
      }).toPass({ timeout: 30_000 });
      const reply = `Thanks for flagging this, I am checking your invoice now (${stamp}).`;
      const sent = await staffReply(desk, escalation.case.ticketId, reply, 'awaiting_customer');
      expect(sent.status, sent.text).toBeLessThan(300);

      const agentTurn = dialog.locator('[data-author="agent"]').filter({ hasText: reply });
      await expect(agentTurn).toBeVisible({ timeout: 60_000 });
      await expect(agentTurn).toContainText('Support team');
      await expect(agentTurn).toContainText('Person');
      await expect(agentTurn).not.toContainText('assistant');
      await expect(dialog.getByText('Waiting for your reply').first()).toBeVisible({
        timeout: 30_000,
      });
      await page.screenshot({ path: `${OUT}/${width}-2-specialist-reply.png` });

      const answer = `It says Premium but I am on Free (${stamp}).`;
      await dialog.getByRole('textbox', { name: 'Message support' }).fill(answer);
      await dialog.getByRole('button', { name: 'Send message', exact: true }).click();
      const mine = dialog.locator('[data-author="user"]').filter({ hasText: answer });
      await expect(mine).toBeVisible();
      await expect(mine.getByText('Sending')).toHaveCount(0, { timeout: 30_000 });

      const resolved = await staffReply(
        desk,
        escalation.case.ticketId,
        `Fixed: your invoice now shows Basic (${stamp}).`,
        'resolved',
      );
      expect(resolved.status, resolved.text).toBeLessThan(300);
      const prompt = dialog.getByRole('region', { name: 'Did the support team resolve this?' });
      await expect(prompt).toBeVisible({ timeout: 60_000 });
      await page.screenshot({ path: `${OUT}/${width}-3-resolved.png` });

      await prompt.getByRole('button', { name: 'Yes, it is resolved' }).click();
      const rating = dialog.getByRole('group', { name: 'How was your support?' });
      await expect(rating).toBeVisible();
      await rating.getByRole('button', { name: '5 of 5, Excellent' }).click();
      await expect(dialog.getByText('Thanks. Your rating helps the support team.')).toBeVisible();
      await page.screenshot({ path: `${OUT}/${width}-4-rated.png` });
      expect(
        reportIssues().filter((issue) => !issue.startsWith('http 429')),
        'console errors and failed requests in the customer journey',
      ).toEqual([]);
    } finally {
      await customer.close();
      await specialist.close();
    }
  });
}
