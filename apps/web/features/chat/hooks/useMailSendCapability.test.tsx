import { renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type CsrfModule = typeof import('@/lib/client/csrf');

vi.mock('@/lib/client/csrf', async (importOriginal) => ({
  ...(await importOriginal<CsrfModule>()),
  addCsrfHeaders: async (headers: HeadersInit) => headers,
}));

import { useContext } from 'react';
import { render } from '@testing-library/react';
import {
  MAIL_SENDS_METADATA_KEY,
  MailDraftSchema,
  mailDraftFingerprintSource,
  mailSendRecordKey,
  readMailSendRecords,
} from '@agiworkforce/cloud-contracts';
import { EmailSendContext, type EmailSendCapability } from '@agiworkforce/unified-chat';
import { useChatStore, type Message } from '@shared/stores/web-chat-store';

import { buildModelHistory } from '../lib/model-history';
import { MessageMailSendScope, useMailSendCapability } from './useMailSendCapability';

const CONVERSATION_ID = '0b9f3f5e-8f3c-4c2a-9a55-2f1f4f1d7a10';
const MAIL_PATH = `/api/chat/conversations/${CONVERSATION_ID}/mail`;
const DRAFT = {
  to: 'Friend <friend@example.test>; other@example.test',
  cc: '',
  bcc: 'quiet@example.test',
  subject: 'Lunch',
  body: 'Noon on Friday?',
};

const CARD = { messageId: '5c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f', blockIndex: 0 };
const SENT = { status: 'sent', connectorId: 'gmail', sentAt: '2026-11-28T15:04:00.000Z' };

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

  it('offers Connect without a connect flow while connecting is not offered yet', async () => {
    fetchMock.mockResolvedValueOnce(
      json({ capability: { state: 'coming_soon', connectorName: 'Gmail' } }),
    );
    const { result } = renderHook(() => useMailSendCapability(CONVERSATION_ID));
    await waitFor(() => expect(result.current?.state).toBe('connect'));
    if (result.current?.state !== 'connect') throw new Error('expected connect');
    expect(result.current.connectorName).toBe('Gmail');
    expect(result.current.connect).toBeUndefined();
  });

  it('provides nothing for a state this client does not know', async () => {
    fetchMock.mockResolvedValueOnce(
      json({ capability: { state: 'something_new', connectorName: 'Gmail' } }),
    );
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
    if (!result.current.connect)
      throw new Error('a released connector must carry a connect handler');
    result.current.connect();
    expect(assign).toHaveBeenCalledWith(
      `/api/connectors/oauth/start?connectorId=gmail&returnPath=${encodeURIComponent(`/chat/${CONVERSATION_ID}`)}`,
    );
  });

  it('sends the confirmed draft from its card and reports when it went', async () => {
    sendCapability();
    const { result } = renderHook(() => useMailSendCapability(CONVERSATION_ID));
    await waitFor(() => expect(result.current?.state).toBe('send'));
    if (result.current?.state !== 'send') throw new Error('expected send');
    expect(result.current.accountLabel).toBe('person@example.test');

    fetchMock.mockResolvedValueOnce(json({ ...SENT, replayed: false }));
    await expect(result.current.send(DRAFT, CARD)).resolves.toEqual({
      outcome: 'sent',
      sentAt: SENT.sentAt,
    });

    const [url, init] = fetchMock.mock.calls[1] ?? [];
    expect(url).toBe(MAIL_PATH);
    expect((init as RequestInit).method).toBe('POST');
    expect(JSON.parse(String((init as RequestInit).body))).toEqual({
      connectorId: 'gmail',
      confirmed: true,
      card: CARD,
      draft: {
        to: ['friend@example.test', 'other@example.test'],
        cc: [],
        bcc: ['quiet@example.test'],
        subject: 'Lunch',
        body: 'Noon on Friday?',
      },
    });
    expect(((init as RequestInit).headers as Record<string, string>)['idempotency-key']).toMatch(
      /^agi\.mail\.web\.[0-9a-f]{64}$/,
    );
  });

  it('hands the card the contract’s placeholder rule', async () => {
    sendCapability();
    const { result } = renderHook(() => useMailSendCapability(CONVERSATION_ID));
    await waitFor(() => expect(result.current?.state).toBe('send'));
    if (result.current?.state !== 'send') throw new Error('expected send');

    expect(result.current.findPlaceholder?.({ ...DRAFT, body: 'Thanks, [Your name]' })).toEqual({
      field: 'body',
      text: '[Your name]',
      index: 8,
    });
    expect(result.current.findPlaceholder?.(DRAFT)).toBeNull();
  });

  it('reports a draft the server already sent as sent, with the first send time', async () => {
    sendCapability();
    const { result } = renderHook(() => useMailSendCapability(CONVERSATION_ID));
    await waitFor(() => expect(result.current?.state).toBe('send'));
    if (result.current?.state !== 'send') throw new Error('expected send');

    fetchMock.mockResolvedValueOnce(
      json({ error: { code: 'mail_already_sent', message: 'sent', sentAt: SENT.sentAt } }, 409),
    );
    await expect(result.current.send(DRAFT, CARD)).resolves.toEqual({
      outcome: 'already-sent',
      sentAt: SENT.sentAt,
    });
  });

  it('never reports an answer that leaves the outcome open as not sent', async () => {
    sendCapability();
    const { result } = renderHook(() => useMailSendCapability(CONVERSATION_ID));
    await waitFor(() => expect(result.current?.state).toBe('send'));
    if (result.current?.state !== 'send') throw new Error('expected send');

    fetchMock.mockResolvedValueOnce(
      json({ error: { code: 'mail_send_outcome_unknown', message: 'unknown' } }, 409),
    );
    await expect(result.current.send(DRAFT, CARD)).resolves.toEqual({ outcome: 'maybe-sent' });
    fetchMock.mockRejectedValueOnce(new TypeError('network down'));
    await expect(result.current.send(DRAFT, CARD)).resolves.toEqual({ outcome: 'maybe-sent' });
    fetchMock.mockResolvedValueOnce(json({ error: { code: 'INTERNAL_ERROR' } }, 500));
    await expect(result.current.send(DRAFT, CARD)).resolves.toEqual({ outcome: 'maybe-sent' });
    fetchMock.mockResolvedValueOnce(
      json({ error: { code: 'mail_send_failed', message: 'not sent' } }, 502),
    );
    await expect(result.current.send(DRAFT, CARD)).resolves.toEqual({ outcome: 'not-sent' });
  });
});

