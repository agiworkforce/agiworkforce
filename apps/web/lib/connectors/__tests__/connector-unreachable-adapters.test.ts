import { beforeEach, describe, expect, it, vi } from 'vitest';

type OAuthAccessModule = typeof import('@/lib/connectors/oauth-access');
type OAuthRegistryModule = typeof import('@/lib/connectors/oauth-registry');
type GuardedFetchModule = typeof import('@/lib/url-fetch/guarded-fetch');

vi.mock('server-only', () => ({}));

const mocks = vi.hoisted(() => ({
  resolve: vi.fn(),
  provider: vi.fn(),
  fetch: vi.fn(),
}));

vi.mock('@/lib/connectors/oauth-access', async (importOriginal) => ({
  ...(await importOriginal<OAuthAccessModule>()),
  resolveConnectorAccessToken: mocks.resolve,
}));
vi.mock('@/lib/url-fetch/guarded-fetch', async (importOriginal) => ({
  ...(await importOriginal<GuardedFetchModule>()),
  credentialedFetch: mocks.fetch,
}));
vi.mock('@/lib/connectors/oauth-registry', async (importOriginal) => ({
  ...(await importOriginal<OAuthRegistryModule>()),
  getConnectorOAuthProvider: mocks.provider,
}));

import { parseConnectorAuthorizationRequired } from '../connect-required';
import {
  executeGmailAction,
  GMAIL_READ_ATTACHMENTS_ACTION,
  GMAIL_SEND_DRAFT_ACTION,
} from '../gmail-actions';
import {
  executeGraphTool,
  graphAdapterToolNames,
  OUTLOOK_SEND_MAIL_ACTION,
} from '../microsoft-graph';
import { UnansweredConnectorCallError, withUnansweredCallMarked } from '../call-outcome';
import { McpEgressRefusedError } from '@/lib/mcp-egress-policy';

beforeEach(() => {
  vi.clearAllMocks();
  mocks.resolve.mockResolvedValue({ status: 'unreachable' });
  mocks.provider.mockReturnValue({ displayName: 'Outlook' });
});

describe('a transient token refresh failure in the first-party adapters', () => {
  it('tells Outlook users to try again rather than to reconnect', async () => {
    const [toolName] = graphAdapterToolNames('outlook');

    const result = await executeGraphTool('user-1', 'outlook', toolName ?? '', {});

    expect(parseConnectorAuthorizationRequired(result.content)).toBeNull();
    expect(result).toEqual({
      content: "Couldn't reach Outlook just now. It is still connected, so try again in a moment.",
      isError: true,
    });
  });

  it.each([
    [GMAIL_SEND_DRAFT_ACTION, { draft_id: 'draft-1' }],
    [GMAIL_READ_ATTACHMENTS_ACTION, { message_id: 'message-1' }],
  ])('tells Gmail users to try again rather than to reconnect (%s)', async (tool, args) => {
    const callServerTool = vi.fn().mockResolvedValue({ kind: 'unreachable' });
    const result = await executeGmailAction('user-1', tool, args, undefined, callServerTool);

    expect(parseConnectorAuthorizationRequired(result.content)).toBeNull();
    expect(result).toEqual({
      content: "Couldn't reach Gmail just now. It is still connected, so try again in a moment.",
      isError: true,
    });
  });
});

describe('a write whose answer is lost', () => {
  const access = {
    status: 'ready',
    accessToken: 'token',
    tokenType: 'Bearer',
    accountKey: 'default',
    grantedScopes: [],
  };
  const mail = { to: ['friend@example.test'], subject: 'Lunch', body: 'Noon?' };

  beforeEach(() => mocks.resolve.mockResolvedValue(access));

  it.each([
    ['times out', { ok: false, refusal: 'timeout', url: null, detail: '' }],
    ['drops the connection', { ok: false, refusal: 'unreachable', url: null, detail: '' }],
    ['answers 504', { ok: true, response: new Response('', { status: 504 }), url: null }],
  ])('reports an Outlook send as unknown when Microsoft %s', async (_label, outcome) => {
    mocks.fetch.mockResolvedValue(outcome);
    const result = await executeGraphTool('user-1', 'outlook', OUTLOOK_SEND_MAIL_ACTION, mail);

    expect(result).toMatchObject({ isError: true, outcomeUnknown: true });
    expect(result.content).toContain('may already have taken effect');
  });

  it.each([
    ['was never reached', { ok: false, refusal: 'not_connected', url: null, detail: '' }],
    ['refused it', { ok: true, response: new Response('{}', { status: 400 }), url: null }],
  ])('reports an Outlook send as not sent when Microsoft %s', async (_label, outcome) => {
    mocks.fetch.mockResolvedValue(outcome);
    const result = await executeGraphTool('user-1', 'outlook', OUTLOOK_SEND_MAIL_ACTION, mail);

    expect(result.isError).toBe(true);
    expect(result.outcomeUnknown).toBeUndefined();
  });
});

describe('a rejected tools/call', () => {
  it.each([
    [
      'a client timeout',
      Object.assign(new Error('Request timed out'), { code: 'REQUEST_TIMEOUT' }),
    ],
    ['a closed connection', Object.assign(new Error('closed'), { code: 'CONNECTION_CLOSED' })],
    ['a gateway error', Object.assign(new Error('Bad Gateway'), { status: 502 })],
    ['a dropped request', new McpEgressRefusedError('unreachable', 'reset')],
  ])('may have run after %s', async (_label, error) => {
    await expect(withUnansweredCallMarked(Promise.reject(error))).rejects.toBeInstanceOf(
      UnansweredConnectorCallError,
    );
  });

  it.each([
    ['the host was never reached', new McpEgressRefusedError('not_connected', 'lookup')],
    ['the address is refused', new McpEgressRefusedError('blocked_host', 'private')],
    ['the server refused it', Object.assign(new Error('Bad Request'), { status: 400 })],
    ['the sign-in was refused', Object.assign(new Error('Unauthorized'), { status: 401 })],
    ['the client was not connected', Object.assign(new Error('x'), { code: 'NOT_CONNECTED' })],
  ])('did not run when %s', async (_label, error) => {
    await expect(withUnansweredCallMarked(Promise.reject(error))).rejects.toBe(error);
  });
});
