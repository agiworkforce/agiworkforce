import { beforeEach, describe, expect, it, vi } from 'vitest';

import { createFakeNeonDb } from './helpers/fake-neon-db';

const mocks = vi.hoisted(() => ({
  db: null as ReturnType<typeof import('./helpers/fake-neon-db').createFakeNeonDb> | null,
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/security-audit', () => ({ recordAuditEvent: vi.fn(async () => {}) }));
vi.mock('@/lib/server/neon-db', () => ({ getNeonDb: () => mocks.db!.adapter }));
vi.mock('@/lib/services/subscription-service', () => ({
  SubscriptionService: {
    getSubscription: vi.fn(async () => ({ plan_tier: 'premium', status: 'active' })),
  },
}));
vi.mock('@/lib/services/managed-usage-summary-service', () => ({
  getManagedUsageSummary: vi.fn(async () => null),
}));
vi.mock('@/lib/user-connector-tools', async (importOriginal) => ({
  ...(await importOriginal<ImportedModule0>()),
  getOperatorMappedConnectorIds: () => new Set<string>(),
  getUserGithubInstallations: vi.fn(async () => []),
  getUserCustomConnectorSummaries: vi.fn(async () => []),
}));
const ageDecision = vi.hoisted(() => ({
  state: 'confirmed' as 'confirmed' | 'unconfirmed' | 'ineligible',
  unreadable: false,
}));
type AdultEligibilityOriginalModule = typeof import('@/lib/server/adult-eligibility');
vi.mock('@/lib/server/adult-eligibility', async (importOriginal) => ({
  ...(await importOriginal<AdultEligibilityOriginalModule>()),
  readAdultEligibilityState: vi.fn(async () => {
    if (ageDecision.unreadable) throw new Error('adult eligibility unreadable');
    return ageDecision.state;
  }),
}));
vi.mock('argon2', () => ({
  default: {
    argon2id: 2,
    hash: vi.fn(async (raw: string) => `hashed:${raw.slice(0, 12)}`),
    verify: vi.fn(async () => true),
  },
}));

process.env['CSRF_SECRET'] = 'support-regenerate-step-up-secret-long-enough';

import { STEP_UP_TOKEN_HEADER } from '@/lib/server/step-up-auth';
import { createStepUpGrant } from '@/lib/server/step-up/grant-token';
import { confirmSupportAction, proposeSupportAction } from '../service';

const USER = 'user_a';

function withRevealProof(proposalId: string): Request {
  const { token } = createStepUpGrant({
    userId: USER,
    action: 'api_credential.reveal',
    resourceId: proposalId,
    method: 'first_factor',
  });
  return new Request('http://localhost/api/support/actions/confirm', {
    method: 'POST',
    headers: { [STEP_UP_TOKEN_HEADER]: token },
  });
}
const KEY_ID = '66666666-6666-4666-8666-666666666666';

describe('support actions, regenerate_api_key', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    ageDecision.state = 'confirmed';
    ageDecision.unreadable = false;
    mocks.db = createFakeNeonDb({
      apiKeys: [
        {
          id: KEY_ID,
          user_id: USER,
          name: 'Deploy bot',
          scopes: ['inference:write'],
          revoked_at: null,
          expires_at: null,
          project_id: null,
        },
      ],
    });
  });

  it('revokes the old key and issues one with the same name and the same scopes', async () => {
    const { proposal, confirmationToken } = await proposeSupportAction({
      db: mocks.db!.adapter,
      userId: USER,
      actionId: 'regenerate_api_key',
      params: { keyId: KEY_ID },
      surface: 'web',
      conversationRef: null,
    });

    expect(proposal.summary).toContain('revoke');
    expect(proposal.effects.join(' ')).toContain('same name and exactly the same scopes');

    const { result } = await confirmSupportAction({
      db: mocks.db!.adapter,
      userId: USER,
      proposalId: proposal.id,
      confirmationToken,
      surface: 'web',
      request: withRevealProof(proposal.id),
    });

    expect(result.kind).toBe('secret_once');
    if (result.kind !== 'secret_once') throw new Error('unreachable');
    expect(result.fullKey).toMatch(/^sk_live_[0-9a-f]{16}_[0-9a-f]{48}$/u);
    expect(result.doNotPersist).toBe(true);

    const insert = mocks.db!.callsMatching(/insert into api_keys/iu)[0];
    expect(insert).toBeDefined();
    expect(insert!.params[0]).toBe(USER);
    expect(insert!.params[1]).toBe('Deploy bot');
    expect(insert!.params[4]).toEqual(['inference:write']);

    const revoked = mocks.db!.apiKeys.find((k) => k.id === KEY_ID);
    expect(revoked!.revoked_at).not.toBeNull();
  });

  it('never lets a caller choose the scopes of the replacement', async () => {
    await expect(
      proposeSupportAction({
        db: mocks.db!.adapter,
        userId: USER,
        actionId: 'regenerate_api_key',
        params: { keyId: KEY_ID, scopes: ['inference:write', 'models:read'] },
        surface: 'web',
        conversationRef: null,
      }),
    ).rejects.toMatchObject({ code: 'SUPPORT_ACTION_INVALID_PARAMS' });

    expect(mocks.db!.proposals).toHaveLength(0);
  });

  it('keeps the existing expiry and project through a confirmed rotation', async () => {
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    const projectId = '77777777-7777-4777-8777-777777777777';
    mocks.db!.apiKeys[0]!.expires_at = expiresAt;
    mocks.db!.apiKeys[0]!.project_id = projectId;
    mocks.db!.projects.push({ id: projectId, user_id: USER, archived_at: null });
    const { proposal, confirmationToken } = await proposeSupportAction({
      db: mocks.db!.adapter,
      userId: USER,
      actionId: 'regenerate_api_key',
      params: { keyId: KEY_ID },
      surface: 'web',
      conversationRef: null,
    });

    expect(proposal.effects).toContain('The existing expiry and project are kept.');
    const { result } = await confirmSupportAction({
      db: mocks.db!.adapter,
      userId: USER,
      proposalId: proposal.id,
      confirmationToken,
      surface: 'web',
      request: withRevealProof(proposal.id),
    });

    expect(result.kind).toBe('secret_once');
    const insert = mocks.db!.callsMatching(/insert into api_keys/iu)[0]!;
    expect(insert.params[5]).toBe(expiresAt);
    expect(insert.params[6]).toBe(projectId);
    const replacement = mocks.db!.apiKeys.find((key) => key.id !== KEY_ID)!;
    expect(replacement.expires_at).toBe(expiresAt);
    expect(replacement.project_id).toBe(projectId);
  });

  it.each([
    ['an unconfirmed account', 'unconfirmed', false, 403, 'Confirm your age'],
    ['an account that is under the minimum age', 'ineligible', false, 403, null],
    ['an account whose decision cannot be read', 'confirmed', true, 503, null],
  ] as const)(
    'refuses to rotate for %s and leaves the existing key working',
    async (_label, state, unreadable, status, controlLabel) => {
      ageDecision.state = state;
      ageDecision.unreadable = unreadable;
      const { proposal, confirmationToken } = await proposeSupportAction({
        db: mocks.db!.adapter,
        userId: USER,
        actionId: 'regenerate_api_key',
        params: { keyId: KEY_ID },
        surface: 'web',
        conversationRef: null,
      });

      await expect(
        confirmSupportAction({
          db: mocks.db!.adapter,
          userId: USER,
          proposalId: proposal.id,
          confirmationToken,
          surface: 'web',
          request: withRevealProof(proposal.id),
        }),
      ).rejects.toMatchObject({
        code: 'SUPPORT_ACTION_UNAVAILABLE',
        status,
        ...(controlLabel ? { control: { label: controlLabel } } : {}),
      });

      expect(mocks.db!.callsMatching(/insert into api_keys/iu)).toHaveLength(0);
      expect(mocks.db!.apiKeys).toHaveLength(1);
      expect(mocks.db!.apiKeys[0]!.revoked_at).toBeNull();
    },
  );
});

type ImportedModule0 = typeof import('@/lib/user-connector-tools');