describe('a send the mail account must be reconnected for', () => {
  it('says so and offers the sign-in that comes back to this chat, instead of a plain retry', async () => {
    sendCapability();
    const { result } = renderHook(() => useMailSendCapability(CONVERSATION_ID));
    await waitFor(() => expect(result.current?.state).toBe('send'));
    if (result.current?.state !== 'send') throw new Error('expected send');

    fetchMock.mockResolvedValueOnce(
      json({ error: { code: 'mail_reconnect_required', message: 'reconnect' } }, 409),
    );
    const outcome = await result.current.send(DRAFT, CARD);
    expect(outcome.outcome).toBe('reconnect-required');
    if (outcome.outcome !== 'reconnect-required') throw new Error('expected reconnect');

    const assign = vi.fn();
    const location = window.location;
    vi.stubGlobal('location', { ...location, assign, pathname: '/chat/abc', search: '?x=1' });
    outcome.reconnect?.();
    expect(assign).toHaveBeenCalledWith(
      `/api/connectors/oauth/start?connectorId=gmail&returnPath=${encodeURIComponent('/chat/abc?x=1')}`,
    );
  });
});

describe('MessageMailSendScope', () => {
  function Probe({ onScope }: { onScope: (value: EmailSendCapability | null) => void }) {
    onScope(useContext(EmailSendContext));
    return null;
  }

  async function storedRecord(draft = DRAFT) {
    const parsed = MailDraftSchema.parse({
      to: ['friend@example.test', 'other@example.test'],
      cc: [],
      bcc: ['quiet@example.test'],
      subject: draft.subject,
      body: draft.body,
    });
    const digest = await crypto.subtle.digest(
      'SHA-256',
      new TextEncoder().encode(mailDraftFingerprintSource(parsed)),
    );
    const fingerprint = Array.from(new Uint8Array(digest), (byte) =>
      byte.toString(16).padStart(2, '0'),
    ).join('');
    return {
      [mailSendRecordKey(0, fingerprint)]: {
        status: 'sent',
        blockIndex: 0,
        fingerprint,
        connectorId: 'gmail',
        to: ['friend@example.test'],
        claimedAt: SENT.sentAt,
        sentAt: SENT.sentAt,
      },
    };
  }

  it('finds the stored send of this draft on a fresh page, even with no mail connector', async () => {
    let scope: EmailSendCapability | null = null;
    render(
      <MessageMailSendScope
        messageId={CARD.messageId}
        metadata={{ [MAIL_SENDS_METADATA_KEY]: await storedRecord() }}
      >
        <Probe onScope={(value) => (scope = value)} />
      </MessageMailSendScope>,
    );
    const found = scope as EmailSendCapability | null;
    expect(found?.state).toBe('none');
    expect(found?.message?.messageId).toBe(CARD.messageId);
    await expect(found?.message?.findSend(0, DRAFT)).resolves.toEqual({
      status: 'sent',
      sentAt: SENT.sentAt,
    });
    await expect(found?.message?.findSend(1, DRAFT)).resolves.toBeNull();
    await expect(
      found?.message?.findSend(0, { ...DRAFT, body: 'Noon on Saturday?' }),
    ).resolves.toBeNull();
  });
});

