import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type GitHubAppModule = typeof import('@/lib/github-app');
type TypesModule = typeof import('@agiworkforce/types');

await vi.hoisted(async () => {
  const { generateKeyPairSync } = await import('node:crypto');
  const { privateKey } = generateKeyPairSync('rsa', {
    modulusLength: 2048,
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    publicKeyEncoding: { type: 'spki', format: 'pem' },
  });
  Object.assign(process.env, {
    GITHUB_APP_ID: '12345',
    GITHUB_APP_PRIVATE_KEY_BASE64: Buffer.from(privateKey).toString('base64'),
  });
});

const mocks = vi.hoisted(() => ({
  query: vi.fn(),
  mintToken: vi.fn(),
  actorCanWrite: vi.fn(),
  postIssueComment: vi.fn(),
  getGitHubIssue: vi.fn(),
  createCloudCodeSession: vi.fn(),
  runCloudCodeTurn: vi.fn(),
  workspaceCodeGate: vi.fn(),
  evaluateAccess: vi.fn(),
  readChanges: vi.fn(),
  commitAndPush: vi.fn(),
  openPullRequest: vi.fn(),
  switchedOff: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<NeonDbModule>()),
  getNeonDb: () => ({ query: (...args: unknown[]) => mocks.query(...args) }),
}));
vi.mock('@/lib/server/claimed-user-scope-db', () => ({ createClaimedUserScopedDb: () => ({}) }));
vi.mock('@/lib/e2b/gate', async (importOriginal) => ({
  ...(await importOriginal<GateModule>()),
  e2bProvisioningReady: () => true,
}));
vi.mock('@/lib/managed-compute-gate', async (importOriginal) => ({
  ...(await importOriginal<ManagedComputeGateModule>()),
  isManagedComputePrivateBetaEnabled: () => true,
}));
vi.mock('@/lib/services/organization-policy-code-gate', async (importOriginal) => ({
  ...(await importOriginal<OrganizationPolicyCodeGateModule>()),
  assertWorkspaceCodeAccess: (...args: unknown[]) => mocks.workspaceCodeGate(...args),
}));
vi.mock('@/lib/services/entitlement-resolution', async (importOriginal) => ({
  ...(await importOriginal<EntitlementResolutionModule>()),
  resolveEntitledPlanTier: async () => 'premium',
  resolveEntitlementBundle: async () => ({ plan: 'premium', subscription: null }),
}));
vi.mock('@/lib/services/managed-compute-access', async (importOriginal) => ({
  ...(await importOriginal<ManagedComputeAccessModule>()),
  evaluateManagedComputeAccess: (...args: unknown[]) => mocks.evaluateAccess(...args),
}));
vi.mock('@agiworkforce/types', async (importOriginal) => ({
  ...(await importOriginal<TypesModule>()),
  planIncludesAgiCode: () => true,
}));
vi.mock('@/lib/github-app', async (importOriginal) => ({
  ...(await importOriginal<GitHubAppModule>()),
  getInstallationAccessToken: (...args: unknown[]) => mocks.mintToken(...args),
  githubActorCanWrite: (...args: unknown[]) => mocks.actorCanWrite(...args),
  postIssueComment: (...args: unknown[]) => mocks.postIssueComment(...args),
  getGitHubIssue: (...args: unknown[]) => mocks.getGitHubIssue(...args),
}));
vi.mock('@/lib/services/cloud-code-session-service', async (importOriginal) => ({
  ...(await importOriginal<CloudCodeSessionServiceModule>()),
  commitAndPushCloudCodeSession: (...args: unknown[]) => mocks.commitAndPush(...args),
  createCloudCodeSession: (...args: unknown[]) => mocks.createCloudCodeSession(...args),
  openCloudCodeSessionPullRequest: (...args: unknown[]) => mocks.openPullRequest(...args),
  readCloudCodeSessionChanges: (...args: unknown[]) => mocks.readChanges(...args),
}));
vi.mock('@/lib/services/cloud-code-agent-service', async (importOriginal) => ({
  ...(await importOriginal<CloudCodeAgentServiceModule>()),
  CloudCodeModelMayTrainError: class extends Error {},
  cloudCodeTurnSwitchedOff: (...args: unknown[]) => mocks.switchedOff(...args),
}));
vi.mock('@/lib/services/cloud-code-turn-transport', () => ({
  CloudCodeTurnStillRunningError: class extends Error {},
  runCloudCodeTurn: (...args: unknown[]) => mocks.runCloudCodeTurn(...args),
}));

