import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
const connectorRelease = vi.hoisted(() => ({ released: true }));
vi.mock('@agiworkforce/types', async (importOriginal) => ({
  ...(await importOriginal<TypesModule>()),
  connectorsReleased: () => connectorRelease.released,
  connectorReleased: () => connectorRelease.released,
  hasReleasedConnectors: () => connectorRelease.released,
}));

type ScanModule0 = typeof import('@/lib/services/connector-policy-service');

const {
  resolveActiveOrganizationId,
  readConnectorPolicy,
  loggerInfo,
  loggerError,
  connectorsAllowed,
  readPrimaryEmailState,
  resolveEntitledPlanTier,
} = vi.hoisted(() => ({
  resolveActiveOrganizationId: vi.fn(),
  readConnectorPolicy: vi.fn(),
  loggerInfo: vi.fn(),
  loggerError: vi.fn(),
  connectorsAllowed: vi.fn(async () => true),
  readPrimaryEmailState: vi.fn(),
  resolveEntitledPlanTier: vi.fn(async (): Promise<string> => 'premium'),
}));
const googleGate = vi.hoisted(() => ({ state: 'open' as 'open' | 'at_capacity' | 'unreadable' }));
vi.mock('@/lib/connectors/google-account-gate', async (importOriginal) => {
  const original = await importOriginal<GoogleAccountGateModule>();
  const ask = async () => googleGate.state;
  return {
    ...original,
    googleAccountGateRefusalFor: async (params: { connectorId: string | null }) =>
      params.connectorId && original.isGoogleSignInConnector(params.connectorId)
        ? original.googleAccountGateRefusal(await ask())
        : null,
    withheldGoogleConnectors: async (params: { connectorIds: readonly string[] }) => {
      const refusal = original.googleAccountGateRefusal(await ask());
      const offered = params.connectorIds.filter(
        (id) => !refusal || !original.isGoogleSignInConnector(id),
      );
      return { offered, withheld: new Map() };
    },
  };
});

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', () => ({
  logger: { info: loggerInfo, warn: vi.fn(), error: loggerError, debug: vi.fn() },
}));
vi.mock('@/lib/services/active-workspace-service', () => ({ resolveActiveOrganizationId }));
vi.mock('@/lib/auth/email-confirmation', async (importOriginal) => ({
  ...(await importOriginal<EmailConfirmationModule>()),
  readPrimaryEmailState,
}));
vi.mock('@/lib/services/connector-policy-service', async (importOriginal) => ({
  ...(await importOriginal<ScanModule0>()),
  readConnectorPolicy,
}));
vi.mock('@/lib/connectors/connector-capability', async (importOriginal) => ({
  ...(await importOriginal<ConnectorCapabilityModule>()),
  connectorsAllowedWithoutRequest: connectorsAllowed,
}));
vi.mock('@/lib/services/entitlement-resolution', () => ({
  ensureSeatMemberCreditAccount: vi.fn(),
  isSeatBearingBillingPlan: vi.fn(),
  resolveEffectiveSubscription: vi.fn(),
  resolveEntitlementBundle: vi.fn(),
  resolveEntitledPlanTier,
}));

import { billingPlanCapabilityUpgradeMessage } from '@agiworkforce/types';

import {
  connectableConnectorIdsForUser,
  evaluateConnectorAuthorizationStart,
  evaluateConnectorPolicyForUser,
  evaluatePluginPolicyForUser,
} from '../connector-policy-gate';

type EmailConfirmationModule = typeof import('@/lib/auth/email-confirmation');
type GoogleAccountGateModule = typeof import('@/lib/connectors/google-account-gate');
type ConnectorCapabilityModule = typeof import('@/lib/connectors/connector-capability');

type TypesModule = typeof import('@agiworkforce/types');

const ORG = 'org-1';
const USER = 'user-1';
const db = {} as Parameters<typeof evaluateConnectorPolicyForUser>[0]['db'];

