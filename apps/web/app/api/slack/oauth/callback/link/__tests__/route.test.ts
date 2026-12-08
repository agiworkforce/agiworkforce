import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
type SlackConfigModule = typeof import('@/lib/slack/slack-config');
type SlackLinksModule = typeof import('@/lib/slack/slack-links');

vi.mock('server-only', () => ({}));

const mocks = vi.hoisted(() => {
  class SlackLinkConflictError extends Error {}
  return {
    SlackLinkConflictError,
    getUserScopedDb: vi.fn(),
    isAuthGateRefusal: vi.fn(),
    unauthorizedResponseFor: vi.fn(),
    withRateLimit: vi.fn(),
    cookieGet: vi.fn(),
    cookieSet: vi.fn(),
    exchangeSlackOpenIdCode: vi.fn(),
    postSlackMessage: vi.fn(),
    readSlackUser: vi.fn(),
    slackAppOrigin: vi.fn(),
    slackAppCredentials: vi.fn(),
    isSlackAppConfigured: vi.fn(),
    findSlackInstallationById: vi.fn(),
    previewSlackLinkRequest: vi.fn(),
    consumeSlackLinkRequest: vi.fn(),
    linkSlackAccount: vi.fn(),
    resolveOrganizationMembershipId: vi.fn(),
    slackPlanAllowed: vi.fn(),
    emitIdentitySecurityEvent: vi.fn(),
    serviceDb: { query: vi.fn() },
  };
});

vi.mock('next/headers', () => ({
  cookies: vi.fn(async () => ({ get: mocks.cookieGet, set: mocks.cookieSet })),
}));
vi.mock('@/lib/api-auth-response', () => ({
  isAuthGateRefusal: mocks.isAuthGateRefusal,
  unauthorizedResponseFor: mocks.unauthorizedResponseFor,
}));
vi.mock('@/lib/rate-limit', async (importOriginal) => ({
  ...(await importOriginal<RateLimitModule>()),
  withRateLimit: mocks.withRateLimit,
}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/server/rls-db', async (importOriginal) => ({
  ...(await importOriginal<RlsDbModule>()),
  getUserScopedDb: mocks.getUserScopedDb,
}));
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<NeonDbModule>()),
  getNeonDb: vi.fn(() => mocks.serviceDb),
}));
vi.mock('@/lib/services/active-workspace-service', async (importOriginal) => ({
  ...(await importOriginal<ActiveWorkspaceServiceModule>()),
  resolveOrganizationMembershipId: mocks.resolveOrganizationMembershipId,
}));
vi.mock('@/lib/services/identity-events', async (importOriginal) => ({
  ...(await importOriginal<IdentityEventsModule>()),
  emitIdentitySecurityEvent: mocks.emitIdentitySecurityEvent,
}));
vi.mock('@/lib/slack/slack-api', async (importOriginal) => ({
  ...(await importOriginal<SlackApiModule>()),
  exchangeSlackOpenIdCode: mocks.exchangeSlackOpenIdCode,
  postSlackMessage: mocks.postSlackMessage,
  readSlackUser: mocks.readSlackUser,
}));
vi.mock('@/lib/slack/slack-config', async (importOriginal) => ({
  ...(await importOriginal<SlackConfigModule>()),
  isSlackAppConfigured: mocks.isSlackAppConfigured,
  slackAppOrigin: mocks.slackAppOrigin,
  slackAppCredentials: mocks.slackAppCredentials,
}));
vi.mock('@/lib/slack/slack-installations', async (importOriginal) => ({
  ...(await importOriginal<SlackInstallationsModule>()),
  findSlackInstallationById: mocks.findSlackInstallationById,
}));
vi.mock('@/lib/slack/slack-links', async (importOriginal) => {
  const actual = await importOriginal<SlackLinksModule>();
  return {
    decodeSlackLinkState: actual.decodeSlackLinkState,
    encodeSlackLinkState: actual.encodeSlackLinkState,
    SlackLinkConflictError: mocks.SlackLinkConflictError,
    consumeSlackLinkRequest: mocks.consumeSlackLinkRequest,
    linkSlackAccount: mocks.linkSlackAccount,
    previewSlackLinkRequest: mocks.previewSlackLinkRequest,
  };
});
vi.mock('@/lib/slack/slack-messages', async (importOriginal) => ({
  ...(await importOriginal<SlackMessagesModule>()),
  linkedMessage: vi.fn(() => ({ text: 'Linked', blocks: [] })),
}));
vi.mock('@/lib/slack/slack-settings', async (importOriginal) => ({
  ...(await importOriginal<SlackSettingsModule>()),
  slackPlanAllowed: mocks.slackPlanAllowed,
}));

