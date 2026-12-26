// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import React from 'react';
import { act, cleanup, render } from '@testing-library/react';

const mocks = vi.hoisted(() => ({
  auth: {
    user: { id: 'u1' },
    logout: vi.fn(async () => undefined),
    isAuthenticated: true,
  },
  settings: { data: { session_timeout: 15 } as Record<string, unknown> },
  clearCsrfToken: vi.fn(),
}));

vi.mock('@shared/stores/authentication-store', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useAuthStore: () => mocks.auth,
}));
vi.mock('@/lib/identity/client', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useSignOut: () => async () => undefined,
}));
vi.mock('@features/settings/hooks/use-settings-queries', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useUserSettings: () => mocks.settings,
}));
vi.mock('@/lib/client/csrf', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  getCsrfToken: async () => 'csrf-token',
  clearCsrfToken: () => mocks.clearCsrfToken(),
}));

import { SESSION_HEARTBEAT_PATH } from '@agiworkforce/cloud-contracts/account-security';
import { useSessionTimeout } from './useSessionTimeout';

const MINUTE_MS = 60_000;
const ENDPOINT = SESSION_HEARTBEAT_PATH;

let fetchMock: ReturnType<typeof vi.fn>;

function Guard() {
  useSessionTimeout();
  return null;
}

async function advance(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

async function input() {
  await act(async () => {
    window.dispatchEvent(new Event('keydown'));
    await vi.advanceTimersByTimeAsync(0);
  });
}

function heartbeats(): number {
  return fetchMock.mock.calls.filter(([url]) => url === ENDPOINT).length;
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-06T10:00:00Z'));
  fetchMock = vi.fn(async () => new Response('{"recorded":true}', { status: 200 }));
  vi.stubGlobal('fetch', fetchMock);
  localStorage.clear();
  mocks.auth.logout = vi.fn(async () => undefined);
  mocks.auth.isAuthenticated = true;
  mocks.settings.data = { session_timeout: 15 };
  mocks.clearCsrfToken.mockClear();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe('the heartbeat that tells the server a page is in use', () => {
  it('is sent with the CSRF token on input, and at most once a minute while the person keeps working', async () => {
    render(React.createElement(Guard));
    await advance(6000);

    await input();
    expect(heartbeats()).toBe(1);
    expect(fetchMock).toHaveBeenCalledWith(
      ENDPOINT,
      expect.objectContaining({
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'x-csrf-token': 'csrf-token' },
      }),
    );

    await advance(20_000);
    await input();
    await advance(20_000);
    await input();
    expect(heartbeats()).toBe(1);

    await advance(21_000);
    await input();
    expect(heartbeats()).toBe(2);
  });

  it('is never sent by a timer: a page nobody touches reports nothing, even through its warning', async () => {
    render(React.createElement(Guard));

    await advance(14 * MINUTE_MS);

    expect(heartbeats()).toBe(0);
  });

  it('is never sent when no limit was picked', async () => {
    mocks.settings.data = { session_timeout_off: true };
    render(React.createElement(Guard));

    await input();
    await advance(MINUTE_MS);
    await input();

    expect(heartbeats()).toBe(0);
  });

  it('does not use up the minute when it fails, so the next input tries again', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('offline'));
    render(React.createElement(Guard));
    await advance(6000);

    await input();
    expect(heartbeats()).toBe(1);

    await advance(6000);
    await input();
    expect(heartbeats()).toBe(2);

    await advance(6000);
    await input();
    expect(heartbeats()).toBe(2);
  });

  it('asks for a fresh CSRF token and tries again on the next input when the token was refused', async () => {
    fetchMock.mockResolvedValueOnce(new Response('{}', { status: 403 }));
    render(React.createElement(Guard));
    await advance(6000);

    await input();
    expect(mocks.clearCsrfToken).toHaveBeenCalledTimes(1);

    await advance(6000);
    await input();
    expect(heartbeats()).toBe(2);
  });

  it('stops retrying a run of failures, and tries again once the minute has passed', async () => {
    fetchMock.mockResolvedValue(new Response('{}', { status: 500 }));
    render(React.createElement(Guard));
    await advance(6000);

    for (let attempt = 0; attempt < 6; attempt += 1) {
      await input();
      await advance(6000);
    }
    expect(heartbeats()).toBe(3);

    await advance(40_000);
    await input();
    expect(heartbeats()).toBe(4);
  });

  it('waits out the minute after the server refuses the session instead of asking on every input', async () => {
    fetchMock.mockResolvedValueOnce(new Response('{}', { status: 401 }));
    render(React.createElement(Guard));
    await advance(6000);

    await input();
    await advance(6000);
    await input();
    await advance(6000);
    await input();

    expect(heartbeats()).toBe(1);
  });

  it('does not stack requests while one is still in flight', async () => {
    let finish: (response: Response) => void = () => undefined;
    fetchMock.mockImplementationOnce(
      () =>
        new Promise<Response>((resolve) => {
          finish = resolve;
        }),
    );
    render(React.createElement(Guard));
    await advance(6000);

    await input();
    await advance(6000);
    await input();
    expect(heartbeats()).toBe(1);

    await act(async () => {
      finish(new Response('{"recorded":true}', { status: 200 }));
      await vi.advanceTimersByTimeAsync(0);
    });
  });

  it('gives up on a request that never settles, so it cannot block every later heartbeat in the tab', async () => {
    fetchMock.mockImplementationOnce(() => new Promise<Response>(() => undefined));
    render(React.createElement(Guard));
    await advance(6000);

    await input();
    await advance(6000);
    await input();
    expect(heartbeats()).toBe(1);

    await advance(6000);
    await input();
    expect(heartbeats()).toBe(2);
    expect(fetchMock.mock.calls[0]?.[1]).toMatchObject({ signal: expect.any(AbortSignal) });
    expect((fetchMock.mock.calls[0]?.[1] as RequestInit).signal?.aborted).toBe(true);
  });
});