function policy(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    organizationId: ORG,
    allowedConnectors: [],
    blockedConnectors: [],
    allowCustomConnectors: true,
    updatedByUserId: null,
    updatedAt: '2026-09-08T00:00:00.000Z',
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  googleGate.state = 'open';
  resolveActiveOrganizationId.mockResolvedValue(ORG);
  readConnectorPolicy.mockResolvedValue(policy());
  readPrimaryEmailState.mockResolvedValue({ confirmed: true, email: 'person@example.com' });
});

/**
 * The workspace connector policy was consulted only when tools were READ for a
 * chat turn. A member could complete an OAuth flow for a connector their
 * administrator forbids, have the credential exchanged and stored, and only
 * then find the tools hidden. This gate is the same question asked on the way
 * in, once, for the connect, authorize and create paths.
 */
describe('evaluateConnectorPolicyForUser', () => {
  it('refuses a blocked connector before anything is exchanged', async () => {
    readConnectorPolicy.mockResolvedValue(policy({ blockedConnectors: ['github'] }));

    const decision = await evaluateConnectorPolicyForUser({
      db,
      userId: USER,
      connectorId: 'github',
    });

    expect(decision.allowed).toBe(false);
    expect(decision.code).toBe('connector_blocked');
    expect(decision.organizationId).toBe(ORG);
  });

  it('refuses a connector absent from a non-empty allowlist', async () => {
    readConnectorPolicy.mockResolvedValue(policy({ allowedConnectors: ['notion'] }));

    const decision = await evaluateConnectorPolicyForUser({
      db,
      userId: USER,
      connectorId: 'github',
    });

    expect(decision.allowed).toBe(false);
    expect(decision.code).toBe('connector_not_allowed');
  });

  it('refuses a custom endpoint when the workspace has switched them off', async () => {
    readConnectorPolicy.mockResolvedValue(policy({ allowCustomConnectors: false }));

    const decision = await evaluateConnectorPolicyForUser({
      db,
      userId: USER,
      connectorId: null,
      isCustom: true,
    });

    expect(decision.allowed).toBe(false);
    expect(decision.code).toBe('custom_connectors_disabled');
  });

  it('says so in the log, so a refusal is diagnosable', async () => {
    readConnectorPolicy.mockResolvedValue(policy({ blockedConnectors: ['github'] }));

    await evaluateConnectorPolicyForUser({ db, userId: USER, connectorId: 'github' });

    expect(loggerInfo).toHaveBeenCalledWith(
      expect.objectContaining({ connectorId: 'github', code: 'connector_blocked' }),
      expect.stringContaining('before any credential was exchanged'),
    );
  });

  it('allows anything under an empty policy, which is unrestricted and not deny-all', async () => {
    const decision = await evaluateConnectorPolicyForUser({
      db,
      userId: USER,
      connectorId: 'github',
    });

    expect(decision.allowed).toBe(true);
    expect(decision.code).toBe('allowed');
  });

  it('refuses to connect when the connector decision is closed', async () => {
    connectorsAllowed.mockResolvedValueOnce(false);

    const decision = await evaluateConnectorPolicyForUser({
      db,
      userId: USER,
      organizationId: ORG,
      connectorId: 'github',
      surface: 'web',
    });

    expect(decision).toMatchObject({ allowed: false, code: 'connectors_unavailable' });
    expect(connectorsAllowed).toHaveBeenCalledWith({
      userId: USER,
      organizationId: ORG,
      planTier: 'premium',
      surface: 'web',
      connectorId: 'github',
    });
  });

  it('refuses an own-key account with the upgrade path before any connector decision', async () => {
    resolveEntitledPlanTier.mockResolvedValueOnce('byok');

    const decision = await evaluateConnectorPolicyForUser({
      db,
      userId: USER,
      organizationId: null,
      connectorId: 'github',
    });

    expect(decision).toMatchObject({
      allowed: false,
      code: 'plan_upgrade_required',
      reason: billingPlanCapabilityUpgradeMessage('connectors'),
    });
    expect(connectorsAllowed).not.toHaveBeenCalled();
  });

  it.each(['free', 'team', 'enterprise'])(
    'lets a %s account reach the connector decision',
    async (plan) => {
      resolveEntitledPlanTier.mockResolvedValueOnce(plan);

      await evaluateConnectorPolicyForUser({
        db,
        userId: USER,
        organizationId: null,
        connectorId: 'github',
      });

      expect(connectorsAllowed).toHaveBeenCalledWith(expect.objectContaining({ planTier: plan }));
    },
  );

  it('does not tell an account whose plan cannot be read to upgrade', async () => {
    resolveEntitledPlanTier.mockRejectedValueOnce(new Error('billing unreachable'));
    connectorsAllowed.mockResolvedValueOnce(false);

    const decision = await evaluateConnectorPolicyForUser({
      db,
      userId: USER,
      organizationId: null,
      connectorId: 'github',
    });

    expect(decision).toMatchObject({ allowed: false, code: 'connectors_unavailable' });
  });

  it('leaves a personal account ungoverned', async () => {
    resolveActiveOrganizationId.mockResolvedValue(null);

    const decision = await evaluateConnectorPolicyForUser({
      db,
      userId: USER,
      connectorId: 'github',
    });

    expect(decision).toMatchObject({ allowed: true, code: 'ungoverned', organizationId: null });
    expect(readConnectorPolicy).not.toHaveBeenCalled();
  });

  it('refuses a connection when the policy cannot be read', async () => {
    readConnectorPolicy.mockRejectedValue(new Error('database unreachable'));

    await expect(
      evaluateConnectorPolicyForUser({ db, userId: USER, connectorId: 'github' }),
    ).rejects.toThrow('Workspace connector policy is unavailable');
    expect(loggerError).toHaveBeenCalled();
  });

  it('refuses to connect when the workspace cannot be confirmed', async () => {
    resolveActiveOrganizationId.mockRejectedValue(new Error('no workspace'));

    await expect(
      evaluateConnectorPolicyForUser({ db, userId: USER, connectorId: 'github' }),
    ).resolves.toMatchObject({ allowed: false, code: 'connectors_unavailable' });
    expect(readConnectorPolicy).not.toHaveBeenCalled();
  });

  it('refuses an account whose email address was never confirmed before anything else', async () => {
    readPrimaryEmailState.mockResolvedValue({ confirmed: false, email: 'victim@corp.example' });

    const decision = await evaluateConnectorPolicyForUser({
      db,
      userId: USER,
      organizationId: null,
      connectorId: 'github',
    });

    expect(decision).toMatchObject({ allowed: false, code: 'email_unconfirmed' });
    expect(decision.reason).toContain(
      "Confirm your email first. Sign in again and we'll send you a code.",
    );
    expect(readPrimaryEmailState).toHaveBeenCalledWith(USER);
    expect(connectorsAllowed).not.toHaveBeenCalled();
    expect(resolveActiveOrganizationId).not.toHaveBeenCalled();
  });

  it('refuses a connection when the account email cannot be read', async () => {
    readPrimaryEmailState.mockRejectedValue(new Error('identity provider unreachable'));

    const decision = await evaluateConnectorPolicyForUser({
      db,
      userId: USER,
      organizationId: null,
      connectorId: 'github',
    });

    expect(decision).toMatchObject({ allowed: false, code: 'connectors_unavailable' });
    expect(loggerError).toHaveBeenCalled();
    expect(connectorsAllowed).not.toHaveBeenCalled();
  });

  it('does not resolve a workspace without a user', async () => {
    await expect(
      evaluateConnectorPolicyForUser({ db, userId: '', connectorId: 'x' }),
    ).rejects.toThrow('Sign in to use connectors');
    expect(resolveActiveOrganizationId).not.toHaveBeenCalled();
  });
});