import { encodeSlackLinkState } from '@/lib/slack/slack-links';

import { GET } from '../route';
type RateLimitModule = typeof import('@/lib/rate-limit');
type LoggerModule = typeof import('@/lib/logger');
type RlsDbModule = typeof import('@/lib/server/rls-db');
type NeonDbModule = typeof import('@/lib/server/neon-db');
type ActiveWorkspaceServiceModule = typeof import('@/lib/services/active-workspace-service');
type IdentityEventsModule = typeof import('@/lib/services/identity-events');
type SlackApiModule = typeof import('@/lib/slack/slack-api');
type SlackInstallationsModule = typeof import('@/lib/slack/slack-installations');
type SlackMessagesModule = typeof import('@/lib/slack/slack-messages');
type SlackSettingsModule = typeof import('@/lib/slack/slack-settings');

const ORIGIN = 'https://app.example.com';
const ORG = '11111111-1111-4111-8111-111111111111';
const TOKEN = 'a'.repeat(43);
const STATE = 's'.repeat(43);
const NONCE = 'n'.repeat(43);
const credentials = { clientId: 'client-1', clientSecret: 'secret' };
const orgDb = { query: vi.fn() };
const requestDb = { query: vi.fn(), withOrg: vi.fn(() => orgDb) };
const installation = { id: 'inst-1', teamId: 'T1', teamName: 'Acme', botToken: 'xoxb-test' };
const pending = {
  installationId: 'inst-1',
  teamId: 'T1',
  teamName: 'Acme',
  slackUserId: 'U1',
  expiresAt: '2026-12-05T01:00:00.000Z',
};

function storedCookie(organizationId: string | null = ORG, userId = 'user-1'): { value: string } {
  const value = encodeSlackLinkState({ state: STATE, nonce: NONCE, token: TOKEN, organizationId });
  return { value: `${value}.${userId}` };
}

function request(params: Record<string, string> = { state: STATE, code: 'code-1' }): NextRequest {
  const url = new URL(`${ORIGIN}/api/slack/oauth/callback/link`);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  return new NextRequest(url);
}

function resultOf(response: Response): string | null {
  const location = new URL(response.headers.get('location') ?? '');
  expect(location.pathname).toBe('/slack/link');
  expect(location.searchParams.get('token')).toBeNull();
  return location.searchParams.get('result');
}

