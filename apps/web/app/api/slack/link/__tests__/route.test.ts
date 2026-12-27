import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

vi.mock('server-only', () => ({}));

const mocks = vi.hoisted(() => {
  class SlackLinkConflictError extends Error {}
  return {
    SlackLinkConflictError,
    getUserScopedDb: vi.fn(),
    requireCsrfToken: vi.fn(),
    withRateLimit: vi.fn(),
    emitIdentitySecurityEvent: vi.fn(),
    postSlackMessage: vi.fn(),
    readSlackUser: vi.fn(),
    isSlackAppConfigured: vi.fn(),
    slackAppOrigin: vi.fn(),
    findSlackInstallationById: vi.fn(),
    consumeSlackLinkRequest: vi.fn(),
    linkSlackAccount: vi.fn(),
    previewSlackLinkRequest: vi.fn(),
    resolveOrganizationMembershipId: vi.fn(),
    listSlackLinkWorkspaces: vi.fn(),
    slackPlanAllowed: vi.fn(),
    serviceDb: { query: vi.fn() },
    slackAppCredentials: vi.fn(),
    cookieSet: vi.fn(),
  };
});

vi.mock('next/headers', () => ({
  cookies: vi.fn(async () => ({ get: vi.fn(), set: mocks.cookieSet })),
}));