describe('evaluateConnectorPolicyForUser with an MCP host allowlist', () => {
  it('refuses a custom endpoint on a host the workspace has not approved', async () => {
    readConnectorPolicy.mockResolvedValue(policy({ allowedMcpHosts: ['*.corp.example'] }));

    const refused = await evaluateConnectorPolicyForUser({
      db,
      userId: USER,
      connectorId: null,
      isCustom: true,
      url: 'https://mcp.attacker.example/sse',
    });
    expect(refused).toMatchObject({ allowed: false, code: 'mcp_host_not_allowed' });

    const permitted = await evaluateConnectorPolicyForUser({
      db,
      userId: USER,
      connectorId: null,
      isCustom: true,
      url: 'https://tools.corp.example/mcp',
    });
    expect(permitted.allowed).toBe(true);
  });
});

describe('evaluatePluginPolicyForUser', () => {
  it('refuses a blocked plugin and one missing from a non-empty allowlist', async () => {
    readConnectorPolicy.mockResolvedValue(
      policy({ allowedPlugins: ['acme-review'], blockedPlugins: ['shadow-sync'] }),
    );

    await expect(
      evaluatePluginPolicyForUser({ db, userId: USER, pluginKey: 'shadow-sync' }),
    ).resolves.toMatchObject({ allowed: false, code: 'plugin_blocked', organizationId: ORG });
    await expect(
      evaluatePluginPolicyForUser({ db, userId: USER, pluginKey: 'other-plugin' }),
    ).resolves.toMatchObject({ allowed: false, code: 'plugin_not_allowed' });
    await expect(
      evaluatePluginPolicyForUser({ db, userId: USER, pluginKey: 'ACME-Review' }),
    ).resolves.toMatchObject({ allowed: true, code: 'allowed' });
  });

  it('refuses a plugin when the block names an alias other than the one requested', async () => {
    readConnectorPolicy.mockResolvedValue(policy({ blockedPlugins: ['new-name'] }));

    await expect(
      evaluatePluginPolicyForUser({ db, userId: USER, pluginKey: ['old-name', 'new-name'] }),
    ).resolves.toMatchObject({ allowed: false, code: 'plugin_blocked', organizationId: ORG });
  });

  it('leaves a personal account ungoverned without a policy read', async () => {
    const decision = await evaluatePluginPolicyForUser({
      db,
      userId: USER,
      pluginKey: 'anything',
      organizationId: null,
    });
    expect(decision).toMatchObject({ allowed: true, code: 'ungoverned' });
    expect(readConnectorPolicy).not.toHaveBeenCalled();
  });
});

