import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { AD_CLIENT_BUDGET_MS, requestAdDecision, sendAdEvent } from '../ads-client';

vi.mock('@/lib/client/csrf', () => ({
  addCsrfHeaders: async (headers: HeadersInit = {}) => ({ ...headers, 'x-csrf-token': 'test' }),
}));

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('the client budget', () => {
  it('equals the server default it mirrors', () => {
    const config = readFileSync(resolve(import.meta.dirname, '../../../lib/ads/config.ts'), 'utf8');
    const declared = /clientBudgetMs: ([\d_]+),/.exec(config)?.[1];

    expect(Number(declared?.replaceAll('_', ''))).toBe(AD_CLIENT_BUDGET_MS);
  });
});

describe('ads requests', () => {
  it('sends the decision request with the CSRF header and no credentials beyond the session', async () => {
    const fetchSpy = vi.fn(async () => new Response(JSON.stringify({ outcome: 'none' })));
    vi.stubGlobal('fetch', fetchSpy);
    const controller = new AbortController();

    const decision = await requestAdDecision(
      {
        conversationId: '11111111-1111-4111-8111-111111111111',
        messageId: '22222222-2222-4222-8222-222222222222',
      },
      controller.signal,
    );

    expect(decision).toEqual({ outcome: 'none' });
    const [path, init] = fetchSpy.mock.calls[0] as unknown as [string, RequestInit];
    expect(path).toBe('/api/ads/decision');
    expect(init).toMatchObject({ method: 'POST', credentials: 'same-origin', cache: 'no-store' });
    expect((init.headers as Record<string, string>)['x-csrf-token']).toBe('test');
  });

  it('reads an unexpected decision body as no ad', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify({ outcome: 'maybe' }))),
    );

    expect(
      await requestAdDecision(
        {
          conversationId: '11111111-1111-4111-8111-111111111111',
          messageId: '22222222-2222-4222-8222-222222222222',
        },
        new AbortController().signal,
      ),
    ).toBeNull();
  });

  it('keeps only a click alive across the navigation', async () => {
    const fetchSpy = vi.fn(async () => new Response(null, { status: 204 }));
    vi.stubGlobal('fetch', fetchSpy);
    const decisionId = '33333333-3333-4333-8333-333333333333';

    await sendAdEvent({ decisionId, type: 'click' });
    await sendAdEvent({ decisionId, type: 'hide' });

    const keepalive = fetchSpy.mock.calls.map(
      (call) => (call as unknown as [string, RequestInit])[1].keepalive,
    );
    expect(keepalive).toEqual([true, undefined]);
  });

  it('reports a failed event as false instead of throwing', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Promise.reject(new TypeError('offline'))),
    );

    await expect(
      sendAdEvent({ decisionId: '33333333-3333-4333-8333-333333333333', type: 'hide' }),
    ).resolves.toBe(false);
  });
});