import { runGitHubCodeTask, type GitHubCodeTaskRequest } from '../cloud-code-github-task';
import {
  CloudCodeConflictError,
  CloudCodeGithubAccessError,
  CloudCodeGithubUnavailableError,
  CloudCodeLimitError,
  CloudCodeUnavailableError,
  CloudCodeValidationError,
} from '@/lib/services/cloud-code-session-service';
import { GitHubTemporarilyUnavailableError } from '@/lib/github-app';
import { gitStepFailure } from '@/lib/services/cloud-code-session-service';
import { GitHubInstallationAccessError } from '@/lib/github-installation-access';
import { logger } from '@/lib/logger';
import { CloudCodeModelMayTrainError } from '@/lib/services/cloud-code-agent-service';
type LoggerModule = typeof import('@/lib/logger');
type NeonDbModule = typeof import('@/lib/server/neon-db');
type GateModule = typeof import('@/lib/e2b/gate');
type ManagedComputeGateModule = typeof import('@/lib/managed-compute-gate');
type OrganizationPolicyCodeGateModule =
  typeof import('@/lib/services/organization-policy-code-gate');
type EntitlementResolutionModule = typeof import('@/lib/services/entitlement-resolution');
type CloudCodeSessionServiceModule = typeof import('@/lib/services/cloud-code-session-service');
type CloudCodeAgentServiceModule = typeof import('@/lib/services/cloud-code-agent-service');
type ManagedComputeAccessModule = typeof import('@/lib/services/managed-compute-access');

const TASK: GitHubCodeTaskRequest = {
  installationId: 42,
  owner: 'Acme',
  repo: 'Api',
  number: 7,
  isPullRequest: false,
  task: 'add a step to scripts/test.sh',
  commentId: 99,
  commenterLogin: 'reader',
};

const ALLOWED = { allowed: true, code: 'allowed', reason: '', organizationId: 'org-1' };

// The reasons a refusal carries name billing state and an administrator's
// wording; none of them may reach a GitHub thread, which can be public.
const PRIVATE_REASON = 'Subscription is past_due. Please update your payment method.';
const ADMIN_REASON = 'Acme admins: Code is off until the audit on 3 March.';

function refuseCodeOnly(feature: unknown): typeof ALLOWED {
  return feature === 'code'
    ? { allowed: false, code: 'feature_disabled', reason: PRIVATE_REASON, organizationId: 'org-1' }
    : ALLOWED;
}

function replies(): string[] {
  return mocks.postIssueComment.mock.calls.map((call) => String(call[4]));
}

function expectNoPrivateText(): void {
  for (const body of replies()) {
    expect(body).not.toContain(PRIVATE_REASON);
    expect(body).not.toContain(ADMIN_REASON);
  }
}