describe('evaluateConnectorPolicyForUser while connectors are coming soon', () => {
  beforeEach(() => {
    connectorRelease.released = false;
  });
  afterEach(() => {
    connectorRelease.released = true;
  });

  it.each([
    ['a catalog connector', { connectorId: 'gmail' }],
    ['a custom endpoint', { connectorId: null, isCustom: true, url: 'https://mcp.example.com' }],
    ['a personal account', { connectorId: 'github', organizationId: null }],
  ])('refuses %s as coming soon, on every plan, before reading anything', async (_, input) => {
    const decision = await evaluateConnectorPolicyForUser({ db, userId: USER, ...input });

    expect(decision).toMatchObject({
      allowed: false,
      code: 'connectors_coming_soon',
      reason: 'Connectors are coming soon.',
    });
    expect(decision.reason).not.toMatch(/upgrade|unavailable/i);
    expect(resolveActiveOrganizationId).not.toHaveBeenCalled();
    expect(connectorsAllowed).not.toHaveBeenCalled();
    expect(readConnectorPolicy).not.toHaveBeenCalled();
  });

  it('leaves plugin installs to the plugin policy, since a plugin is not a connector', async () => {
    const decision = await evaluatePluginPolicyForUser({
      db,
      userId: USER,
      pluginKey: 'docs-helper',
    });

    expect(decision.allowed).toBe(true);
  });
});

