import { expect, test, type Page, type Route } from '@playwright/test';

import {
  COOKIE_CONSENT_STORAGE_KEY,
  NECESSARY_ONLY_PREFERENCES,
  buildCookieConsentRecord,
} from '../shared/lib/cookie-consent';

/**
 * How the messenger handles a long conversation: cursor paging on open, the
 * view landing on the newest message, the jump back to it after scrolling up,
 * a reply arriving while scrolled up not moving the reader, and the unread
 * marker clearing once seen. The conversation API is answered from a 320
 * message fixture in the browser, so the case runs without touching any real
 * conversation or limit; what is under test is the messenger, not the server.
 */
const TOTAL = 320;
const PAGE = 100;
const ID = 'c0ffee00-0000-4000-8000-00000000cafe';
const OUT = process.env['SUPPORT_EVIDENCE_DIR'] ?? 'test-results/support-messenger-long-thread';

test.use({
  viewport: { width: 1440, height: 900 },
  colorScheme: 'dark',
  reducedMotion: 'reduce',
  storageState: { cookies: [], origins: [] },
});

function message(seq: number, createdAt: string) {
  const author = seq % 3 === 0 ? 'agent' : 'user';
  return {
    seq,
    author,
    kind: 'message',
    eventType: null,
    authorDisplayName: author === 'agent' ? 'Maya' : null,
    clientMessageId: author === 'user' ? `client-${String(seq)}` : null,
    payload: {},
    body: `Message ${String(seq)} in a long conversation`,
    createdAt,
  };
}

interface Fixture {
  lastSeq: number;
  afters: number[];
}

function conversationView(lastSeq: number) {
  const now = new Date().toISOString();
  return {
    id: ID,
    referenceId: 'S-LONG',
    title: 'A long conversation',
    status: 'active',
    handler: 'human',
    createdAt: '2026-11-01T10:00:00.000Z',
    lastActivityAt: now,
    lastSeq,
    assistantPending: false,
    case: {
      ticketId: 't-long',
      referenceId: 'S-LONG',
      status: 'in_progress',
      customerStatus: 'in_progress',
      statusLabel: 'In progress',
      statusDetail: 'A specialist is working on it.',
      assigned: true,
      assigneeDisplayName: 'Maya',
      category: 'technical',
      waitingOn: 'support',
      responseDueAt: null,
      openedAt: '2026-11-01T10:00:00.000Z',
      resolvedAt: null,
      closedAt: null,
    },
  };
}

async function serve(page: Page, fixture: Fixture): Promise<void> {
  await page.route('**/api/support/**', async (route: Route) => {
    const url = new URL(route.request().url());
    const json = (body: unknown, status = 200) =>
      route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    if (url.pathname === '/api/support/account/context')
      return json({ error: 'unauthorized' }, 401);
    if (url.pathname === '/api/support/conversations') {
      return json({
        conversations: [
          {
            ...conversationView(fixture.lastSeq),
            lastMessagePreview: `Message ${String(fixture.lastSeq)} in a long conversation`,
            lastMessageAuthor: 'agent',
          },
        ],
        nextCursor: null,
      });
    }
    if (url.pathname === `/api/support/conversations/${ID}`) {
      const after = Number(url.searchParams.get('after') ?? '0');
      fixture.afters.push(after);
      const end = Math.min(after + PAGE, fixture.lastSeq);
      const now = Date.now();
      const messages = [];
      for (let seq = after + 1; seq <= end; seq += 1) {
        messages.push(message(seq, new Date(now - (fixture.lastSeq - seq) * 1000).toISOString()));
      }
      return json({
        conversation: conversationView(fixture.lastSeq),
        messages,
        nextAfter: end,
        hasMore: end < fixture.lastSeq,
        pollIntervalMs: 1000,
      });
    }
    return json({}, 404);
  });
}