function linkInstallation(
  writable: string[] | null,
  link: Record<string, unknown> = { installation_authority: 'account_owner' },
): void {
  mocks.query.mockResolvedValue([
    {
      user_id: 'linker',
      pr_review_enabled: true,
      writable_repositories: writable,
      account_login: 'Acme',
      ownership_verified_at: '2026-12-01T00:00:00.000Z',
      linked_github_user_id: null,
      linked_github_login: null,
      ...link,
    },
  ]);
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.mintToken.mockResolvedValue('ghs_token');
  mocks.postIssueComment.mockResolvedValue(undefined);
  mocks.getGitHubIssue.mockResolvedValue({ number: 7, title: 't', body: 'b', labels: [] });
  mocks.createCloudCodeSession.mockResolvedValue({ session: { id: 'session-1' } });
  mocks.runCloudCodeTurn.mockResolvedValue({ stopReason: 'awaiting_approval' });
  mocks.workspaceCodeGate.mockResolvedValue({
    allowed: true,
    code: 'allowed',
    reason: '',
    organizationId: 'org-1',
  });
  mocks.evaluateAccess.mockResolvedValue(ALLOWED);
  mocks.switchedOff.mockResolvedValue(false);
  mocks.readChanges.mockResolvedValue({ files: [{ path: 'scripts/test.sh' }], diff: '+step' });
  mocks.commitAndPush.mockResolvedValue(undefined);
  mocks.openPullRequest.mockResolvedValue({
    number: 12,
    url: 'https://github.com/acme/api/pull/12',
  });
  linkInstallation(['acme/api']);
});

describe('runGitHubCodeTask', () => {
  it("a read-only member's mention starts no session and gets no reply", async () => {
    mocks.actorCanWrite.mockResolvedValue(false);

    await runGitHubCodeTask(TASK);

    expect(mocks.actorCanWrite).toHaveBeenCalledWith('ghs_token', 'Acme', 'Api', 'reader');
    expect(mocks.createCloudCodeSession).not.toHaveBeenCalled();
    expect(mocks.postIssueComment).not.toHaveBeenCalled();
  });

  it('starts nothing where the linking account itself cannot push', async () => {
    mocks.actorCanWrite.mockResolvedValue(true);
    linkInstallation([]);

    await runGitHubCodeTask(TASK);

    expect(mocks.mintToken).not.toHaveBeenCalled();
    expect(mocks.createCloudCodeSession).not.toHaveBeenCalled();
    expect(mocks.postIssueComment).not.toHaveBeenCalled();
  });

  it('starts nothing on a link that never recorded what it can push to', async () => {
    mocks.actorCanWrite.mockResolvedValue(true);
    linkInstallation(null);

    await runGitHubCodeTask(TASK);

    expect(mocks.createCloudCodeSession).not.toHaveBeenCalled();
  });

  it('starts a session when the commenter and the linker can both push', async () => {
    mocks.actorCanWrite.mockResolvedValue(true);

    await runGitHubCodeTask(TASK);

    expect(mocks.createCloudCodeSession).toHaveBeenCalledTimes(1);
    expect(mocks.postIssueComment).toHaveBeenCalled();
  });

  it('asks the full managed-compute gate with the Code feature for the governing workspace', async () => {
    mocks.actorCanWrite.mockResolvedValue(true);

    await runGitHubCodeTask(TASK);

    expect(mocks.evaluateAccess).toHaveBeenCalledWith(
      expect.anything(),
      'linker',
      null,
      'automation',
      { organizationId: 'org-1' },
      'code',
    );
  });
});

describe('runGitHubCodeTask when the linking account can no longer push', () => {
  const ORGANIZATION_LINK = {
    installation_authority: 'none',
    linked_github_user_id: '42',
    linked_github_login: 'linker-login',
  };

  function githubAnswers(answer: () => Response): void {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string | URL) =>
        String(url).includes('/access_tokens')
          ? Response.json({ token: 'metadata-token', expires_at: '2030-01-01T00:00:00Z' })
          : answer(),
      ),
    );
  }

  beforeEach(() => {
    mocks.actorCanWrite.mockResolvedValue(true);
  });

  afterEach(() => vi.unstubAllGlobals());

  it.each([
    ['GitHub now lets it only read', ORGANIZATION_LINK],
    [
      'the link never named it',
      { ...ORGANIZATION_LINK, linked_github_user_id: null, linked_github_login: null },
    ],
  ])('runs no turn on its plan where %s', async (_label, link) => {
    linkInstallation(['acme/api'], link);
    githubAnswers(() => Response.json({ permission: 'read', user: { id: 42 } }));

    await runGitHubCodeTask(TASK);

    expect(mocks.createCloudCodeSession).not.toHaveBeenCalled();
    expect(mocks.runCloudCodeTurn).not.toHaveBeenCalled();
    expect(replies()).toHaveLength(1);
    expect(replies()[0]).toContain('reconnect GitHub');
  });

  it('runs no turn and says to ask again while GitHub cannot answer', async () => {
    linkInstallation(['acme/api'], ORGANIZATION_LINK);
    githubAnswers(() => Response.json({}, { status: 502 }));

    await runGitHubCodeTask(TASK);

    expect(mocks.createCloudCodeSession).not.toHaveBeenCalled();
    expect(replies()).toEqual([expect.stringContaining('GitHub was not answering')]);
  });
});

