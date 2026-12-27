import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/clerk-session', () => ({
  hasClerkSessionCookie: () => clerk.cookie,
  hasUsableClerkSessionToken: () => clerk.token,
  clerkSessionSubject: () => clerk.subject,
}));

const clerk: { cookie: boolean; token: boolean; subject: string | null } = {
  cookie: true,
  token: true,
  subject: 'user_a',
};

import {
  CLIENT_CAPABILITIES_REQUEST_HEADER,
  LARGE_CHAT_FILES_CAPABILITY,
} from '@agiworkforce/cloud-contracts';
import { requestMe } from '../me-request';

afterEach(() => {
  vi.unstubAllGlobals();
  clerk.cookie = true;
  clerk.token = true;
  clerk.subject = 'user_a';
});

describe('identity request', () => {
  // Seven call sites fetched /api/me independently, producing 3-4 requests per
  // page load, and the earliest fired before Clerk minted a token and answered 401.
  it('collapses concurrent callers into one network request', async () => {
    const fetchSpy = vi.fn(async () => new Response(JSON.stringify({ id: 'u1' }), { status: 200 }));
    vi.stubGlobal('fetch', fetchSpy);

    const [a, b, c] = await Promise.all([requestMe(), requestMe(), requestMe()]);

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(a.status).toBe(200);
    await expect(b.json()).resolves.toEqual({ id: 'u1' });
    await expect(c.json()).resolves.toEqual({ id: 'u1' });
  });

  it('tells the server this client can upload large chat files', async () => {
    const fetchSpy = vi.fn(async () => new Response('{}', { status: 200 }));
    vi.stubGlobal('fetch', fetchSpy);

    await Promise.all([requestMe(), requestMe()]);

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [url, init] = fetchSpy.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('/api/me');
    expect(init.credentials).toBe('include');
    expect(new Headers(init.headers).get(CLIENT_CAPABILITIES_REQUEST_HEADER)).toBe(
      LARGE_CHAT_FILES_CAPABILITY,
    );
  });

  it('hands each caller its own readable body', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify({ id: 'u2' }), { status: 200 })),
    );

    const [a, b] = await Promise.all([requestMe(), requestMe()]);

    await expect(a.json()).resolves.toEqual({ id: 'u2' });
    await expect(b.json()).resolves.toEqual({ id: 'u2' });
  });

  it('waits for a usable token before spending a request that would 401', async () => {
    clerk.token = false;
    const fetchSpy = vi.fn(async () => new Response('{}', { status: 200 }));
    vi.stubGlobal('fetch', fetchSpy);

    const pending = requestMe();
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(fetchSpy).not.toHaveBeenCalled();

    clerk.token = true;
    await pending;
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it('does not wait when the visitor is signed out', async () => {
    clerk.cookie = false;
    clerk.token = false;
    const fetchSpy = vi.fn(async () => new Response('{}', { status: 401 }));
    vi.stubGlobal('fetch', fetchSpy);

    await requestMe();
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it('starts a fresh request once the previous one settles', async () => {
    const fetchSpy = vi.fn(async () => new Response('{}', { status: 200 }));
    vi.stubGlobal('fetch', fetchSpy);

    await requestMe();
    await requestMe();

    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });

  it('never hands a request sent for one account to the next', async () => {
    const answers: Array<(response: Response) => void> = [];
    const fetchSpy = vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          answers.push(resolve);
        }),
    );
    vi.stubGlobal('fetch', fetchSpy);

    const forA = requestMe();
    await vi.waitFor(() => expect(fetchSpy).toHaveBeenCalledTimes(1));
    clerk.subject = 'user_b';
    const forB = requestMe();
    await vi.waitFor(() => expect(fetchSpy).toHaveBeenCalledTimes(2));

    answers[1]?.(new Response(JSON.stringify({ id: 'b' }), { status: 200 }));
    await expect((await forB).json()).resolves.toEqual({ id: 'b' });
    answers[0]?.(new Response(JSON.stringify({ id: 'a' }), { status: 200 }));
    await expect((await forA).json()).resolves.toEqual({ id: 'a' });

    const [third, fourth] = [requestMe(), requestMe()];
    await vi.waitFor(() => expect(fetchSpy).toHaveBeenCalledTimes(3));
    answers[2]?.(new Response('{}', { status: 200 }));
    await Promise.all([third, fourth]);
    expect(fetchSpy).toHaveBeenCalledTimes(3);
  });

  it('shares one request on page load while the token for the account is still being minted', async () => {
    clerk.token = false;
    clerk.subject = null;
    const fetchSpy = vi.fn(async () => new Response('{}', { status: 200 }));
    vi.stubGlobal('fetch', fetchSpy);

    const first = requestMe();
    await new Promise((resolve) => setTimeout(resolve, 30));
    clerk.subject = 'user_a';
    const second = requestMe();
    clerk.token = true;
    await Promise.all([first, second]);

    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it('stops sharing a request that hangs, so a retry gets one of its own', async () => {
    const now = vi.spyOn(Date, 'now').mockReturnValue(1_000_000);
    const fetchSpy = vi.fn(() => new Promise<Response>(() => undefined));
    vi.stubGlobal('fetch', fetchSpy);
    try {
      void requestMe();
      await vi.waitFor(() => expect(fetchSpy).toHaveBeenCalledTimes(1));
      now.mockReturnValue(1_008_000);
      void requestMe();
      await Promise.resolve();
      expect(fetchSpy).toHaveBeenCalledTimes(1);

      now.mockReturnValue(1_010_000);
      void requestMe();

      await vi.waitFor(() => expect(fetchSpy).toHaveBeenCalledTimes(2));
      const [, init] = fetchSpy.mock.calls[1] as unknown as [string, RequestInit];
      expect(init.signal).toBeInstanceOf(AbortSignal);
    } finally {
      now.mockRestore();
    }
  });
});
