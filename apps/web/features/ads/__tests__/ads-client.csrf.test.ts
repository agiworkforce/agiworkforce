import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { clearCsrfToken } from '@/lib/client/csrf';

import { deleteAdsData, requestAdDecision, sendAdEvent, updateAdControls } from '../ads-client';

/**
 * These run the shared CSRF helper itself, not a stand-in, so a request that
 * reached the server without the token every other mutating call carries would
 * fail here.
 */
const MINTED = 'minted-csrf-token';
const DECISION_ID = '33333333-3333-4333-8333-333333333333';
const REQUEST = {
  conversationId: '11111111-1111-4111-8111-111111111111',
  messageId: '22222222-2222-4222-8222-222222222222',
};

interface Seen {
  url: string;
  method: string;
  headers: Headers;
}

function stubServer(csrf: () => Response) {
  const seen: Seen[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : String(input);
      seen.push({ url, method: init?.method ?? 'GET', headers: new Headers(init?.headers) });
      if (url === '/api/csrf') return csrf();
      if (url === '/api/ads/decision') return new Response(JSON.stringify({ outcome: 'none' }));
      return new Response(JSON.stringify({}), { status: 204 });
    }),
  );
  return seen;
}

const issued = () =>
  new Response(JSON.stringify({ token: MINTED, expiresIn: 3_600_000 }), { status: 200 });

beforeEach(() => clearCsrfToken());
afterEach(() => {
  clearCsrfToken();
  vi.unstubAllGlobals();
});

describe('ads requests carry the shared CSRF token', () => {
  it.each([
    ['the decision', () => requestAdDecision(REQUEST, new AbortController().signal)],
    ['an event', () => sendAdEvent({ decisionId: DECISION_ID, type: 'impression' })],
    ['a controls change', () => updateAdControls({ action: 'unhide_ad', adId: DECISION_ID })],
    ['the data deletion', () => deleteAdsData()],
  ])('on %s', async (_label, send) => {
    const seen = stubServer(issued);

    await send().catch(() => undefined);

    const sent = seen.filter((call) => call.url.startsWith('/api/ads/'));
    expect(sent).toHaveLength(1);
    expect(sent[0]?.headers.get('x-csrf-token')).toBe(MINTED);
    expect(sent[0]?.headers.get('x-request-id')).toBeTruthy();
  });

  it('fetches a token before the first request and reuses it for the next', async () => {
    const seen = stubServer(issued);

    await requestAdDecision(REQUEST, new AbortController().signal);
    await sendAdEvent({ decisionId: DECISION_ID, type: 'impression' });

    expect(seen.map((call) => call.url)).toEqual([
      '/api/csrf',
      '/api/ads/decision',
      '/api/ads/events',
    ]);
  });

  it('sends nothing, and reads as no ad, when no token can be had', async () => {
    const seen = stubServer(() => new Response('{}', { status: 500 }));

    const decision = await requestAdDecision(REQUEST, new AbortController().signal);
    const eventSent = await sendAdEvent({ decisionId: DECISION_ID, type: 'click' });

    expect(decision).toBeNull();
    expect(eventSent).toBe(false);
    expect(seen.filter((call) => call.url.startsWith('/api/ads/'))).toEqual([]);
  });
});