describe('runGitHubCodeTask access gate (WEB-CODE-GITHUB-TASK-ACCESS-01)', () => {
  beforeEach(() => {
    mocks.actorCanWrite.mockResolvedValue(true);
  });

  it('opens no session where the workspace turned Code off, and keeps the reason off GitHub', async () => {
    mocks.evaluateAccess.mockImplementation(async (...args: unknown[]) => refuseCodeOnly(args[5]));

    await runGitHubCodeTask(TASK);

    expect(mocks.createCloudCodeSession).not.toHaveBeenCalled();
    expect(mocks.runCloudCodeTurn).not.toHaveBeenCalled();
    expect(mocks.commitAndPush).not.toHaveBeenCalled();
    expect(mocks.openPullRequest).not.toHaveBeenCalled();
    expect(replies()).toHaveLength(1);
    expectNoPrivateText();
  });

  it('opens no session when managed-compute access cannot be read', async () => {
    mocks.evaluateAccess.mockRejectedValue(new Error('policy store unavailable'));

    await runGitHubCodeTask(TASK).catch(() => undefined);

    expect(mocks.createCloudCodeSession).not.toHaveBeenCalled();
    expect(mocks.openPullRequest).not.toHaveBeenCalled();
  });

  it("replies to a workspace Code refusal without the administrator's wording", async () => {
    mocks.workspaceCodeGate.mockResolvedValue({
      allowed: false,
      code: 'code_control_disabled',
      reason: ADMIN_REASON,
      organizationId: 'org-1',
    });

    await runGitHubCodeTask(TASK);

    expect(mocks.createCloudCodeSession).not.toHaveBeenCalled();
    expect(replies()).toHaveLength(1);
    expectNoPrivateText();
  });

  it('pushes nothing and opens no pull request when access is revoked during the turn', async () => {
    mocks.runCloudCodeTurn.mockResolvedValue({ stopReason: 'done', finalMessage: 'Added it.' });
    mocks.evaluateAccess
      .mockResolvedValueOnce(ALLOWED)
      .mockImplementation(async (...args: unknown[]) => refuseCodeOnly(args[5]));

    await runGitHubCodeTask(TASK);

    expect(mocks.createCloudCodeSession).toHaveBeenCalledTimes(1);
    expect(mocks.commitAndPush).not.toHaveBeenCalled();
    expect(mocks.openPullRequest).not.toHaveBeenCalled();
    expect(mocks.evaluateAccess).toHaveBeenLastCalledWith(
      expect.anything(),
      'linker',
      null,
      'automation',
      { organizationId: 'org-1' },
      'code',
    );
    expectNoPrivateText();
  });

  it('pushes nothing and opens no pull request when access cannot be read after the turn', async () => {
    mocks.runCloudCodeTurn.mockResolvedValue({ stopReason: 'done', finalMessage: 'Added it.' });
    mocks.evaluateAccess
      .mockResolvedValueOnce(ALLOWED)
      .mockRejectedValue(new Error('policy store unavailable'));

    await runGitHubCodeTask(TASK);

    expect(mocks.createCloudCodeSession).toHaveBeenCalledTimes(1);
    expect(mocks.commitAndPush).not.toHaveBeenCalled();
    expect(mocks.openPullRequest).not.toHaveBeenCalled();
  });

  it('commits and opens the pull request when access still holds after the turn', async () => {
    mocks.runCloudCodeTurn.mockResolvedValue({ stopReason: 'done', finalMessage: 'Added it.' });

    await runGitHubCodeTask(TASK);

    expect(mocks.commitAndPush).toHaveBeenCalledTimes(1);
    expect(mocks.openPullRequest).toHaveBeenCalledTimes(1);
  });

  it('does not post the error text of a turn that stopped', async () => {
    mocks.runCloudCodeTurn.mockResolvedValue({
      stopReason: 'error',
      errorMessage: `Provider refused: ${PRIVATE_REASON}`,
    });

    await runGitHubCodeTask(TASK);

    expect(mocks.openPullRequest).not.toHaveBeenCalled();
    expectNoPrivateText();
  });
});

