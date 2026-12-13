import { beforeEach, describe, expect, it, vi } from 'vitest';

type GitHubAppModule = typeof import('@/lib/github-app');
type TypesModule = typeof import('@agiworkforce/types');

const mocks = vi.hoisted(() => ({
  query: vi.fn(),
  mintToken: vi.fn(),
  actorCanWrite: vi.fn(),
  postIssueComment: vi.fn(),
  getGitHubIssue: vi.fn(),
  createCloudCodeSession: vi.fn(),
  runCloudCodeTurn: vi.fn(),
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
  assertWorkspaceCodeAccess: async () => ({ allowed: true, organizationId: null, reason: '' }),
}));
vi.mock('@/lib/services/entitlement-resolution', async (importOriginal) => ({
  ...(await importOriginal<EntitlementResolutionModule>()),
  resolveEntitledPlanTier: async () => 'premium',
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
  CloudCodeConflictError: class extends Error {},
  CloudCodeLimitError: class extends Error {},
  CloudCodeUnavailableError: class extends Error {},
  CloudCodeValidationError: class extends Error {},
  commitAndPushCloudCodeSession: vi.fn(),
  createCloudCodeSession: (...args: unknown[]) => mocks.createCloudCodeSession(...args),
  openCloudCodeSessionPullRequest: vi.fn(),
  readCloudCodeSessionChanges: vi.fn(),
}));
vi.mock('@/lib/services/cloud-code-agent-service', async (importOriginal) => ({
  ...(await importOriginal<CloudCodeAgentServiceModule>()),
  CloudCodeModelMayTrainError: class extends Error {},
}));
vi.mock('@/lib/services/cloud-code-turn-transport', () => ({
  CloudCodeTurnStillRunningError: class extends Error {},
  runCloudCodeTurn: (...args: unknown[]) => mocks.runCloudCodeTurn(...args),
}));

import { runGitHubCodeTask, type GitHubCodeTaskRequest } from '../cloud-code-github-task';
type LoggerModule = typeof import('@/lib/logger');
type NeonDbModule = typeof import('@/lib/server/neon-db');
type GateModule = typeof import('@/lib/e2b/gate');
type ManagedComputeGateModule = typeof import('@/lib/managed-compute-gate');
type OrganizationPolicyCodeGateModule =
  typeof import('@/lib/services/organization-policy-code-gate');
type EntitlementResolutionModule = typeof import('@/lib/services/entitlement-resolution');
type CloudCodeSessionServiceModule = typeof import('@/lib/services/cloud-code-session-service');
type CloudCodeAgentServiceModule = typeof import('@/lib/services/cloud-code-agent-service');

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

function linkInstallation(writable: string[] | null): void {
  mocks.query.mockResolvedValue([
    { user_id: 'linker', pr_review_enabled: true, writable_repositories: writable },
  ]);
}

describe('runGitHubCodeTask', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.mintToken.mockResolvedValue('ghs_token');
    mocks.postIssueComment.mockResolvedValue(undefined);
    mocks.getGitHubIssue.mockResolvedValue({ number: 7, title: 't', body: 'b', labels: [] });
    mocks.createCloudCodeSession.mockResolvedValue({ session: { id: 'session-1' } });
    mocks.runCloudCodeTurn.mockResolvedValue({ stopReason: 'awaiting_approval' });
    linkInstallation(['acme/api']);
  });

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
});
