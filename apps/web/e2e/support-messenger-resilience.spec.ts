import { expect, test, type Locator, type Page, type Request } from '@playwright/test';

import { signInAsDevAccount } from './qa-capability-harness';
import {
  COOKIE_CONSENT_STORAGE_KEY,
  NECESSARY_ONLY_PREFERENCES,
  buildCookieConsentRecord,
} from '../shared/lib/cookie-consent';

/**
 * Failure states on the customer's side, against the real conversation API:
 * the browser's own network is interrupted with route interception and
 * offline mode, never the server. Each case shows that a message is shown as
 * delivered only once the server stored it, and that recovering leaves the
 * message stored exactly once. The conversation starts with a request for a
 * person, so no assistant turn runs.
 */
const ACCOUNT = process.env['SUPPORT_DEV_ACCOUNT'] ?? 'premium';
const OUT = process.env['SUPPORT_EVIDENCE_DIR'] ?? 'test-results/support-messenger-resilience';
const MESSAGES = /\/api\/support\/conversations\/[^/]+\/messages$/u;
const THREAD = /\/api\/support\/conversations\/[^/]+$/u;

test.use({
  viewport: { width: 1440, height: 900 },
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

function isSend(request: Request): boolean {
  return request.method() === 'POST' && MESSAGES.test(new URL(request.url()).pathname);
}

function isThreadRead(request: Request): boolean {
  return request.method() === 'GET' && THREAD.test(new URL(request.url()).pathname);
}

/** The stored customer messages with this body, read from the server (every page), not the screen. */
async function storedCopies(page: Page, conversationId: string, body: string): Promise<number> {
  return page.evaluate(
    async ({ id, text }) => {
      let after = 0;
      let copies = 0;
      for (let pageCount = 0; pageCount < 50; pageCount += 1) {
        const response = await fetch(
          `/api/support/conversations/${id}?after=${String(after)}&limit=200`,
          {
            cache: 'no-store',
          },
        );
        const thread = (await response.json()) as {
          messages: { author: string; body: string }[];
          nextAfter: number;
          hasMore: boolean;
        };
        copies += thread.messages.filter((m) => m.author === 'user' && m.body === text).length;
        if (!thread.hasMore || thread.messages.length === 0) break;
        after = thread.nextAfter;
      }
      return copies;
    },
    { id: conversationId, text: body },
  );
}

async function send(dialog: Locator, body: string): Promise<Locator> {
  await dialog.getByRole('textbox', { name: 'Message support' }).fill(body);
  await dialog.getByRole('button', { name: 'Send message', exact: true }).click();
  return dialog.locator('[data-author="user"]').filter({ hasText: body });
}

test('a send that fails is never shown delivered, and recovering stores it once', async ({
  page,
  context,
}) => {
  test.setTimeout(300_000);
  const stamp = String(Date.now());
  await page.goto('/help', { waitUntil: 'domcontentloaded' });
  await signInAsDevAccount(page, ACCOUNT);
  await expect(async () => {
    await page.goto('/help', { waitUntil: 'domcontentloaded' });
  }).toPass({ timeout: 30_000 });

  await page.getByRole('button', { name: 'Open product support', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Product support', exact: true });
  await expect(dialog).toBeVisible({ timeout: 30_000 });
  if (await dialog.getByRole('button', { name: 'Back to support home' }).isVisible()) {
    await dialog.getByRole('button', { name: 'Back to support home' }).click();
  }
  // Reuse a conversation a person is waiting on, so nothing new is started and no
  // assistant turn runs; start one only when there is none.
  const waiting = dialog
    .getByRole('button')
    .filter({ hasText: 'Submitted, awaiting review' })
    .first();
  let conversationId: string;
  if (await waiting.isVisible({ timeout: 15_000 }).catch(() => false)) {
    const opened = page.waitForResponse(
      (response) => isThreadRead(response.request()) && response.ok(),
    );
    await waiting.click();
    conversationId = new URL((await opened).url()).pathname.split('/').at(-1) ?? '';
  } else {
    await dialog.getByRole('button', { name: /send us a message/i }).click();
    await dialog.getByRole('button', { name: 'Talk to a person', exact: true }).click();
    const escalated = page.waitForResponse((response) =>
      /\/escalate$/u.test(new URL(response.url()).pathname),
    );
    await dialog.getByRole('button', { name: 'Request a person', exact: true }).click();
    const escalateResponse = await escalated;
    expect(escalateResponse.ok(), String(escalateResponse.status())).toBe(true);
    conversationId = new URL(escalateResponse.url()).pathname.split('/').at(-2) ?? '';
  }
  await expect(dialog.getByRole('textbox', { name: 'Message support' })).toBeVisible();
  await expect(dialog.getByText(/Waiting for a person from the support team/u)).toHaveCount(1);

  // 1. The request never reaches the server.
  const sendIds: string[] = [];
  page.on('request', (request) => {
    if (isSend(request)) {
      sendIds.push((request.postDataJSON() as { clientMessageId: string }).clientMessageId);
    }
  });
  await page.route(MESSAGES, (route) =>
    isSend(route.request()) ? route.abort('internetdisconnected') : route.continue(),
  );
  const lost = `Never reached the server ${stamp}`;
  const lostBubble = await send(dialog, lost);
  await expect(lostBubble).toContainText('You appear to be offline');
  await expect(lostBubble.getByRole('button', { name: 'Retry' })).toBeVisible();
  expect(await storedCopies(page, conversationId, lost)).toBe(0);
  await page.screenshot({ path: `${OUT}/1-send-failed.png` });
  await page.unroute(MESSAGES);
  const retried = page.waitForResponse((response) => isSend(response.request()));
  await lostBubble.getByRole('button', { name: 'Retry' }).click();
  expect((await retried).ok()).toBe(true);
  await expect(lostBubble.getByRole('button', { name: 'Retry' })).toHaveCount(0, {
    timeout: 30_000,
  });
  await expect(lostBubble.getByText('Sending')).toHaveCount(0);
  expect(await storedCopies(page, conversationId, lost)).toBe(1);
  expect(new Set(sendIds).size, 'the retry reuses the client message id').toBe(1);

  // 2. The server stores it but the answer never comes back: the retry replays the same row.
  sendIds.length = 0;
  let dropped = 0;
  await page.route(MESSAGES, async (route) => {
    if (!isSend(route.request()) || dropped > 0) return route.continue();
    dropped += 1;
    await route.fetch();
    await route.abort('connectionreset');
  });
  const replayed = `Stored but unanswered ${stamp}`;
  const replayBubble = await send(dialog, replayed);
  await expect(replayBubble.getByRole('button', { name: 'Retry' })).toBeVisible({
    timeout: 30_000,
  });
  expect(await storedCopies(page, conversationId, replayed)).toBe(1);
  const replay = page.waitForResponse((response) => isSend(response.request()));
  await replayBubble.getByRole('button', { name: 'Retry' }).click();
  expect(((await (await replay).json()) as { replayed: boolean }).replayed).toBe(true);
  await expect(replayBubble.getByRole('button', { name: 'Retry' })).toHaveCount(0);
  await expect(dialog.locator('[data-author="user"]').filter({ hasText: replayed })).toHaveCount(1);
  expect(await storedCopies(page, conversationId, replayed)).toBe(1);
  expect(new Set(sendIds).size).toBe(1);
  await page.unroute(MESSAGES);

  // 3. The server refuses with 429, then 503: no delivery is claimed, and email still reaches a person.
  for (const [status, expected] of [
    [429, 'Try again in 30 seconds'],
    [503, 'Support could not be reached just now'],
  ] as const) {
    await page.route(MESSAGES, (route) =>
      isSend(route.request())
        ? route.fulfill({
            status,
            contentType: 'application/json',
            headers: status === 429 ? { 'retry-after': '30' } : {},
            body: JSON.stringify({ error: { code: 'X', message: 'refused' } }),
          })
        : route.continue(),
    );
    const refused = `Refused with ${String(status)} ${stamp}`;
    const bubble = await send(dialog, refused);
    await expect(bubble).toContainText(expected);
    await expect(bubble.getByRole('link', { name: /email /i })).toHaveAttribute(
      'href',
      /^mailto:/u,
    );
    expect(await storedCopies(page, conversationId, refused)).toBe(0);
    await page.screenshot({ path: `${OUT}/3-refused-${String(status)}.png` });
    await page.unroute(MESSAGES);
    await bubble.getByRole('button', { name: 'Delete' }).click();
    await expect(bubble).toHaveCount(0);
  }

  // 3b. Refused twice on retry, then the server recovers: one Retry stores it exactly once.
  let refusals = 0;
  await page.route(MESSAGES, (route) => {
    if (!isSend(route.request()) || refusals >= 3) return route.continue();
    refusals += 1;
    return route.fulfill({ status: 503, contentType: 'application/json', body: '{}' });
  });
  const stubborn = `Refused twice then stored ${stamp}`;
  const stubbornBubble = await send(dialog, stubborn);
  for (let attempt = 0; attempt < 2; attempt += 1) {
    await expect(stubbornBubble.getByRole('button', { name: 'Retry' })).toBeVisible();
    await stubbornBubble.getByRole('button', { name: 'Retry' }).click();
  }
  await expect(stubbornBubble.getByRole('button', { name: 'Retry' })).toBeVisible();
  expect(refusals).toBe(3);
  expect(await storedCopies(page, conversationId, stubborn)).toBe(0);
  const recovered = page.waitForResponse((response) => isSend(response.request()));
  await stubbornBubble.getByRole('button', { name: 'Retry' }).click();
  const recoveredResponse = await recovered;
  const recoveredBody = (await recoveredResponse.json()) as {
    message?: { seq: number; body: string };
    replayed?: boolean;
  };
  test.info().annotations.push({
    type: 'recovered send',
    description: JSON.stringify({ status: recoveredResponse.status(), body: recoveredBody }),
  });
  expect(recoveredResponse.ok(), String(recoveredResponse.status())).toBe(true);
  expect(recoveredBody.message?.body).toBe(stubborn);
  await expect(stubbornBubble.getByRole('button', { name: 'Retry' })).toHaveCount(0, {
    timeout: 30_000,
  });
  expect(await storedCopies(page, conversationId, stubborn)).toBe(1);
  await page.unroute(MESSAGES);

  // 4. Polls fail: the thread says replies will show once it is back, then recovers on its own.
  await page.route(THREAD, (route) =>
    isThreadRead(route.request())
      ? route.fulfill({ status: 503, contentType: 'application/json', body: '{}' })
      : route.continue(),
  );
  await expect(dialog.getByText(/New replies will show once it is back/u)).toBeVisible({
    timeout: 60_000,
  });
  await page.screenshot({ path: `${OUT}/4-poll-failing.png` });
  await page.unroute(THREAD);
  await expect(dialog.getByText(/New replies will show once it is back/u)).toHaveCount(0, {
    timeout: 120_000,
  });

  // 5. The browser goes offline and comes back.
  await context.setOffline(true);
  const offline = `Written while offline ${stamp}`;
  const offlineBubble = await send(dialog, offline);
  await expect(offlineBubble).toContainText('You appear to be offline');
  await page.screenshot({ path: `${OUT}/5-offline.png` });
  await context.setOffline(false);
  const backOnline = page.waitForResponse((response) => isSend(response.request()));
  await offlineBubble.getByRole('button', { name: 'Retry' }).click();
  expect((await backOnline).ok()).toBe(true);
  await expect(offlineBubble.getByText('Sending')).toHaveCount(0);
  expect(await storedCopies(page, conversationId, offline)).toBe(1);
  await page.screenshot({ path: `${OUT}/6-recovered.png` });
});
