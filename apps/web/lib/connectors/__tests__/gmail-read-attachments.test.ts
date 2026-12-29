import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

type OAuthAccessModule = typeof import('@/lib/connectors/oauth-access');
type GuardedFetchModule = typeof import('@/lib/url-fetch/guarded-fetch');

const mocks = vi.hoisted(() => ({ access: vi.fn(), fetch: vi.fn(), call: vi.fn() }));

vi.mock('@/lib/connectors/oauth-access', async (importOriginal) => ({
  ...(await importOriginal<OAuthAccessModule>()),
  resolveConnectorAccessToken: mocks.access,
}));
vi.mock('@/lib/url-fetch/guarded-fetch', async (importOriginal) => ({
  ...(await importOriginal<GuardedFetchModule>()),
  credentialedFetch: mocks.fetch,
}));

import { executeGmailAction, GMAIL_READ_ATTACHMENTS_ACTION } from '../gmail-actions';
import { parseConnectorAuthorizationRequired } from '../connect-required';

const NOTES = { id: 'att-1', filename: 'notes.txt', mimeType: 'text/plain', partId: '1' };

function message(attachments: unknown[]) {
  return {
    kind: 'result',
    result: { structuredContent: { id: 'm1', subject: 'Notes', attachments }, content: [] },
  };
}

function file(text: string | Buffer): { ok: true; response: Response } {
  const data = Buffer.from(text).toString('base64url');
  return { ok: true, response: Response.json({ size: data.length, data }) };
}

const read = () =>
  executeGmailAction(
    'user-1',
    GMAIL_READ_ATTACHMENTS_ACTION,
    { message_id: 'm1' },
    undefined,
    mocks.call,
  );

beforeEach(() => {
  vi.resetAllMocks();
  mocks.access.mockResolvedValue({ status: 'ready', accessToken: 'token', tokenType: 'Bearer' });
  mocks.call.mockResolvedValue(message([NOTES]));
  mocks.fetch.mockImplementation(async () => file('Bring the <b>plan</b>'));
});

describe('read_attachments (CONNECTOR-GMAIL-DIRECT-REST-01)', () => {
  it('asks the Gmail server what is attached and REST only for the file', async () => {
    const result = await read();

    expect(mocks.call).toHaveBeenCalledExactlyOnceWith('get_message', {
      messageId: 'm1',
      messageFormat: 'PLAIN_TEXT',
    });
    expect(mocks.fetch.mock.calls.map(([url]) => String(url))).toEqual([
      'https://gmail.googleapis.com/gmail/v1/users/me/messages/m1/attachments/att-1',
    ]);
    expect(result.isError).toBe(false);
    expect(result.content).toContain('notes.txt (text/plain):\nBring the &lt;b>plan&lt;/b>');
  });

  it('calls no REST method for a message with nothing attached', async () => {
    mocks.call.mockResolvedValue(message([]));

    expect(await read()).toEqual({ content: 'This message has no attachments.', isError: false });
    expect(mocks.fetch).not.toHaveBeenCalled();
  });

  it('reads five files and says how many it left', async () => {
    mocks.call.mockResolvedValue(
      message(Array.from({ length: 7 }, (_, index) => ({ ...NOTES, id: `att-${index}` }))),
    );

    expect((await read()).content).toContain('2 more attachment(s) were not read.');
    expect(mocks.fetch).toHaveBeenCalledTimes(5);
  });

  it('names a file that is too large or that Gmail does not offer, and reads the rest', async () => {
    mocks.call.mockResolvedValue(
      message([
        { ...NOTES, filename: 'huge.txt' },
        { filename: 'inline.txt', mimeType: 'text/plain' },
        { ...NOTES, id: 'att-2' },
      ]),
    );
    mocks.fetch.mockImplementationOnce(async () => file(Buffer.alloc(10_485_761)));

    const { content } = await read();

    expect(content).toContain('huge.txt (text/plain): too large to read.');
    expect(content).toContain('inline.txt (text/plain): Gmail did not offer this file');
    expect(content).toContain('notes.txt (text/plain):\nBring the');
  });

  it('asks for a new sign-in when Gmail refuses the token for the file', async () => {
    mocks.fetch.mockResolvedValue({ ok: true, response: new Response('', { status: 401 }) });

    expect(parseConnectorAuthorizationRequired((await read()).content)).toMatchObject({
      connectorId: 'gmail',
      reason: 'authorization_expired',
    });
  });

  it('does not speak of a draft when the server gives no answer', async () => {
    mocks.call.mockResolvedValue({ kind: 'refused', content: 'x', outcomeUnknown: true });

    expect(await read()).toEqual({
      content: 'Gmail did not answer, so the message was not read. Try again.',
      isError: true,
    });
  });
});