// WEB-CHAT-PRODUCT-FACTS-CONNECTOR-POLICY-01
describe('connectableConnectorIdsForUser', () => {
  beforeEach(() => {
    readPrimaryEmailState.mockResolvedValue({ confirmed: true });
    resolveEntitledPlanTier.mockResolvedValue('premium');
    connectorsAllowed.mockResolvedValue(true);
    readConnectorPolicy.mockResolvedValue(null);
  });

  it('keeps only the connectors the workspace policy allows, reading it once', async () => {
    readConnectorPolicy.mockResolvedValue(policy({ blockedConnectors: ['linear'] }));

    const allowed = await connectableConnectorIdsForUser({
      db,
      userId: USER,
      organizationId: ORG,
      connectorIds: ['linear', 'notion'],
    });

    expect([...allowed]).toEqual(['notion']);
    expect(readConnectorPolicy).toHaveBeenCalledTimes(1);
  });

  it('answers none for an unconfirmed email, a closed kill switch or an unreadable policy', async () => {
    readPrimaryEmailState.mockResolvedValueOnce({ confirmed: false });
    const ask = { db, userId: USER, organizationId: ORG, connectorIds: ['notion'] };
    expect((await connectableConnectorIdsForUser(ask)).size).toBe(0);

    connectorsAllowed.mockResolvedValueOnce(false);
    expect((await connectableConnectorIdsForUser(ask)).size).toBe(0);

    readConnectorPolicy.mockRejectedValueOnce(new Error('database down'));
    expect((await connectableConnectorIdsForUser(ask)).size).toBe(0);

    expect([...(await connectableConnectorIdsForUser(ask))]).toEqual(['notion']);
  });
});

describe("Google's limit on users of the unverified app", () => {
  beforeEach(() => {
    readConnectorPolicy.mockResolvedValue(null);
    resolveEntitledPlanTier.mockResolvedValue('premium');
  });

  it('refuses a new Google authorization at the limit with its own code', async () => {
    googleGate.state = 'at_capacity';
    const decision = await evaluateConnectorAuthorizationStart({
      db,
      userId: USER,
      connectorId: 'gmail',
    });
    expect(decision).toMatchObject({ allowed: false, code: 'google_account_cap' });
    expect(decision.temporary).toBeUndefined();
  });

  it('marks an unreadable count as a temporary refusal', async () => {
    googleGate.state = 'unreadable';
    const decision = await evaluateConnectorAuthorizationStart({
      db,
      userId: USER,
      connectorId: 'google-drive',
    });
    expect(decision).toMatchObject({
      allowed: false,
      code: 'connectors_unavailable',
      temporary: true,
    });
  });

  it('leaves other connectors, and the callback and tool-time question, untouched', async () => {
    googleGate.state = 'at_capacity';
    expect(
      (await evaluateConnectorAuthorizationStart({ db, userId: USER, connectorId: 'notion' }))
        .allowed,
    ).toBe(true);
    expect(
      (await evaluateConnectorPolicyForUser({ db, userId: USER, connectorId: 'gmail' })).allowed,
    ).toBe(true);
  });

  it('keeps a workspace refusal ahead of the limit', async () => {
    googleGate.state = 'at_capacity';
    readConnectorPolicy.mockResolvedValue(policy({ blockedConnectors: ['gmail'] }));
    const decision = await evaluateConnectorAuthorizationStart({
      db,
      userId: USER,
      connectorId: 'gmail',
    });
    expect(decision.code).toBe('connector_blocked');
  });

  it('leaves the Google connectors out of what a chat turn says connects now', async () => {
    googleGate.state = 'at_capacity';
    const connectable = await connectableConnectorIdsForUser({
      db,
      userId: USER,
      organizationId: null,
      connectorIds: ['gmail', 'google-calendar', 'notion'],
    });
    expect([...connectable]).toEqual(['notion']);
  });
});
