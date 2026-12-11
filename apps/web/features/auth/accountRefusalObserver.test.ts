import { describe, expect, it, vi } from 'vitest';

import { observeAccountRefusals } from './accountRefusalObserver';

const ORIGIN = 'https://app.example';
const APPEAL = 'Your account has been suspended. You can appeal.';
const REFUSAL_BODY = {
  error: {
    code: 'ACCOUNT_UNAVAILABLE',
    message: APPEAL,
    details: { reason: 'suspended', recoveryPath: '/appeal' },
  },
};

function json(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function hostAnswering(response: () => Response) {
  const network = vi.fn(async () => response());
  const host = { fetch: network as unknown as typeof fetch, location: { origin: ORIGIN } };
  return { host, network };
}

async function settle(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 0));
}

describe('account refusal observer', () => {
  it('reports a refusal from our API and hands the caller an unread body', async () => {
    const { host } = hostAnswering(() => json(REFUSAL_BODY, 403));
    const report = vi.fn();
    observeAccountRefusals(host, report);

    const response = await host.fetch('/api/conversations');
    await settle();

    expect(report).toHaveBeenCalledWith({
      reason: 'suspended',
      message: APPEAL,
      recoveryPath: '/appeal',
    });
    expect(response.bodyUsed).toBe(false);
    await expect(response.json()).resolves.toEqual(REFUSAL_BODY);
  });

  it('reads absolute same-origin URLs and Request objects', async () => {
    const { host } = hostAnswering(() => json(REFUSAL_BODY, 403));
    const report = vi.fn();
    observeAccountRefusals(host, report);

    await host.fetch(new URL('/api/me', ORIGIN));
    await host.fetch(new Request(`${ORIGIN}/api/projects`));
    await settle();

    expect(report).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['another origin', 'https://other.example/api/me', () => json(REFUSAL_BODY, 403)],
    ['a page, not the API', '/chat', () => json(REFUSAL_BODY, 403)],
    ['a different status', '/api/me', () => json(REFUSAL_BODY, 401)],
    [
      'a different refusal',
      '/api/me',
      () => json({ error: { code: 'FORBIDDEN', message: 'No' } }, 403),
    ],
    ['a body that is not JSON', '/api/me', () => new Response('Forbidden', { status: 403 })],
  ])('ignores %s', async (_case, url, answer) => {
    const { host } = hostAnswering(answer);
    const report = vi.fn();
    observeAccountRefusals(host, report);

    await host.fetch(url);
    await settle();

    expect(report).not.toHaveBeenCalled();
  });

  it('calls the original fetch with its host and restores it when stopped', async () => {
    const { host, network } = hostAnswering(() => json({}, 200));
    const stop = observeAccountRefusals(host, vi.fn());

    await host.fetch('/api/me', { method: 'GET' });
    expect(network).toHaveBeenCalledWith('/api/me', { method: 'GET' });
    expect(network.mock.contexts[0]).toBe(host);

    stop();
    expect(host.fetch).toBe(network);
  });
});
