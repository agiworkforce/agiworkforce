import { afterEach, describe, expect, it, vi } from 'vitest';
import { SUPPORT_CONVERSATION_ACCESS_HEADER as SUPPORT_ACCESS_HEADER } from '@agiworkforce/cloud-contracts/support';
import {
  describeSupportFailure,
  newSupportClientId,
  readSupportThread,
  sendSupportMessage,
} from '../lib/conversation-client';

type CsrfModule = typeof import('@/lib/client/csrf');

const csrf = vi.hoisted(() => ({
  token: 'test-csrf',
  cleared: 0,
  refusal: null as Error | null,
}));
vi.mock('@/lib/client/csrf', async (importOriginal) => ({
  ...(await importOriginal<CsrfModule>()),
  addCsrfHeaders: (headers: Record<string, string> = {}) =>
    csrf.refusal
      ? Promise.reject(csrf.refusal)
      : Promise.resolve({ ...headers, 'x-csrf-token': csrf.token }),
  clearCsrfToken: () => {
    csrf.cleared += 1;
    csrf.token = 'fresh-csrf';
  },
}));

function response(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(body === null ? null : JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  });
}

afterEach(() => {
  csrf.refusal = null;
  vi.unstubAllGlobals();
});

describe('conversation client', () => {
  it('makes ids the server accepts as client ids', () => {
    const ids = new Set(Array.from({ length: 50 }, () => newSupportClientId()));
    expect(ids.size).toBe(50);
    for (const id of ids) expect(id).toMatch(/^[A-Za-z0-9_-]{8,64}$/u);
  });

  it('sends a message with CSRF and the email access token, and returns the stored row', async () => {
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) =>
      response({ message: { seq: 4 }, replayed: false }),
    );
    vi.stubGlobal('fetch', fetchMock);
    const result = await sendSupportMessage(
      'conv-1',
      { clientMessageId: 'abcdefgh1', body: 'hello' },
      'token-123',
    );
    expect(result.ok).toBe(true);
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe('/api/support/conversations/conv-1/messages');
    const headers = init?.headers as Record<string, string>;
    expect(headers['x-csrf-token']).toBe('test-csrf');
    expect(headers[SUPPORT_ACCESS_HEADER]).toBe('token-123');
    expect(JSON.parse(String(init?.body))).toEqual({ clientMessageId: 'abcdefgh1', body: 'hello' });
  });

  it('reads the thread after the cursor without putting the token in the URL', async () => {
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) =>
      response({ messages: [], nextAfter: 7 }),
    );
    vi.stubGlobal('fetch', fetchMock);
    await readSupportThread('conv-1', 7, undefined, 'secret-token');
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe('/api/support/conversations/conv-1?after=7');
    expect(String(url)).not.toContain('secret-token');
    expect((init?.headers as Record<string, string>)[SUPPORT_ACCESS_HEADER]).toBe('secret-token');
  });

  it('reports a network failure as offline, so the same client id can be retried', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('Failed to fetch');
      }),
    );
    const result = await sendSupportMessage('conv-1', { clientMessageId: 'abcdefgh1', body: 'x' });
    expect(result).toEqual({ ok: false, failure: { kind: 'offline' } });
  });

  it.each([
    [503, { kind: 'server', status: 503 }],
    [429, { kind: 'rate_limited', retryAfterMs: null }],
  ])('does not call it offline when the token was refused with %i', async (status, failure) => {
    csrf.refusal = Object.assign(new Error('refused'), { status });
    vi.stubGlobal('fetch', vi.fn());
    const result = await sendSupportMessage('conv-1', { clientMessageId: 'abcdefgh1', body: 'x' });
    expect(result).toEqual({ ok: false, failure });
    expect(fetch).not.toHaveBeenCalled();
  });

  it('reads the support reason from the canonical error and the retry delay from 429', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(
          response(
            {
              error: {
                code: 'CONFLICT',
                message: 'A person is handling this conversation.',
                details: { reason: 'assistant_not_handling' },
              },
            },
            409,
          ),
        )
        .mockResolvedValueOnce(response({ error: 'slow down' }, 429, { 'retry-after': '12' })),
    );
    const conflict = await sendSupportMessage('c', { clientMessageId: 'abcdefgh1', body: 'x' });
    expect(conflict).toEqual({
      ok: false,
      failure: {
        kind: 'conflict',
        reason: 'assistant_not_handling',
        message: 'A person is handling this conversation.',
      },
    });
    const limited = await sendSupportMessage('c', { clientMessageId: 'abcdefgh2', body: 'x' });
    expect(limited).toEqual({ ok: false, failure: { kind: 'rate_limited', retryAfterMs: 12_000 } });
    if (!limited.ok) expect(describeSupportFailure(limited.failure)).toContain('12 seconds');
    expect(describeSupportFailure({ kind: 'rate_limited', retryAfterMs: 3_600_000 })).toContain(
      'Try again in 60 minutes',
    );
  });

  it('treats another owner’s conversation as missing', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        response(
          { error: { code: 'NOT_FOUND', details: { reason: 'conversation_not_found' } } },
          404,
        ),
      ),
    );
    const result = await readSupportThread('someone-else', 0);
    expect(result).toEqual({ ok: false, failure: { kind: 'not_found' } });
  });

  it('retries once with a fresh token when the server refuses a stale CSRF token', async () => {
    csrf.token = 'stale-csrf';
    const tokens: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, init?: RequestInit) => {
        const token = (init?.headers as Record<string, string>)['x-csrf-token'] ?? '';
        tokens.push(token);
        return token === 'stale-csrf'
          ? response(
              { error: 'Invalid or missing CSRF token', code: 'CSRF_VALIDATION_FAILED' },
              403,
            )
          : response({ kind: 'csat', recorded: true });
      }),
    );
    const result = await sendSupportMessage('c', { clientMessageId: 'abcdefgh9', body: 'x' });
    expect(result.ok).toBe(true);
    expect(tokens).toEqual(['stale-csrf', 'fresh-csrf']);
    expect(csrf.cleared).toBe(1);
  });
});