vi.mock('@/lib/rate-limit', () => ({
  REDIS_OUTAGE_POLICY_ENV: 'AGI_RATE_LIMIT_REDIS_OUTAGE_POLICY',
  acquireManagedTurnSlot: vi.fn(),
  checkRateLimit: vi.fn(),
  clientIpRateLimitIdentifier: vi.fn(),
  getClientIpForRateLimit: vi.fn(),
  isSharedStoreQuotaExhausted: vi.fn(),
  rateLimitConfigs: vi.fn(),
  readManagedTurnSlots: vi.fn(),
  resolveRedisOutagePolicy: vi.fn(),
  resolveTierRateLimit: vi.fn(),
  withRateLimitHandler: vi.fn(),
  withRateLimit: mocks.withRateLimit,
}));
vi.mock('@/lib/csrf', () => ({
  generateCsrfToken: vi.fn(),
  getOrCreateAnonSession: vi.fn(),
  getSessionIdFromRequest: vi.fn(),
  isBearerTokenValid: vi.fn(),
  readCookie: vi.fn(),
  resetCsrfCache: vi.fn(),
  validateCsrfFromRequest: vi.fn(),
  verifyCsrfToken: vi.fn(),
  requireCsrfToken: mocks.requireCsrfToken,
}));
vi.mock('@/lib/logger', () => ({
  PINO_LEVELS: vi.fn(),
  loggerOptions: vi.fn(),
  resolveLogLevel: vi.fn(),
  shouldUsePrettyLogTransport: vi.fn(),
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/server/rls-db', () => ({
  ACTIVE_ORG_HEADER: vi.fn(),
  getCurrentUserRlsDb: vi.fn(),
  getVerifiedBearerUserScopedDb: vi.fn(),
  getUserScopedDb: mocks.getUserScopedDb,
}));
vi.mock('@/lib/server/neon-db', () => ({
  getStripeWebhookDb: vi.fn(),
  getNeonDb: vi.fn(() => mocks.serviceDb),
}));
vi.mock('@/lib/services/identity-events', () => ({
  ACCOUNT_COMPROMISE_SUPPORT_PATH: '/support',
  IDENTITY_SECURITY_EVENT_KEYS: [],
  IDENTITY_SECURITY_EVENTS: {},
  identitySecurityEventSpec: vi.fn(),
  emitIdentitySecurityEvent: mocks.emitIdentitySecurityEvent,
  respondToAccountCompromise: vi.fn(),
  handleIdentitySecurityEvent: vi.fn(),
  readOpenCompromiseResponse: vi.fn(),
  resolveCompromiseResponse: vi.fn(),
  readLatestCompromiseOpenedAt: vi.fn(),
}));
vi.mock('@/lib/slack/slack-api', () => ({
  SlackApiError: class SlackApiError extends Error {},
  exchangeSlackOAuthCode: vi.fn(),
  isSlackTokenRevoked: vi.fn(),
  postSlackEphemeral: vi.fn(),
  readSlackHistory: vi.fn(),
  readSlackThread: vi.fn(),
  revokeSlackToken: vi.fn(),
  setSlackReaction: vi.fn(),
  postSlackMessage: mocks.postSlackMessage,
  readSlackUser: mocks.readSlackUser,
}));
vi.mock('@/lib/slack/slack-config', async (importOriginal) => ({
  ...(await importOriginal<SlackConfigModule>()),
  SLACK_APPROVAL_TTL_HOURS: 24,
  SLACK_AUTHORIZE_URL: 'https://slack.com/oauth/v2/authorize',
  SLACK_BOT_SCOPES: vi.fn(),
  SLACK_CONTEXT_LIMITS: vi.fn(),
  SLACK_INSTALL_STATE_COOKIE: 'slack_install_state',
  SLACK_INSTALL_STATE_TTL_SECONDS: vi.fn(),
  SLACK_LINK_PATH: '/slack/link',
  SLACK_LINK_TTL_SECONDS: vi.fn(),
  SLACK_OAUTH_CALLBACK_PATH: '/api/slack/oauth/callback',
  SLACK_WORKING_REACTION: 'eyes',
  SLACK_LINK_STATE_COOKIE: 'slack_link_state',
  SLACK_LINK_STATE_TTL_SECONDS: 600,
  SLACK_OPENID_AUTHORIZE_URL: 'https://slack.com/openid/connect/authorize',
  SLACK_OPENID_SCOPES: ['openid'],
  slackAppCredentials: mocks.slackAppCredentials,
  slackLinkRedirectUri: (origin: string) => `${origin}/api/slack/oauth/callback/link`,
  slackLinkUrl: vi.fn(),
  slackOAuthRedirectUri: vi.fn(),
  isSlackAppConfigured: mocks.isSlackAppConfigured,
  slackAppOrigin: mocks.slackAppOrigin,
  slackSettingsUrl: (origin: string) => `${origin}/chat?settings=slack`,
}));
vi.mock('@/lib/slack/slack-installations', async (importOriginal) => ({
  ...(await importOriginal<SlackInstallationsModule>()),
  deleteSlackInstallationForTeam: vi.fn(),
  findSlackInstallation: vi.fn(),
  listSlackWorkspacesInstalledBy: vi.fn(),
  saveSlackInstallation: vi.fn(),
  uninstallSlackWorkspace: vi.fn(),
  findSlackInstallationById: mocks.findSlackInstallationById,
}));
vi.mock('@/lib/slack/slack-links', async (importOriginal) => {
  const actual = await importOriginal<SlackLinksModule>();
  return {
    encodeSlackLinkState: actual.encodeSlackLinkState,
    decodeSlackLinkState: actual.decodeSlackLinkState,
    issueSlackLinkRequest: vi.fn(),
    listSlackAccountLinks: vi.fn(),
    resolveSlackAccountLink: vi.fn(),
    unlinkSlackAccount: vi.fn(),
    SlackLinkConflictError: mocks.SlackLinkConflictError,
    consumeSlackLinkRequest: mocks.consumeSlackLinkRequest,
    isSlackLinkToken: (value: unknown) =>
      typeof value === 'string' && /^[A-Za-z0-9_-]{43}$/.test(value),
    linkSlackAccount: mocks.linkSlackAccount,
    previewSlackLinkRequest: mocks.previewSlackLinkRequest,
  };
});
vi.mock('@/lib/slack/slack-messages', () => ({
  answerMessages: vi.fn(),
  approvalMessage: vi.fn(),
  escapeMrkdwn: vi.fn(),
  linkPromptMessage: vi.fn(),
  noticeMessage: vi.fn(),
  linkedMessage: vi.fn(() => ({ text: 'Linked', blocks: [] })),
}));
vi.mock('@/lib/services/active-workspace-service', () => ({
  PERSONAL_WORKSPACE_KEY: vi.fn(),
  WORKSPACE_SETTINGS_NAMESPACE: 'workspace',
  listWorkspaceMemberships: vi.fn(),
  persistActiveWorkspaceSelection: vi.fn(),
  persistProvenActiveWorkspaceSelection: vi.fn(),
  readRecordedActiveWorkspaceId: vi.fn(),
  requireSelectedWorkspace: vi.fn(),
  resolveActiveOrganizationId: vi.fn(),
  touchesActiveOrganizationNamespace: vi.fn(),
  resolveOrganizationMembershipId: mocks.resolveOrganizationMembershipId,
}));
vi.mock('@/lib/slack/slack-settings', () => ({
  PERSONAL_WORKSPACE_NAME: 'Personal',
  loadSlackOverview: vi.fn(),
  listSlackLinkWorkspaces: mocks.listSlackLinkWorkspaces,
  slackPlanAllowed: mocks.slackPlanAllowed,
  slackRequiredPlans: vi.fn(() => 'Premium, Max'),
}));

