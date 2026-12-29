import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ resolve: vi.fn(), ingest: vi.fn(), call: vi.fn() }));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
type TypesModule = typeof import('@agiworkforce/types');
type OauthAccessModule = typeof import('@/lib/connectors/oauth-access');

vi.mock('@agiworkforce/types', async (importOriginal) => ({
  ...(await importOriginal<TypesModule>()),
  connectorsReleased: () => true,
}));
vi.mock('@/lib/connectors/oauth-access', async (importOriginal) => ({
  ...(await importOriginal<OauthAccessModule>()),
  resolveConnectorAccessToken: mocks.resolve,
}));
vi.mock('@/lib/user-connector-tools', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  callConnectorServerTool: mocks.call,
}));
vi.mock('../trigger-ingest', () => ({ ingestTriggerEvent: mocks.ingest }));

import { readGmailNotice } from '../gmail-watch';

const ROW = {
  id: '11111111-1111-4111-8111-111111111111',
  user_id: 'user-1',
  organization_id: null,
  task_id: '22222222-2222-4222-8222-222222222222',
  name: 'Inbox',
  source: 'gmail',
  event_types: ['message.received'],
  source_account: 'person@example.com',
  conditions: [],
  debounce_seconds: 0,
  max_attempts: 5,
  is_enabled: true,
  verification_status: 'verified',
  verified_at: '2026-09-17T00:00:00.000Z',
  last_fired_at: null,
  created_at: '2026-09-17T00:00:00.000Z',
  updated_at: '2026-09-17T00:00:00.000Z',
  watch_history_id: '100',
};

/** What the Gmail MCP server's get_message answers in its MINIMAL format (reference, 2026-11-26). */
const MESSAGE = {
  id: 'm1',
  snippet: 'hi &amp; welcome',
  subject: 'Invoice 12',
  sender: 'billing@example.com',
  toRecipients: ['person@example.com', 'team@example.com'],
  date: '2026-09-18T07:30:00Z',
  labelIds: ['INBOX', 'UNREAD'],
  addressDisplayNames: [{ emailAddress: 'billing@example.com', displayName: 'Billing Desk' }],
};

function serverReply(record: Record<string, unknown>) {
  return { kind: 'result', result: { structuredContent: record, content: [] } };
}

function serverError(text: string) {
  return { kind: 'result', result: { isError: true, content: [{ type: 'text', text }] } };
}

function gmailResponses(ids: readonly string[] = ['m1']) {
  return vi.fn(async (_url: string) => ({
    ok: true,
    status: 200,
    json: async () => ({
      history: ids.map((id, index) => ({
        id: String(101 + index),
        messagesAdded: [{ message: { id, threadId: `thread-${id}` } }],
      })),
      historyId: '110',
    }),
  }));
}

const NOTICE = { emailAddress: 'person@example.com', historyId: '110' };

function database() {
  const execute = vi.fn(async () => 1);
  return { db: { query: vi.fn(async () => [ROW]), execute } as never, execute };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.resolve.mockResolvedValue({ status: 'ready', accessToken: 'token', grantedScopes: [] });
  mocks.call.mockResolvedValue(serverReply(MESSAGE));
  mocks.ingest.mockResolvedValue([{ triggerId: ROW.id, outcome: 'enqueued', detail: null }]);
  vi.stubGlobal('fetch', gmailResponses());
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('readGmailNotice when a message could not be queued', () => {
  it('asks for redelivery and keeps the history position so the message is read again', async () => {
    mocks.ingest.mockResolvedValue([
      { triggerId: ROW.id, outcome: 'failed', detail: 'The run could not be queued: down' },
    ]);
    const { db, execute } = database();

    const outcome = await readGmailNotice(db, {
      emailAddress: 'person@example.com',
      historyId: '102',
    });

    expect(outcome.retry).toBe(true);
    expect(execute).not.toHaveBeenCalled();
  });

  it('moves the history position forward once every message was queued', async () => {
    mocks.ingest.mockResolvedValue([{ triggerId: ROW.id, outcome: 'enqueued', detail: null }]);
    const { db, execute } = database();

    const outcome = await readGmailNotice(db, {
      emailAddress: 'person@example.com',
      historyId: '102',
    });

    expect(outcome).toMatchObject({ retry: false, queued: 1 });
    expect(execute).toHaveBeenCalledTimes(1);
  });
});

describe('where a trigger reads new mail (CONNECTOR-GMAIL-DIRECT-REST-01)', () => {
  it("reads the message through Google's Gmail server and only its id over REST", async () => {
    const { db } = database();

    await readGmailNotice(db, NOTICE);

    const urls = vi.mocked(fetch).mock.calls.map(([url]) => String(url));
    expect(urls).toHaveLength(1);
    expect(urls[0]).toContain('/history?');
    expect(mocks.call).toHaveBeenCalledExactlyOnceWith('user-1', 'gmail', 'get_message', {
      messageId: 'm1',
      messageFormat: 'MINIMAL',
    });
  });

  it('hands the routine the same fields as before', async () => {
    const { db } = database();

    await readGmailNotice(db, NOTICE);

    expect(mocks.ingest).toHaveBeenCalledExactlyOnceWith(
      db,
      expect.objectContaining({
        deliveryId: 'm1',
        occurredAt: '2026-09-18T07:30:00.000Z',
        data: {
          mailbox: 'person@example.com',
          messageId: 'm1',
          threadId: 'thread-m1',
          from: 'Billing Desk <billing@example.com>',
          to: 'person@example.com, team@example.com',
          subject: 'Invoice 12',
          snippet: 'hi & welcome',
          labels: ['INBOX', 'UNREAD'],
        },
      }),
    );
  });

  it('goes past a message Google holds back and still runs for the next one', async () => {
    vi.stubGlobal('fetch', gmailResponses(['m1', 'm2']));
    mocks.call.mockResolvedValueOnce(serverError('Filtered: internal policy'));
    const { db, execute } = database();

    const outcome = await readGmailNotice(db, NOTICE);

    expect(outcome).toMatchObject({ retry: false, queued: 1 });
    expect(mocks.ingest).toHaveBeenCalledExactlyOnceWith(
      db,
      expect.objectContaining({ deliveryId: 'm2' }),
    );
    expect(execute).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['cannot be reached', { kind: 'unreachable' }],
    ['did not answer', { kind: 'refused', content: 'no answer', outcomeUnknown: true }],
    ['is out of quota', serverError('RESOURCE_EXHAUSTED: Quota exceeded')],
  ])('asks for redelivery and keeps its place when the server %s', async (_label, reply) => {
    mocks.call.mockResolvedValue(reply);
    const { db, execute } = database();

    expect((await readGmailNotice(db, NOTICE)).retry).toBe(true);
    expect(mocks.ingest).not.toHaveBeenCalled();
    expect(execute).not.toHaveBeenCalled();
  });

  it('asks the owner to reconnect when the server refuses the sign-in', async () => {
    mocks.call.mockResolvedValue({ kind: 'authorization', reason: 'authorization_expired' });
    const { db, execute } = database();

    expect((await readGmailNotice(db, NOTICE)).retry).toBe(false);
    const statements = vi.mocked((db as { query: () => unknown }).query).mock.calls as unknown[][];
    expect(statements.at(-1)?.[1]).toContain('Reconnect Gmail in Connectors, then try again.');
    expect(execute).not.toHaveBeenCalled();
  });
});
