import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

type OAuthAccessModule = typeof import('@/lib/connectors/oauth-access');
type GuardedFetchModule = typeof import('@/lib/url-fetch/guarded-fetch');

const mocks = vi.hoisted(() => ({
  access: vi.fn(),
  fetch: vi.fn(),
}));

vi.mock('@/lib/connectors/oauth-access', async (importOriginal) => ({
  ...(await importOriginal<OAuthAccessModule>()),
  resolveConnectorAccessToken: mocks.access,
}));
vi.mock('@/lib/url-fetch/guarded-fetch', async (importOriginal) => ({
  ...(await importOriginal<GuardedFetchModule>()),
  createDeadline: () => ({ release: vi.fn() }),
  credentialedFetch: mocks.fetch,
}));

import {
  GMAIL_SEND_COMPOSED_EMAIL_ACTION,
  executeGmailAction,
  isGmailActionTool,
} from '../gmail-actions';

const ARGS = {
  to: ['friend@example.test'],
  cc: ['copy@example.test'],
  bcc: ['quiet@example.test'],
  subject: 'Café\r\nBcc: injected@example.test',
  body: 'Noon on Friday?',
};

function sentMessage(): string {
  const init = mocks.fetch.mock.calls[0]?.[1] as { body: string };
  const raw = (JSON.parse(init.body) as { raw: string }).raw;
  return Buffer.from(raw, 'base64url').toString('utf8');
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.access.mockResolvedValue({ status: 'ready', accessToken: 'fixture', tokenType: 'Bearer' });
  mocks.fetch.mockResolvedValue({
    ok: true,
    response: { ok: true, json: async () => ({ id: 'message-1', threadId: 'thread-1' }) },
  });
});

describe('Gmail send_composed_email', () => {
  it('is a Gmail action the shared executor routes', () => {
    expect(isGmailActionTool('gmail', GMAIL_SEND_COMPOSED_EMAIL_ACTION)).toBe(true);
  });

  it('sends one plain-text message with the recipients in its headers', async () => {
    const result = await executeGmailAction('user-1', GMAIL_SEND_COMPOSED_EMAIL_ACTION, ARGS);

    expect(result).toEqual({
      content: JSON.stringify({ sent: true, messageId: 'message-1', threadId: 'thread-1' }),
      isError: false,
    });
    expect(mocks.fetch).toHaveBeenCalledOnce();
    expect(String(mocks.fetch.mock.calls[0]?.[0])).toBe(
      'https://gmail.googleapis.com/gmail/v1/users/me/messages/send',
    );
    const message = sentMessage();
    const [headers, body] = message.split('\r\n\r\n');
    expect(headers?.split('\r\n')).toEqual([
      'To: friend@example.test',
      'Cc: copy@example.test',
      'Bcc: quiet@example.test',
      `Subject: =?UTF-8?B?${Buffer.from('Café Bcc: injected@example.test').toString('base64')}?=`,
      'MIME-Version: 1.0',
      'Content-Type: text/plain; charset="UTF-8"',
      'Content-Transfer-Encoding: base64',
    ]);
    expect(Buffer.from(body?.trim() ?? '', 'base64').toString('utf8')).toBe('Noon on Friday?');
  });

  it.each([
    ['no recipient', { ...ARGS, to: [] }],
    ['an address carrying a header', { ...ARGS, to: ['a@b.test\r\nBcc: x@y.test'] }],
    ['an empty body', { ...ARGS, body: '' }],
  ])('refuses %s without calling Gmail', async (_label, args) => {
    const result = await executeGmailAction('user-1', GMAIL_SEND_COMPOSED_EMAIL_ACTION, args);
    expect(result.isError).toBe(true);
    expect(mocks.fetch).not.toHaveBeenCalled();
  });

  // CONNECTOR-GOOGLE-GMAIL-SEND-SCOPE-UNUSED-01: messages.send accepts gmail.compose, which is
  // what connect and Reconnect request; no flow requests gmail.send.
  it('asks to reconnect with the compose scope when Gmail refuses the grant', async () => {
    mocks.fetch.mockResolvedValue({ ok: true, response: { ok: false, status: 403 } });
    const result = await executeGmailAction('user-1', GMAIL_SEND_COMPOSED_EMAIL_ACTION, ARGS);
    expect(result.isError).toBe(true);
    const payload = JSON.parse(result.content) as { scopes: string[] };
    expect(payload).toMatchObject({
      agi_connector_authorization_required: true,
      reason: 'insufficient_scope',
    });
    expect(payload.scopes).toEqual(['https://www.googleapis.com/auth/gmail.compose']);
  });

  // WEB-MAIL-CARD-SEND-LEAVES-DRAFT-01: the card of a draft the assistant created sends that
  // draft, so the reply stays in its thread and Drafts no longer holds it.
  it('updates and sends the Gmail draft the card stands for, keeping its thread', async () => {
    mocks.fetch
      .mockResolvedValueOnce({
        ok: true,
        response: {
          ok: true,
          json: async () => ({
            id: 'draft-1',
            message: {
              threadId: 'thread-9',
              payload: {
                headers: [
                  { name: 'In-Reply-To', value: '<original@mail.example>' },
                  { name: 'References', value: '<original@mail.example>' },
                ],
              },
            },
          }),
        },
      })
      .mockResolvedValueOnce({ ok: true, response: { ok: true, json: async () => ({}) } })
      .mockResolvedValueOnce({
        ok: true,
        response: { ok: true, json: async () => ({ id: 'message-7', threadId: 'thread-9' }) },
      });

    const result = await executeGmailAction('user-1', GMAIL_SEND_COMPOSED_EMAIL_ACTION, {
      ...ARGS,
      draft_id: 'draft-1',
    });

    expect(JSON.parse(result.content)).toEqual({
      sent: true,
      messageId: 'message-7',
      threadId: 'thread-9',
      draftId: 'draft-1',
    });
    const urls = mocks.fetch.mock.calls.map((call) => String(call[0]));
    expect(urls[0]).toContain('/drafts/draft-1?format=metadata');
    expect(urls[1]).toBe('https://gmail.googleapis.com/gmail/v1/users/me/drafts/draft-1');
    expect(urls[2]).toBe('https://gmail.googleapis.com/gmail/v1/users/me/drafts/send');
    expect(urls.some((url) => url.endsWith('/messages/send'))).toBe(false);
    const update = JSON.parse((mocks.fetch.mock.calls[1]?.[1] as { body: string }).body) as {
      message: { raw: string; threadId: string };
    };
    expect(update.message.threadId).toBe('thread-9');
    const raw = Buffer.from(update.message.raw, 'base64url').toString('utf8');
    expect(raw).toContain('In-Reply-To: <original@mail.example>');
    expect(raw).toContain('To: friend@example.test');
  });

  it('sends a new message when the draft the card named is gone', async () => {
    mocks.fetch
      .mockResolvedValueOnce({ ok: true, response: { ok: false, status: 404 } })
      .mockResolvedValueOnce({
        ok: true,
        response: { ok: true, json: async () => ({ id: 'message-2', threadId: 'thread-2' }) },
      });

    const result = await executeGmailAction('user-1', GMAIL_SEND_COMPOSED_EMAIL_ACTION, {
      ...ARGS,
      draft_id: 'deleted-draft',
    });

    expect(result.isError).toBe(false);
    expect(String(mocks.fetch.mock.calls[1]?.[0])).toBe(
      'https://gmail.googleapis.com/gmail/v1/users/me/messages/send',
    );
  });
});