import { createError } from '@/lib/errors';
import { decodeSlackLinkState } from '@/lib/slack/slack-links';

import { GET, POST } from '../route';
type SlackConfigModule = typeof import('@/lib/slack/slack-config');
type SlackInstallationsModule = typeof import('@/lib/slack/slack-installations');
type SlackLinksModule = typeof import('@/lib/slack/slack-links');

const ORG = '11111111-1111-4111-8111-111111111111';
const OTHER_ORG = '44444444-4444-4444-8444-444444444444';
const TOKEN = 'a'.repeat(43);
const orgDb = { query: vi.fn() };
const requestDb = { query: vi.fn(), withOrg: vi.fn(() => orgDb) };
const installation = {
  id: 'inst-1',
  teamId: 'T1',
  teamName: 'Acme',
  botToken: 'xoxb-test',
};

function previewRequest(token: string | null = TOKEN): NextRequest {
  const url = new URL('http://localhost/api/slack/link');
  if (token !== null) url.searchParams.set('token', token);
  return new NextRequest(url);
}

function confirmRequest(body: unknown): NextRequest {
  return new NextRequest('http://localhost/api/slack/link', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

describe('/api/slack/link', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getUserScopedDb.mockResolvedValue({
      db: requestDb,
      userId: 'user-1',
      organizationId: ORG,
    });
    mocks.requireCsrfToken.mockResolvedValue(null);
    mocks.withRateLimit.mockResolvedValue(null);
    mocks.isSlackAppConfigured.mockReturnValue(true);
    mocks.slackAppOrigin.mockReturnValue('https://app.example.com');
    mocks.slackAppCredentials.mockReturnValue({ clientId: 'client-1', clientSecret: 'secret' });
    mocks.previewSlackLinkRequest.mockResolvedValue({
      installationId: 'inst-1',
      teamId: 'T1',
      slackUserId: 'U1',
      teamName: 'Acme',
      expiresAt: '2026-09-28T01:00:00.000Z',
    });
    mocks.listSlackLinkWorkspaces.mockResolvedValue([
      { id: null, name: 'Personal', planAllowed: true },
      { id: ORG, name: 'Team', planAllowed: true },
    ]);
    mocks.resolveOrganizationMembershipId.mockResolvedValue('membership-1');
    mocks.slackPlanAllowed.mockResolvedValue(true);
    mocks.consumeSlackLinkRequest.mockResolvedValue({
      installationId: 'inst-1',
      slackUserId: 'U1',
    });
    mocks.findSlackInstallationById.mockResolvedValue(installation);
    mocks.readSlackUser.mockResolvedValue({ displayName: 'Ada' });
    mocks.linkSlackAccount.mockResolvedValue('link-1');
    mocks.postSlackMessage.mockResolvedValue(undefined);
    mocks.emitIdentitySecurityEvent.mockResolvedValue({ signals: [] });
  });

  describe('GET', () => {
    it('returns 401 without a session', async () => {
      mocks.getUserScopedDb.mockRejectedValue(createError.unauthorized());
      const response = await GET(previewRequest());
      expect(response.status).toBe(401);
      expect(mocks.previewSlackLinkRequest).not.toHaveBeenCalled();
    });

    it('returns 503 when Slack is not configured', async () => {
      mocks.isSlackAppConfigured.mockReturnValue(false);
      const response = await GET(previewRequest());
      expect(response.status).toBe(503);
    });

    it('rejects a malformed token', async () => {
      const response = await GET(previewRequest('short'));
      expect(response.status).toBe(400);
      expect(mocks.previewSlackLinkRequest).not.toHaveBeenCalled();
    });

    it('returns 404 for an expired or used link', async () => {
      mocks.previewSlackLinkRequest.mockResolvedValue(null);
      const response = await GET(previewRequest());
      expect(response.status).toBe(404);
    });

    it('previews the link with the caller workspaces and preselects the active one', async () => {
      const response = await GET(previewRequest());
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({
        teamName: 'Acme',
        slackUserName: 'Ada',
        expiresAt: '2026-09-28T01:00:00.000Z',
        workspaces: [
          { id: null, name: 'Personal', planAllowed: true },
          { id: ORG, name: 'Team', planAllowed: true },
        ],
        selectedWorkspaceId: ORG,
        requiredPlans: 'Premium, Max',
      });
      expect(mocks.previewSlackLinkRequest).toHaveBeenCalledWith(mocks.serviceDb, TOKEN);
      expect(mocks.listSlackLinkWorkspaces).toHaveBeenCalledWith(requestDb, 'user-1');
    });

    it('reads the Slack person with the installation bot token', async () => {
      await GET(previewRequest());
      expect(mocks.findSlackInstallationById).toHaveBeenCalledWith(mocks.serviceDb, 'inst-1');
      expect(mocks.readSlackUser).toHaveBeenCalledWith('xoxb-test', 'U1');
    });

    it('returns 404 when the installation is gone', async () => {
      mocks.findSlackInstallationById.mockResolvedValue(null);
      const response = await GET(previewRequest());
      expect(response.status).toBe(404);
    });

    it('returns no name and still answers when Slack cannot be read', async () => {
      mocks.readSlackUser.mockRejectedValue(new Error('missing_scope'));
      const response = await GET(previewRequest());
      expect(response.status).toBe(200);
      expect((await response.json()).slackUserName).toBeNull();
    });

    it('cuts a hostile Slack name to one short line in the preview', async () => {
      mocks.readSlackUser.mockResolvedValue({ displayName: `Eve\n${'y'.repeat(500)}` });
      const body = await (await GET(previewRequest())).json();
      expect(body.slackUserName).not.toContain('\n');
      expect(Array.from(body.slackUserName as string).length).toBeLessThanOrEqual(64);
    });
  });

  describe('POST', () => {
    const body = { token: TOKEN, organizationId: ORG };

    it('returns 401 without a session', async () => {
      mocks.getUserScopedDb.mockRejectedValue(createError.unauthorized());
      const response = await POST(confirmRequest(body));
      expect(response.status).toBe(401);
      expect(mocks.previewSlackLinkRequest).not.toHaveBeenCalled();
    });

    it('returns the CSRF refusal and starts nothing', async () => {
      mocks.requireCsrfToken.mockResolvedValue(new Response(null, { status: 403 }));
      const response = await POST(confirmRequest(body));
      expect(response.status).toBe(403);
      expect(mocks.requireCsrfToken).toHaveBeenCalledWith(expect.anything(), 'user-1');
      expect(mocks.cookieSet).not.toHaveBeenCalled();
    });

    it('rejects an invalid body', async () => {
      const response = await POST(confirmRequest({ ...body, x: 1 }));
      expect(response.status).toBe(400);
      expect(mocks.cookieSet).not.toHaveBeenCalled();
    });

    it('refuses a workspace the caller is not a member of', async () => {
      mocks.resolveOrganizationMembershipId.mockResolvedValue(null);
      const response = await POST(confirmRequest({ token: TOKEN, organizationId: OTHER_ORG }));
      expect(response.status).toBe(403);
      expect(mocks.resolveOrganizationMembershipId).toHaveBeenCalledWith(
        requestDb,
        'user-1',
        OTHER_ORG,
      );
      expect(mocks.cookieSet).not.toHaveBeenCalled();
    });

    it('refuses a workspace whose plan does not include Slack', async () => {
      mocks.slackPlanAllowed.mockResolvedValue(false);
      const response = await POST(confirmRequest(body));
      expect(response.status).toBe(403);
      expect(requestDb.withOrg).toHaveBeenCalledWith(ORG);
      expect(mocks.cookieSet).not.toHaveBeenCalled();
    });

    it('checks the plan of a personal account without a membership check', async () => {
      const response = await POST(confirmRequest({ token: TOKEN, organizationId: null }));
      expect(response.status).toBe(200);
      expect(mocks.resolveOrganizationMembershipId).not.toHaveBeenCalled();
      expect(mocks.slackPlanAllowed).toHaveBeenCalledWith(orgDb, 'user-1', null);
    });

    it('returns 503 when Slack is not configured', async () => {
      mocks.slackAppCredentials.mockReturnValue(null);
      const response = await POST(confirmRequest(body));
      expect(response.status).toBe(503);
    });

    it('returns 404 when the link has expired or was used', async () => {
      mocks.previewSlackLinkRequest.mockResolvedValue(null);
      const response = await POST(confirmRequest(body));
      expect(response.status).toBe(404);
      expect(mocks.cookieSet).not.toHaveBeenCalled();
    });

    it('does not link until Slack sign-in returns the requesting user', async () => {
      const response = await POST(confirmRequest(body));
      expect(response.status).toBe(200);

      expect(mocks.consumeSlackLinkRequest).not.toHaveBeenCalled();
      expect(mocks.linkSlackAccount).not.toHaveBeenCalled();
      expect(mocks.emitIdentitySecurityEvent).not.toHaveBeenCalled();
      expect(mocks.postSlackMessage).not.toHaveBeenCalled();

      const { authorizeUrl } = (await response.json()) as { authorizeUrl: string };
      const target = new URL(authorizeUrl);
      expect(`${target.origin}${target.pathname}`).toBe(
        'https://slack.com/openid/connect/authorize',
      );
      expect(Object.fromEntries(target.searchParams)).toMatchObject({
        response_type: 'code',
        client_id: 'client-1',
        scope: 'openid',
        redirect_uri: 'https://app.example.com/api/slack/oauth/callback/link',
        team: 'T1',
      });

      const cookie = mocks.cookieSet.mock.calls[0]?.[0] as {
        name: string;
        value: string;
        httpOnly: boolean;
        secure: boolean;
        path: string;
      };
      expect(cookie).toMatchObject({
        name: '__Host-slack_link_state',
        httpOnly: true,
        secure: true,
        path: '/',
      });
      const separator = cookie.value.lastIndexOf('.');
      expect(cookie.value.slice(separator + 1)).toBe('user-1');
      const stored = decodeSlackLinkState(cookie.value.slice(0, separator));
      expect(stored).toMatchObject({ token: TOKEN, organizationId: ORG });
      expect(target.searchParams.get('state')).toBe(stored?.state);
      expect(target.searchParams.get('nonce')).toBe(stored?.nonce);
      expect(stored?.state).not.toBe(TOKEN);
      expect(stored?.nonce).not.toBe(stored?.state);
    });

    it('rejects the old acknowledgement-only confirm', async () => {
      const response = await POST(confirmRequest({ ...body, acknowledgedSlackAccount: true }));
      expect(response.status).toBe(400);
      expect(mocks.linkSlackAccount).not.toHaveBeenCalled();
    });
  });
});