// Operator switch text, and every message a session or turn error carries, can
// name an incident, a lockdown or an account limit: none of it is for a thread.
const LOCKDOWN =
  'This workspace is locked down while an incident is investigated. Contact support.';

describe('runGitHubCodeTask when GitHub gives no token', () => {
  beforeEach(() => {
    mocks.actorCanWrite.mockResolvedValue(true);
  });

  it('skips quietly with the outage logged when GitHub cannot answer for the first token', async () => {
    mocks.mintToken.mockRejectedValue(new GitHubTemporarilyUnavailableError(503, 120));

    await expect(runGitHubCodeTask(TASK)).resolves.toBeUndefined();

    expect(mocks.createCloudCodeSession).not.toHaveBeenCalled();
    expect(mocks.postIssueComment).not.toHaveBeenCalled();
    expect(logger.warn).toHaveBeenCalledWith(
      expect.objectContaining({ installationId: 42, failure: 'temporary', retryAfterSeconds: 120 }),
      expect.any(String),
    );
  });

  it('skips quietly with the refusal logged when the installation was removed', async () => {
    mocks.mintToken.mockRejectedValue(new GitHubInstallationAccessError(404, 'token'));

    await expect(runGitHubCodeTask(TASK)).resolves.toBeUndefined();

    expect(mocks.createCloudCodeSession).not.toHaveBeenCalled();
    expect(mocks.postIssueComment).not.toHaveBeenCalled();
    expect(logger.info).toHaveBeenCalledWith(
      expect.objectContaining({ installationId: 42, failure: 'refused' }),
      expect.any(String),
    );
  });

  it('points the thread at reconnecting when the repository credential is refused', async () => {
    mocks.createCloudCodeSession.mockRejectedValue(
      new CloudCodeGithubAccessError({
        message:
          'The AGI app is no longer installed on GitHub for Api. Reconnect GitHub to continue.',
        reason: 'github_reconnect_required',
      }),
    );

    await runGitHubCodeTask(TASK);

    expect(replies()).toHaveLength(1);
    expect(replies()[0]).toMatch(/reconnect GitHub/);
  });

  it('points the thread at trying again when GitHub was not answering', async () => {
    mocks.createCloudCodeSession.mockRejectedValue(
      new CloudCodeGithubUnavailableError(
        'GitHub is not answering right now. Try again shortly.',
        null,
      ),
    );

    await runGitHubCodeTask(TASK);

    expect(replies()).toHaveLength(1);
    expect(replies()[0]).toMatch(/GitHub was not answering/);
    expect(replies()[0]).not.toMatch(/reconnect/i);
  });

  it('carries the wait GitHub gave when the repository credential could not be minted', async () => {
    mocks.createCloudCodeSession.mockRejectedValue(
      new CloudCodeGithubUnavailableError(
        'GitHub is not answering right now. Try again in about 5 minutes.',
        300,
      ),
    );

    await runGitHubCodeTask(TASK);

    expect(replies()).toEqual([
      expect.stringMatching(/ GitHub was not answering\. Ask again in about 5 minutes\.$/),
    ]);
  });
});

