import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { exchangeSlackOpenIdCode, isFullSlackWorkspaceMember } from './slack-api';

const credentials = { clientId: 'client-1', clientSecret: 'secret' };
const NOW = 1_800_000_000;

function idToken(claims: Record<string, unknown>): string {
  const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
  return `${encode({ alg: 'RS256' })}.${encode(claims)}.signature`;
}

function claims(overrides: Record<string, unknown> = {}) {
  return {
    iss: 'https://slack.com',
    aud: 'client-1',
    sub: 'U1',
    exp: NOW + 300,
    nonce: 'nonce-1',
    'https://slack.com/user_id': 'U1',
    'https://slack.com/team_id': 'T1',
    ...overrides,
  };
}

let fetchMock: ReturnType<typeof vi.fn>;

function slackReplies(payload: Record<string, unknown>) {
  fetchMock.mockResolvedValue(Response.json(payload));
}

beforeEach(() => {
  fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function exchange() {
  return exchangeSlackOpenIdCode({
    credentials,
    code: 'code-1',
    redirectUri: 'https://app.example.com/api/slack/oauth/callback/link',
    nonce: 'nonce-1',
    issuer: 'https://slack.com',
    nowSeconds: NOW,
  });
}

describe('Sign in with Slack', () => {
  it('names the Slack user and workspace the ID token proves', async () => {
    slackReplies({ ok: true, access_token: 'xoxp-user', id_token: idToken(claims()) });

    await expect(exchange()).resolves.toEqual({ slackUserId: 'U1', teamId: 'T1' });

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://slack.com/api/openid.connect.token');
    expect(new Headers(init.headers).has('authorization')).toBe(false);
    const body = new URLSearchParams(String(init.body));
    expect(Object.fromEntries(body)).toEqual({
      code: 'code-1',
      redirect_uri: 'https://app.example.com/api/slack/oauth/callback/link',
      grant_type: 'authorization_code',
      client_id: 'client-1',
      client_secret: 'secret',
    });
  });

  it.each([
    ['another nonce', { nonce: 'nonce-2' }],
    ['another audience', { aud: 'client-2' }],
    ['another issuer', { iss: 'https://evil.example' }],
    ['an expired token', { exp: NOW - 1 }],
    ['no Slack user claim', { 'https://slack.com/user_id': undefined }],
    ['no Slack team claim', { 'https://slack.com/team_id': undefined }],
  ])('refuses an ID token with %s', async (_label, overrides) => {
    slackReplies({ ok: true, id_token: idToken(claims(overrides)) });
    await expect(exchange()).rejects.toThrow('invalid_id_token');
  });

  it('refuses a response with no ID token', async () => {
    slackReplies({ ok: true, access_token: 'xoxp-user' });
    await expect(exchange()).rejects.toThrow('unexpected_response');
  });
});

describe('Slack workspace membership', () => {
  function member(overrides: Record<string, unknown> = {}) {
    return { id: 'U1', team_id: 'T1', deleted: false, is_restricted: false, ...overrides };
  }

  it('accepts an active full member of the workspace', async () => {
    slackReplies({ ok: true, user: member() });
    await expect(
      isFullSlackWorkspaceMember('xoxb-test', { userId: 'U1', teamId: 'T1' }),
    ).resolves.toBe(true);
  });

  it.each([
    ['a guest', { is_restricted: true }],
    ['a single-channel guest', { is_ultra_restricted: true }],
    ['a stranger', { is_stranger: true }],
    ['a deactivated account', { deleted: true }],
    ['a bot', { is_bot: true }],
    ['a Slack Connect user from another workspace', { team_id: 'T9' }],
    ['a user Slack names without a workspace', { team_id: undefined }],
  ])('refuses %s', async (_label, overrides) => {
    slackReplies({ ok: true, user: member(overrides) });
    await expect(
      isFullSlackWorkspaceMember('xoxb-test', { userId: 'U1', teamId: 'T1' }),
    ).resolves.toBe(false);
  });

  it('refuses a user Slack cannot find', async () => {
    slackReplies({ ok: false, error: 'user_not_found' });
    await expect(
      isFullSlackWorkspaceMember('xoxb-test', { userId: 'U1', teamId: 'T1' }),
    ).resolves.toBe(false);
  });

  it('throws when Slack cannot answer, so the caller does not decide on a guess', async () => {
    fetchMock.mockResolvedValue(new Response('', { status: 503 }));
    await expect(
      isFullSlackWorkspaceMember('xoxb-test', { userId: 'U1', teamId: 'T1' }),
    ).rejects.toThrow('http_503');
  });
});