async function distanceFromEnd(page: Page): Promise<number> {
  return page.locator('[data-support-thread]').evaluate((node) => {
    return node.scrollHeight - node.scrollTop - node.clientHeight;
  });
}

test('a 320-message conversation pages in, lands on the newest message and keeps the reader in place', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.addInitScript(
    ([key, record]) => {
      window.localStorage.setItem(key, record);
    },
    [
      COOKIE_CONSENT_STORAGE_KEY,
      JSON.stringify(buildCookieConsentRecord(NECESSARY_ONLY_PREFERENCES)),
    ] as const,
  );
  const fixture: Fixture = { lastSeq: TOTAL, afters: [] };
  await serve(page, fixture);
  await page.goto('/help', { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: 'Open product support', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Product support', exact: true });

  const row = dialog.getByRole('button', { name: /a long conversation/i });
  await expect(row).toContainText('New activity');
  await row.click();

  const log = dialog.getByRole('log', { name: 'Conversation' });
  await expect(log.getByText(`Message ${String(TOTAL)} in a long conversation`)).toBeVisible();
  expect(fixture.afters.slice(0, 4)).toEqual([0, 100, 200, 300]);
  await expect(log.locator('li[data-author]')).toHaveCount(TOTAL);
  expect(await distanceFromEnd(page), 'opens on the newest message').toBeLessThanOrEqual(2);
  await page.screenshot({ path: `${OUT}/1-opened-at-newest.png` });

  await page.locator('[data-support-thread]').evaluate((node) => {
    node.scrollTop = 0;
    node.dispatchEvent(new Event('scroll'));
  });
  const jump = dialog.getByRole('button', { name: 'Latest messages' });
  await expect(jump).toBeVisible();
  const scrolledTo = await page.locator('[data-support-thread]').evaluate((node) => node.scrollTop);

  fixture.lastSeq = TOTAL + 1;
  await expect(log.getByText(`Message ${String(TOTAL + 1)} in a long conversation`)).toBeAttached({
    timeout: 15_000,
  });
  expect(
    await page.locator('[data-support-thread]').evaluate((node) => node.scrollTop),
    'a reply arriving does not move a reader who scrolled up',
  ).toBe(scrolledTo);
  await page.screenshot({ path: `${OUT}/2-scrolled-up-with-new-reply.png` });

  await jump.click();
  await expect(jump).toBeHidden();
  expect(await distanceFromEnd(page)).toBeLessThanOrEqual(2);

  // A screen reader hears a new reply once: the log is a polite live region and
  // the reply is the only node added to it; nothing already read is replaced.
  await expect(log).toHaveAttribute('aria-live', 'polite');
  await page.evaluate(() => {
    const list = document.querySelector('[role="log"] ol');
    const record = { added: 0, removed: 0 };
    (window as unknown as { __logMutations: typeof record }).__logMutations = record;
    new MutationObserver((mutations) => {
      for (const mutation of mutations) {
        record.added += [...mutation.addedNodes].filter((node) => node.nodeName === 'LI').length;
        record.removed += [...mutation.removedNodes].filter(
          (node) => node.nodeName === 'LI',
        ).length;
      }
    }).observe(list as Node, { childList: true });
  });
  fixture.lastSeq = TOTAL + 2;
  await expect(log.getByText(`Message ${String(TOTAL + 2)} in a long conversation`)).toBeVisible({
    timeout: 15_000,
  });
  expect(await distanceFromEnd(page), 'a pinned reader follows new replies').toBeLessThanOrEqual(2);
  expect(
    await page.evaluate(
      () =>
        (window as unknown as { __logMutations: { added: number; removed: number } })
          .__logMutations,
    ),
    'one reply, announced once',
  ).toEqual({ added: 1, removed: 0 });

  await dialog.getByRole('button', { name: 'Back to support home' }).click();
  await expect(dialog.getByRole('button', { name: /a long conversation/i })).not.toContainText(
    'New activity',
  );
  await page.screenshot({ path: `${OUT}/3-seen.png` });
});