// GH-04: the reads of the issue and the pull request answer an outage or a
// rate limit with GitHub's own typed failure, which the thread hears as such.
describe('runGitHubCodeTask when GitHub cannot answer a read', () => {
  beforeEach(() => {
    mocks.actorCanWrite.mockResolvedValue(true);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function githubAnswers(status: number, headers: Record<string, string> = {}): void {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(JSON.stringify({ message: 'API rate limit exceeded for installation' }), {
            status,
            headers: { 'Content-Type': 'application/json', ...headers },
          }),
      ),
    );
  }

  it('tells the thread how long to wait when reading the pull request is rate limited', async () => {
    githubAnswers(429, { 'retry-after': '600' });

    await runGitHubCodeTask({ ...TASK, isPullRequest: true });

    expect(mocks.createCloudCodeSession).not.toHaveBeenCalled();
    expect(replies()).toEqual([
      expect.stringMatching(/ GitHub was not answering\. Ask again in about 10 minutes\.$/),
    ]);
    expect(replies()[0]).not.toContain('rate limit exceeded');
  });

  it('tells the thread to ask again when reading the issue hits an outage', async () => {
    const actual = await vi.importActual<GitHubAppModule>('@/lib/github-app');
    mocks.getGitHubIssue.mockImplementation(actual.getGitHubIssue);
    githubAnswers(503);

    await runGitHubCodeTask(TASK);

    expect(mocks.createCloudCodeSession).not.toHaveBeenCalled();
    expect(replies()).toEqual([
      expect.stringMatching(/ GitHub was not answering\. Ask again in a few minutes\.$/),
    ]);
  });
});

// CON-02: a push GitHub refused leaves the session open, and the thread hears
// the git step's own fixed sentence, never git's or GitHub's text.
describe('runGitHubCodeTask when GitHub refuses the push', () => {
  const REJECTED = [
    'To https://github.com/acme/api.git',
    ' ! [rejected]        agi/fix -> agi/fix (fetch first)',
    "error: failed to push some refs to 'https://github.com/acme/api.git'",
  ].join('\n');

  beforeEach(() => {
    mocks.actorCanWrite.mockResolvedValue(true);
    mocks.runCloudCodeTurn.mockResolvedValue({ stopReason: 'done', finalMessage: 'Added it.' });
  });

  it('names the refusal and its fix, not an outage', async () => {
    mocks.commitAndPush.mockRejectedValue(
      gitStepFailure('Push failed', { stderr: REJECTED, error: 'exit status 1' }, {}),
    );

    await runGitHubCodeTask(TASK);

    const last = replies().at(-1) ?? '';
    expect(last).toContain(
      ' Push failed. The remote branch has commits this session does not have. Ask the agent to pull them in, then push again.',
    );
    expect(last).toContain('session-1');
    expect(last).not.toContain('was not available');
    expect(last).not.toContain('rejected');
    expect(last).not.toContain('github.com/acme');
    expect(mocks.openPullRequest).not.toHaveBeenCalled();
  });

  it('reports an outage, not a git refusal, when the sandbox stopped the push', async () => {
    mocks.commitAndPush.mockRejectedValue(
      gitStepFailure(
        'Push failed',
        { stderr: '', error: 'The sandbox could not complete this step.' },
        {},
      ),
    );

    await runGitHubCodeTask(TASK);

    const last = replies().at(-1) ?? '';
    expect(last).toContain(' Managed Code was not available to run it.');
    expect(last).not.toContain('Push failed');
  });

  it('posts none of the text of an error that only reads like a git step', async () => {
    mocks.commitAndPush.mockRejectedValue(
      new CloudCodeUnavailableError(`Push failed. ${LOCKDOWN}`, true),
    );

    await runGitHubCodeTask(TASK);

    for (const body of replies()) expect(body).not.toContain('locked down');
  });
});

