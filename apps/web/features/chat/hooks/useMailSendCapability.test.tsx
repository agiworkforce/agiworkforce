import { renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type CsrfModule = typeof import('@/lib/client/csrf');

vi.mock('@/lib/client/csrf', async (importOriginal) => ({
  ...(await importOriginal<CsrfModule>()),
  addCsrfHeaders: async (headers: HeadersInit) => headers,
}));

import { MailSendError, useMailSendCapability } from './useMailSendCapability';

const CONVERSATION_ID = '0b9f3f5e-8f3c-4c2a-9a55-2f1f4f1d7a10';
const MAIL_PATH = `/api/chat/conversations/${CONVERSATION_ID}/mail`;
const DRAFT = {
  to: 'Friend <friend@example.test>; other@example.test',
  cc: '',
  bcc: 'quiet@example.test',
  subject: 'Lunch',
  body: 'Noon on Friday?',
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function sendCapability() {
  fetchMock.mockResolvedValueOnce(
    json({
      capability: {
        state: 'send',
        connectorId: 'gmail',
        connectorName: 'Gmail',
        accountLabel: 'person@example.test',
      },
    }),
  );
}

describe('useMailSendCapability', () => {
  it('provides nothing and asks nothing without a saved cloud conversation', () => {
    const { result } = renderHook(() => useMailSendCapability(null));
    expect(result.current).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('provides nothing when the server offers nothing', async () => {
    fetchMock.mockResolvedValueOnce(json({ capability: null }));
    const { result } = renderHook(() => useMailSendCapability(CONVERSATION_ID));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith(MAIL_PATH, expect.anything()));
    expect(result.current).toBeNull();
  });

  it('provides nothing when the capability read fails', async () => {
    fetchMock.mockResolvedValueOnce(json({ error: { code: 'x' } }, 500));
    const { result } = renderHook(() => useMailSendCapability(CONVERSATION_ID));
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(result.current).toBeNull();
  });

  it('opens the connector start flow with a return to this chat', async () => {
    fetchMock.mockResolvedValueOnce(
      json({
        capability: {
          state: 'connect',
          connectorId: 'gmail',
          connectorName: 'Gmail',
          connectUrl: '/api/connectors/oauth/start?connectorId=gmail',
        },
      }),
    );
    const assign = vi.fn();
    vi.stubGlobal('location', {
      ...window.location,
      assign,
      pathname: `/chat/${CONVERSATION_ID}`,
      search: '',
    });
    const { result } = renderHook(() => useMailSendCapability(CONVERSATION_ID));
    await waitFor(() => expect(result.current?.state).toBe('connect'));
    if (result.current?.state !== 'connect') throw new Error('expected connect');
    expect(result.current.connectorName).toBe('Gmail');
    result.current.connect();
    expect(assign).toHaveBeenCalledWith(
      `/api/connectors/oauth/start?connectorId=gmail&returnPath=${encodeURIComponent(`/chat/${CONVERSATION_ID}`)}`,
    );
  });

  it('sends the confirmed draft with parsed recipients and one key per draft', async () => {
    sendCapability();
    const { result } = renderHook(() => useMailSendCapability(CONVERSATION_ID));
    await waitFor(() => expect(result.current?.state).toBe('send'));
    if (result.current?.state !== 'send') throw new Error('expected send');
    expect(result.current.accountLabel).toBe('person@example.test');

    fetchMock.mockRejectedValueOnce(new TypeError('network down'));
    await expect(result.current.send(DRAFT)).rejects.toThrow('network down');
    fetchMock.mockResolvedValueOnce(json({ status: 'sent', connectorId: 'gmail', replayed: true }));
    await expect(result.current.send(DRAFT)).resolves.toBeUndefined();

    const [first, retry] = fetchMock.mock.calls.slice(1);
    const firstInit = first?.[1] as RequestInit;
    const retryInit = retry?.[1] as RequestInit;
    expect(first?.[0]).toBe(MAIL_PATH);
    expect(firstInit.method).toBe('POST');
    expect(JSON.parse(String(firstInit.body))).toEqual({
      connectorId: 'gmail',
      confirmed: true,
      draft: {
        to: ['friend@example.test', 'other@example.test'],
        cc: [],
        bcc: ['quiet@example.test'],
        subject: 'Lunch',
        body: 'Noon on Friday?',
      },
    });
    const key = (firstInit.headers as Record<string, string>)['idempotency-key'];
    expect(key).toMatch(/^agi\.mail\.web\./);
    expect((retryInit.headers as Record<string, string>)['idempotency-key']).toBe(key);
  });

  it('uses a new key for a deliberate resend after a definite failure', async () => {
    sendCapability();
    const { result } = renderHook(() => useMailSendCapability(CONVERSATION_ID));
    await waitFor(() => expect(result.current?.state).toBe('send'));
    if (result.current?.state !== 'send') throw new Error('expected send');

    fetchMock.mockResolvedValueOnce(
      json({ error: { code: 'mail_send_failed', message: 'not sent' } }, 502),
    );
    await expect(result.current.send(DRAFT)).rejects.toBeInstanceOf(MailSendError);
    fetchMock.mockResolvedValueOnce(
      json({ error: { code: 'mail_send_outcome_unknown', message: 'unknown' } }, 409),
    );
    await expect(result.current.send(DRAFT)).rejects.toMatchObject({
      code: 'mail_send_outcome_unknown',
    });
    fetchMock.mockResolvedValueOnce(
      json({ status: 'sent', connectorId: 'gmail', replayed: false }),
    );
    await result.current.send(DRAFT);

    const keys = fetchMock.mock.calls
      .slice(1)
      .map(
        ([, init]) => ((init as RequestInit).headers as Record<string, string>)['idempotency-key'],
      );
    expect(keys[0]).not.toBe(keys[1]);
    expect(keys[2]).toBe(keys[1]);
  });

  it('keeps the key after a server error that does not say the email was not sent', async () => {
    sendCapability();
    const { result } = renderHook(() => useMailSendCapability(CONVERSATION_ID));
    await waitFor(() => expect(result.current?.state).toBe('send'));
    if (result.current?.state !== 'send') throw new Error('expected send');

    fetchMock.mockResolvedValueOnce(
      json({ error: { code: 'INTERNAL_ERROR', message: 'An unexpected error occurred' } }, 500),
    );
    await expect(result.current.send(DRAFT)).rejects.toBeInstanceOf(MailSendError);
    fetchMock.mockResolvedValueOnce(json({ status: 'sent', connectorId: 'gmail', replayed: true }));
    await result.current.send(DRAFT);

    const keys = fetchMock.mock.calls
      .slice(1)
      .map(
        ([, init]) => ((init as RequestInit).headers as Record<string, string>)['idempotency-key'],
      );
    expect(keys[1]).toBe(keys[0]);
  });
});