describe('a send the next turn must know about without a reload', () => {
  const REPLY = [
    '```email',
    'To: friend@example.test',
    'Subject: Lunch',
    '',
    'Noon on Friday?',
    '```',
  ].join('\n');

  function seedConversation() {
    useChatStore
      .getState()
      .setMessages(
        [
          { id: 'u1', role: 'user', content: 'Ask my friend to lunch.' } as Message,
          { id: CARD.messageId, role: 'assistant', content: REPLY } as Message,
        ],
        CONVERSATION_ID,
      );
  }

  function storedReply(): Message | undefined {
    return useChatStore
      .getState()
      .messagesByConversation[CONVERSATION_ID]?.find((message) => message.id === CARD.messageId);
  }

  afterEach(() => {
    useChatStore.getState().clearMessages(CONVERSATION_ID);
  });

  it('puts the send on the answer so the next history says it went', async () => {
    seedConversation();
    sendCapability();
    const { result } = renderHook(() => useMailSendCapability(CONVERSATION_ID));
    await waitFor(() => expect(result.current?.state).toBe('send'));
    if (result.current?.state !== 'send') throw new Error('expected send');

    fetchMock.mockResolvedValueOnce(json({ ...SENT, replayed: false }));
    await result.current.send(DRAFT, CARD);

    const reply = storedReply();
    expect(readMailSendRecords(reply?.metadata)).toEqual([
      expect.objectContaining({ status: 'sent', blockIndex: 0, sentAt: SENT.sentAt }),
    ]);
    expect(reply?.content).toBe(REPLY);

    const history = buildModelHistory(
      useChatStore.getState().messagesByConversation[CONVERSATION_ID] ?? [],
    );
    expect(history.at(-1)).toEqual({
      role: 'user',
      content: `The user sent an email from the email card in the previous assistant reply at ${SENT.sentAt}.`,
    });
  });

  it('says a send of unknown outcome was pressed, never that the email went', async () => {
    seedConversation();
    sendCapability();
    const { result } = renderHook(() => useMailSendCapability(CONVERSATION_ID));
    await waitFor(() => expect(result.current?.state).toBe('send'));
    if (result.current?.state !== 'send') throw new Error('expected send');

    fetchMock.mockResolvedValueOnce(
      json({ error: { code: 'mail_send_outcome_unknown', message: 'unknown' } }, 409),
    );
    await result.current.send(DRAFT, CARD);

    const [record] = readMailSendRecords(storedReply()?.metadata);
    expect(record).toEqual(expect.objectContaining({ status: 'pending', blockIndex: 0 }));
    expect(record?.sentAt).toBeUndefined();
    const history = buildModelHistory(
      useChatStore.getState().messagesByConversation[CONVERSATION_ID] ?? [],
    );
    expect(history.at(-1)).toEqual({
      role: 'user',
      content: `The user pressed Send on the email card in the previous assistant reply at ${record?.claimedAt}; whether that email went out is not known.`,
    });
  });

  it('records a request that never got an answer as a send of unknown outcome', async () => {
    seedConversation();
    sendCapability();
    const { result } = renderHook(() => useMailSendCapability(CONVERSATION_ID));
    await waitFor(() => expect(result.current?.state).toBe('send'));
    if (result.current?.state !== 'send') throw new Error('expected send');

    fetchMock.mockRejectedValueOnce(new TypeError('network'));
    await expect(result.current.send(DRAFT, CARD)).resolves.toEqual({ outcome: 'maybe-sent' });

    expect(readMailSendRecords(storedReply()?.metadata)).toEqual([
      expect.objectContaining({ status: 'pending', blockIndex: 0 }),
    ]);
  });

  it('keeps a send that went as sent when a later attempt has an unknown outcome', async () => {
    seedConversation();
    sendCapability();
    const { result } = renderHook(() => useMailSendCapability(CONVERSATION_ID));
    await waitFor(() => expect(result.current?.state).toBe('send'));
    if (result.current?.state !== 'send') throw new Error('expected send');

    fetchMock.mockResolvedValueOnce(json({ ...SENT, replayed: false }));
    await result.current.send(DRAFT, CARD);
    fetchMock.mockResolvedValueOnce(
      json({ error: { code: 'mail_send_outcome_unknown', message: 'unknown' } }, 409),
    );
    await result.current.send(DRAFT, CARD);

    expect(readMailSendRecords(storedReply()?.metadata)).toEqual([
      expect.objectContaining({ status: 'sent', sentAt: SENT.sentAt }),
    ]);
  });

  it('records nothing on the answer when the send certainly failed', async () => {
    seedConversation();
    sendCapability();
    const { result } = renderHook(() => useMailSendCapability(CONVERSATION_ID));
    await waitFor(() => expect(result.current?.state).toBe('send'));
    if (result.current?.state !== 'send') throw new Error('expected send');

    fetchMock.mockResolvedValueOnce(
      json({ error: { code: 'mail_send_failed', message: 'not sent' } }, 502),
    );
    await expect(result.current.send(DRAFT, CARD)).resolves.toEqual({ outcome: 'not-sent' });

    expect(readMailSendRecords(storedReply()?.metadata)).toEqual([]);
  });
});