describe('runGitHubCodeTask replies carry no error text (WEB-CODE-GITHUB-TASK-ACCESS-01)', () => {
  beforeEach(() => {
    mocks.actorCanWrite.mockResolvedValue(true);
  });

  const failures: ReadonlyArray<[string, (message: string) => Error]> = [
    ['unavailable', (message) => new CloudCodeUnavailableError(message)],
    ['validation', (message) => new CloudCodeValidationError(message)],
    ['limit', (message) => new CloudCodeLimitError(message, 3)],
    ['conflict', (message) => new CloudCodeConflictError(message)],
    ['model may train', (message) => Object.assign(new CloudCodeModelMayTrainError(), { message })],
  ];

  for (const [kind, build] of failures) {
    it(`posts a fixed sentence, not the message, when the turn throws a ${kind} error`, async () => {
      mocks.runCloudCodeTurn.mockRejectedValue(build(LOCKDOWN));

      await runGitHubCodeTask(TASK);

      const last = replies().at(-1) ?? '';
      expect(last).toContain('session-1');
      for (const body of replies()) expect(body).not.toContain('locked down');
    });
  }

  it("posts no operator lockdown text when the turn's switch read refuses it", async () => {
    mocks.runCloudCodeTurn.mockRejectedValue(new CloudCodeUnavailableError(LOCKDOWN));

    await runGitHubCodeTask(TASK);

    expect(mocks.openPullRequest).not.toHaveBeenCalled();
    for (const body of replies()) expect(body).not.toContain(LOCKDOWN);
  });

  it('posts a fixed sentence when opening the session throws a limit error', async () => {
    mocks.createCloudCodeSession.mockRejectedValue(
      new CloudCodeLimitError('Your plan allows 3 active Code sessions', 3),
    );

    await runGitHubCodeTask(TASK);

    expect(replies()).toHaveLength(1);
    expect(replies()[0]).not.toContain('allows 3');
  });

  it('opens no session while operator switches keep Code turns from running', async () => {
    mocks.switchedOff.mockResolvedValue(true);

    await runGitHubCodeTask(TASK);

    expect(mocks.switchedOff).toHaveBeenCalledWith(
      { userId: 'linker', organizationId: 'org-1' },
      'premium',
    );
    expect(mocks.createCloudCodeSession).not.toHaveBeenCalled();
    expect(mocks.runCloudCodeTurn).not.toHaveBeenCalled();
    expect(replies()).toHaveLength(1);
    for (const body of replies()) expect(body).not.toContain('locked down');
  });

  it('opens no session when the operator switches cannot be read', async () => {
    mocks.switchedOff.mockRejectedValue(new Error('flag store unavailable'));

    await runGitHubCodeTask(TASK).catch(() => undefined);

    expect(mocks.createCloudCodeSession).not.toHaveBeenCalled();
  });

  it('posts no final message that quotes a switch which closed during the turn', async () => {
    mocks.runCloudCodeTurn.mockResolvedValue({
      stopReason: 'done',
      finalMessage: `I stopped: ${LOCKDOWN}`,
    });
    mocks.readChanges.mockResolvedValue({ files: [], diff: '' });
    mocks.switchedOff.mockResolvedValueOnce(false).mockResolvedValue(true);

    await runGitHubCodeTask(TASK);

    for (const body of replies()) expect(body).not.toContain('locked down');
    expect(mocks.openPullRequest).not.toHaveBeenCalled();
  });

  it('pushes nothing when operator switches close during the turn', async () => {
    mocks.runCloudCodeTurn.mockResolvedValue({ stopReason: 'done', finalMessage: 'Added it.' });
    mocks.switchedOff.mockResolvedValueOnce(false).mockResolvedValue(true);

    await runGitHubCodeTask(TASK);

    expect(mocks.createCloudCodeSession).toHaveBeenCalledTimes(1);
    expect(mocks.commitAndPush).not.toHaveBeenCalled();
    expect(mocks.openPullRequest).not.toHaveBeenCalled();
  });
});