describe('GET /api/slack/oauth/callback/link', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getUserScopedDb.mockResolvedValue({
      db: requestDb,
      userId: 'user-1',
      organizationId: ORG,
    });
    mocks.isAuthGateRefusal.mockReturnValue(false);
    mocks.withRateLimit.mockResolvedValue(null);
    mocks.slackAppOrigin.mockReturnValue(ORIGIN);
    mocks.slackAppCredentials.mockReturnValue(credentials);
    mocks.isSlackAppConfigured.mockReturnValue(true);
    mocks.cookieGet.mockImplementation((name: string) =>
      name === '__Host-slack_link_state' ? storedCookie() : undefined,
    );
    mocks.exchangeSlackOpenIdCode.mockResolvedValue({ slackUserId: 'U1', teamId: 'T1' });
    mocks.previewSlackLinkRequest.mockResolvedValue(pending);
    mocks.consumeSlackLinkRequest.mockResolvedValue(pending);
    mocks.resolveOrganizationMembershipId.mockResolvedValue('membership-1');
    mocks.slackPlanAllowed.mockResolvedValue(true);
    mocks.findSlackInstallationById.mockResolvedValue(installation);
    mocks.readSlackUser.mockResolvedValue({ displayName: 'Ada' });
    mocks.linkSlackAccount.mockResolvedValue('link-1');
    mocks.postSlackMessage.mockResolvedValue(undefined);
    mocks.emitIdentitySecurityEvent.mockResolvedValue({ signals: [] });
  });

  it('links the Slack user Slack signed in, in the chosen workspace', async () => {
    const response = await GET(request());

    expect(resultOf(response)).toBe('linked');
    expect(response.headers.get('cache-control')).toContain('no-store');
    expect(mocks.exchangeSlackOpenIdCode).toHaveBeenCalledWith({
      credentials,
      code: 'code-1',
      redirectUri: `${ORIGIN}/api/slack/oauth/callback/link`,
      nonce: NONCE,
      issuer: 'https://slack.com',
    });
    expect(mocks.consumeSlackLinkRequest).toHaveBeenCalledWith(mocks.serviceDb, TOKEN, {
      slackUserId: 'U1',
      teamId: 'T1',
    });
    expect(requestDb.withOrg).toHaveBeenCalledWith(ORG);
    expect(mocks.linkSlackAccount).toHaveBeenCalledWith(orgDb, {
      userId: 'user-1',
      organizationId: ORG,
      installationId: 'inst-1',
      slackUserId: 'U1',
      slackUserName: 'Ada',
    });
    expect(mocks.emitIdentitySecurityEvent).toHaveBeenCalledTimes(1);
    expect(mocks.emitIdentitySecurityEvent).toHaveBeenCalledWith(
      mocks.serviceDb,
      expect.objectContaining({
        userId: 'user-1',
        event: 'slack_account_linked',
        noticeRef: 'link-1',
        organizationId: ORG,
        context: expect.stringContaining('Ada in Acme'),
        detail: expect.objectContaining({ resourceId: 'link-1', subjectRef: 'T1:U1' }),
      }),
    );
    expect(mocks.postSlackMessage).toHaveBeenCalledWith(
      'xoxb-test',
      expect.objectContaining({ channel: 'U1' }),
    );
    expect(mocks.cookieSet).toHaveBeenCalledWith(
      expect.objectContaining({ name: '__Host-slack_link_state', value: '', maxAge: 0 }),
    );
  });

  it.each([
    ['another Slack user', { slackUserId: 'U2', teamId: 'T1' }],
    ['another Slack workspace', { slackUserId: 'U1', teamId: 'T9' }],
  ])('refuses a sign-in by %s and leaves the link token unused', async (_label, signedIn) => {
    mocks.exchangeSlackOpenIdCode.mockResolvedValue(signedIn);

    const response = await GET(request());

    expect(resultOf(response)).toBe('mismatch');
    expect(mocks.consumeSlackLinkRequest).not.toHaveBeenCalled();
    expect(mocks.linkSlackAccount).not.toHaveBeenCalled();
    expect(mocks.emitIdentitySecurityEvent).not.toHaveBeenCalled();
    expect(mocks.postSlackMessage).not.toHaveBeenCalled();
  });

  it('reports a cancelled sign-in and uses nothing', async () => {
    const response = await GET(request({ error: 'access_denied', state: STATE }));
    expect(resultOf(response)).toBe('denied');
    expect(mocks.exchangeSlackOpenIdCode).not.toHaveBeenCalled();
  });

  it('refuses a state that does not match the cookie', async () => {
    const response = await GET(request({ state: 'x'.repeat(43), code: 'code-1' }));
    expect(resultOf(response)).toBe('invalid_state');
    expect(mocks.exchangeSlackOpenIdCode).not.toHaveBeenCalled();
  });

  it('refuses a state cookie bound to another AGI account', async () => {
    mocks.cookieGet.mockImplementation((name: string) =>
      name === '__Host-slack_link_state' ? storedCookie(ORG, 'user-2') : undefined,
    );
    const response = await GET(request());
    expect(resultOf(response)).toBe('invalid_state');
    expect(mocks.exchangeSlackOpenIdCode).not.toHaveBeenCalled();
  });

  it('ignores a state cookie without the host prefix', async () => {
    mocks.cookieGet.mockImplementation((name: string) =>
      name === 'slack_link_state' ? storedCookie() : undefined,
    );
    const response = await GET(request());
    expect(resultOf(response)).toBe('invalid_state');
    expect(mocks.exchangeSlackOpenIdCode).not.toHaveBeenCalled();
  });

  it('reports a sign-in Slack could not complete', async () => {
    mocks.exchangeSlackOpenIdCode.mockRejectedValue(new Error('invalid_id_token'));
    const response = await GET(request());
    expect(resultOf(response)).toBe('failed');
    expect(mocks.consumeSlackLinkRequest).not.toHaveBeenCalled();
  });

  it('reports an expired link', async () => {
    mocks.previewSlackLinkRequest.mockResolvedValue(null);
    const response = await GET(request());
    expect(resultOf(response)).toBe('expired');
    expect(mocks.linkSlackAccount).not.toHaveBeenCalled();
  });

  it('reports a link used up between the check and the claim', async () => {
    mocks.consumeSlackLinkRequest.mockResolvedValue(null);
    const response = await GET(request());
    expect(resultOf(response)).toBe('expired');
    expect(mocks.linkSlackAccount).not.toHaveBeenCalled();
    expect(mocks.emitIdentitySecurityEvent).not.toHaveBeenCalled();
  });

  it('refuses a workspace the caller is not a member of, keeping the token', async () => {
    mocks.resolveOrganizationMembershipId.mockResolvedValue(null);
    const response = await GET(request());
    expect(resultOf(response)).toBe('not_allowed');
    expect(mocks.resolveOrganizationMembershipId).toHaveBeenCalledWith(requestDb, 'user-1', ORG);
    expect(mocks.consumeSlackLinkRequest).not.toHaveBeenCalled();
  });

  it('refuses a workspace whose plan does not include Slack, keeping the token', async () => {
    mocks.slackPlanAllowed.mockResolvedValue(false);
    const response = await GET(request());
    expect(resultOf(response)).toBe('not_allowed');
    expect(mocks.consumeSlackLinkRequest).not.toHaveBeenCalled();
  });

  it('reports a Slack account linked to another AGI account and raises no notice', async () => {
    mocks.linkSlackAccount.mockRejectedValue(new mocks.SlackLinkConflictError('taken'));
    const response = await GET(request());
    expect(resultOf(response)).toBe('conflict');
    expect(mocks.emitIdentitySecurityEvent).not.toHaveBeenCalled();
  });

  it('links a personal account without a membership check', async () => {
    mocks.cookieGet.mockImplementation((name: string) =>
      name === '__Host-slack_link_state' ? storedCookie(null) : undefined,
    );
    const response = await GET(request());
    expect(resultOf(response)).toBe('linked');
    expect(mocks.resolveOrganizationMembershipId).not.toHaveBeenCalled();
    expect(mocks.slackPlanAllowed).toHaveBeenCalledWith(orgDb, 'user-1', null);
  });

  it('redirects a signed out browser to login', async () => {
    mocks.getUserScopedDb.mockRejectedValue(new Error('no session'));
    const response = await GET(request());
    expect(new URL(response.headers.get('location') ?? '').pathname).toBe('/login');
    expect(mocks.exchangeSlackOpenIdCode).not.toHaveBeenCalled();
  });
});
