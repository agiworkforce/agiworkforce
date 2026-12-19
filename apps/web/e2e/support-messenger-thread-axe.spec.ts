import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

import {
  COOKIE_CONSENT_STORAGE_KEY,
  NECESSARY_ONLY_PREFERENCES,
  buildCookieConsentRecord,
} from '../shared/lib/cookie-consent';

/**
 * Axe over a populated thread in both themes: an assistant answer with sources
 * and an action card, a status event, a named specialist's reply and a send the
 * server refused. The conversation API is answered from a fixture in the
 * browser, so no conversation or limit is touched.
 */
const ID = 'c0ffee00-0000-4000-8000-0000000a11e5';
const OUT = process.env['SUPPORT_EVIDENCE_DIR'] ?? 'test-results/support-messenger-thread-axe';
const NOW = new Date().toISOString();

const MESSAGES = [
  {
    seq: 1,
    author: 'user',
    kind: 'message',
    eventType: null,
    authorDisplayName: null,
    clientMessageId: 'client-axe-1',
    payload: {},
    body: 'I was charged twice this month',
    createdAt: NOW,
  },
  {
    seq: 2,
    author: 'ai',
    kind: 'message',
    eventType: null,
    authorDisplayName: null,
    clientMessageId: null,
    payload: {
      turn: 'answer',
      citations: [
        {
          id: 'refunds',
          title: 'Plans, upgrading, and cancelling',
          section: 'Refunds',
          url: '/help/billing-and-plans',
        },
      ],
      abstention: null,
      offeredActions: [
        {
          proposalId: '0b9c6f1e-7a57-4c55-9a57-3d7e2a1f0c11',
          actionId: 'refund.file',
          title: 'Refund the duplicate charge',
          summary: 'Refunds the second payment to the card it came from.',
          effects: ['The refund goes back to the card you paid with.'],
          facts: [{ label: 'Refund', value: 'Server-formatted amount' }],
          reversible: false,
          expiresAt: null,
        },
      ],
      humanOffered: true,
      verifiedFacts: [{ label: 'Payments this month', value: '2' }],
    },
    body: 'I can see two payments this month. I can refund the second one.',
    createdAt: NOW,
  },
  {
    seq: 3,
    author: 'system',
    kind: 'event',
    eventType: 'case_opened',
    authorDisplayName: null,
    clientMessageId: null,
    payload: { referenceId: 'S-AXE', commitment: null },
    body: 'Your request is with the support team.',
    createdAt: NOW,
  },
  {
    seq: 4,
    author: 'agent',
    kind: 'message',
    eventType: null,
    authorDisplayName: 'Maya',
    clientMessageId: null,
    payload: {},
    body: 'I am checking the second payment now.',
    createdAt: NOW,
  },
];

async function serve(page: Page): Promise<void> {
  await page.route('**/api/support/**', async (route) => {
    const url = new URL(route.request().url());
    const json = (body: unknown, status = 200) =>
      route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    if (url.pathname === '/api/support/account/context') return json({ signedIn: true }, 200);
    if (url.pathname === '/api/support/conversations/claimable') return json({ conversations: [] });
    const conversation = {
      id: ID,
      referenceId: 'S-AXE',
      title: 'Charged twice',
      status: 'active',
      handler: 'human',
      createdAt: NOW,
      lastActivityAt: NOW,
      lastSeq: 4,
      assistantPending: false,
      case: {
        ticketId: 't-axe',
        referenceId: 'S-AXE',
        status: 'in_progress',
        customerStatus: 'in_progress',
        statusLabel: 'In progress',
        statusDetail: 'A specialist is working on it.',
        assigned: true,
        assigneeDisplayName: 'Maya',
        category: 'billing',
        waitingOn: 'support',
        responseDueAt: null,
        openedAt: NOW,
        resolvedAt: null,
        closedAt: null,
      },
    };
    if (url.pathname === '/api/support/conversations') {
      return json({
        conversations: [
          { ...conversation, lastMessagePreview: 'I am checking', lastMessageAuthor: 'agent' },
        ],
        nextCursor: null,
      });
    }
    if (url.pathname === `/api/support/conversations/${ID}/messages`) {
      return json({ error: { code: 'X', message: 'unavailable' } }, 503);
    }
    if (url.pathname === `/api/support/conversations/${ID}`) {
      const after = Number(url.searchParams.get('after') ?? '0');
      return json({
        conversation,
        messages: MESSAGES.filter((message) => message.seq > after),
        nextAfter: 4,
        hasMore: false,
        pollIntervalMs: 30_000,
      });
    }
    return json({}, 404);
  });
}

for (const theme of ['dark', 'light'] as const) {
  for (const viewport of [
    { width: 1440, height: 900 },
    { width: 390, height: 844 },
  ] as const) {
    test.describe(`${theme} at ${String(viewport.width)}`, () => {
      test.use({ viewport, colorScheme: theme, storageState: { cookies: [], origins: [] } });

      test('a populated thread passes axe', async ({ page }) => {
        await page.addInitScript(
          ([key, record]) => {
            window.localStorage.setItem(key, record);
          },
          [
            COOKIE_CONSENT_STORAGE_KEY,
            JSON.stringify(buildCookieConsentRecord(NECESSARY_ONLY_PREFERENCES)),
          ] as const,
        );
        await serve(page);
        await page.goto('/help', { waitUntil: 'domcontentloaded' });
        await page.getByRole('button', { name: 'Open product support', exact: true }).click();
        const dialog = page.getByRole('dialog', { name: 'Product support', exact: true });
        await dialog.getByRole('button', { name: /charged twice/i }).click();
        await expect(dialog.getByText('I am checking the second payment now.')).toBeVisible();
        await dialog.getByRole('textbox', { name: 'Message support' }).fill('Any update?');
        await dialog.getByRole('button', { name: 'Send message', exact: true }).click();
        await expect(dialog.getByRole('button', { name: 'Retry' })).toBeVisible();
        await page.screenshot({ path: `${OUT}/${theme}-${String(viewport.width)}-thread.png` });

        const results = await new AxeBuilder({ page: page as never })
          .include('[data-support-messenger]')
          .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
          .analyze();
        const blocking = results.violations
          .filter((violation) => violation.impact === 'serious' || violation.impact === 'critical')
          .map((violation) => ({
            id: violation.id,
            nodes: violation.nodes.map((node) => node.target.join(' ')).slice(0, 5),
          }));
        expect(blocking).toEqual([]);
      });
    });
  }
}
