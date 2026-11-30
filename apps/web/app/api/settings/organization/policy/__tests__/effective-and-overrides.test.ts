import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { EFFECTIVE_WORKSPACE_POLICY_SCHEMA_VERSION } from '@agiworkforce/types';

vi.mock('server-only', () => ({}));

const mocks = vi.hoisted(() => ({
  effective: vi.fn(),
  permissions: new Set<string>(['content.read']),
  role: 'member',
  subjectExists: vi.fn(async () => true),
  upsert: vi.fn(),
  audit: vi.fn(),
}));

vi.mock('@/lib/rate-limit', () => ({ withRateLimit: vi.fn(async () => null) }));
vi.mock('@/lib/csrf', () => ({ requireCsrfToken: vi.fn(async () => null) }));
vi.mock('@/lib/logger', () => ({
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/server/rls-db', () => ({
  getUserScopedDb: vi.fn(async () => ({ db: {}, userId: 'user-1', organizationId: ORG })),
}));
vi.mock('@/lib/server/neon-db', () => ({ getNeonDb: vi.fn(() => ({})) }));
vi.mock('@/lib/security-audit', () => ({ recordAuditEvent: mocks.audit }));
vi.mock('@/lib/services/organization-policy-gate', () => ({
  resolveEffectiveWorkspaceControls: mocks.effective,
}));
vi.mock('@/app/api/settings/team/team-admin-access', () => ({
  requireTeamAdminAccess: vi.fn(async () => ({ canManageTeam: true })),
}));
vi.mock('@/lib/services/organization-permission-service', async () => {
  const { createError } = await import('@/lib/errors');
  return {
    resolveOrganizationAccess: vi.fn(async (organizationId: string) => ({
      organizationId,
      role: mocks.role,
      permissions: mocks.permissions,
    })),
    requirePermission: (
      access: { permissions: Set<string> },
      permission: string,
      message: string,
    ) => {
      if (!access.permissions.has(permission)) throw createError.forbidden(message).asUserSafe();
      return access;
    },
  };
});
vi.mock('@/lib/services/organization-policy-override-service', () => ({
  listPolicyOverrides: vi.fn(async () => []),
  policySubjectExists: mocks.subjectExists,
  upsertPolicyOverride: mocks.upsert,
}));

const ORG = '11111111-1111-4111-8111-111111111111';
const CURRENT_ETAG = `"v${EFFECTIVE_WORKSPACE_POLICY_SCHEMA_VERSION}:${ORG}:4:o-1"`;

const { GET: getEffective } = await import('../effective/route');
const { PUT: putOverride } = await import('../overrides/route');

function effectiveRequest(etag?: string) {
  return new NextRequest('https://agiworkforce.com/api/settings/organization/policy/effective', {
    headers: etag ? { 'if-none-match': etag } : {},
  });
}

function overrideRequest(body: unknown) {
  return new NextRequest('https://agiworkforce.com/api/settings/organization/policy/overrides', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.permissions = new Set(['content.read']);
  mocks.role = 'member';
  mocks.subjectExists.mockResolvedValue(true);
  mocks.effective.mockResolvedValue({
    organizationId: ORG,
    revision: 4,
    controls: {
      featureAccess: { code: false },
      defaultModelId: null,
      maxReasoningEffort: 'low',
      allowedCountries: [],
      countryRestrictionActive: false,
      allowedSurfaces: null,
      appliedOverrideIds: ['o-1'],
    },
    code: {
      allowDesktopCloudSync: false,
      allowGithubConnection: false,
      allowMcpServers: false,
      allowAutomatedReview: true,
      allowedMcpServers: ['mcp.example.com'],
      mcpRestrictionActive: true,
      egressRestrictionActive: true,
      allowedEgressHosts: ['api.example.com'],
      sessionRetentionDays: 7,
      appliedOverrideIds: ['o-1'],
      revision: 4,
      blockingRules: [{ control: 'code', scope: 'workspace', codeControl: 'allowMcpServers' }],
    },
  });
});

describe('GET /api/settings/organization/policy/effective', () => {
  it('returns the caller’s layered controls with the revision as an ETag', async () => {
    const response = await getEffective(effectiveRequest());

    expect(response.status).toBe(200);
    expect(response.headers.get('etag')).toBe(CURRENT_ETAG);
    expect(await response.json()).toMatchObject({
      governed: true,
      revision: 4,
      schemaVersion: EFFECTIVE_WORKSPACE_POLICY_SCHEMA_VERSION,
    });
  });

  it('tells the client which Code connections the workspace permits', async () => {
    const body = await (await getEffective(effectiveRequest())).json();

    expect(body.code).toMatchObject({
      allowDesktopCloudSync: false,
      allowGithubConnection: false,
      allowMcpServers: false,
      allowedEgressHosts: ['api.example.com'],
      sessionRetentionDays: 7,
    });
    expect(body.code.blockingRules[0]).toMatchObject({ codeControl: 'allowMcpServers' });
  });

  it('projects MCP denial for older readers without mutating canonical controls', async () => {
    const effective = {
      organizationId: ORG,
      revision: 4,
      controls: { appliedOverrideIds: [] },
      code: {
        allowMcpServers: true,
        allowedMcpServers: [],
        allowedEgressHosts: [],
        mcpRestrictionActive: true,
        egressRestrictionActive: true,
      },
    };
    mocks.effective.mockResolvedValueOnce(effective);
    const body = await (await getEffective(effectiveRequest())).json();
    expect(body.code.allowMcpServers).toBe(false);
    expect(body.code.mcpRestrictionActive).toBe(true);
    expect(body.code.egressRestrictionActive).toBe(true);
    expect(effective.code.allowMcpServers).toBe(true);
  });

  it('refreshes a v2 representation even when the tenant revision is unchanged', async () => {
    const response = await getEffective(effectiveRequest(`"v2:${ORG}:4:o-1"`));
    expect(response.status).toBe(200);
    expect(response.headers.get('etag')).toBe(CURRENT_ETAG);
  });

  it('never sends a member the inference block or its locations', async () => {
    const resolved = await mocks.effective();
    mocks.effective.mockResolvedValueOnce({
      ...resolved,
      controls: {
        ...resolved.controls,
        inference: { processingLocations: ['eu'], blockedOperators: ['baseten'] },
        blockingRules: [
          { control: 'inference', scope: 'workspace', inferenceControl: 'processingLocations' },
          { control: 'feature', scope: 'workspace', feature: 'code' },
        ],
      },
    });
    const body = await (await getEffective(effectiveRequest())).json();

    expect(body.controls).not.toHaveProperty('inference');
    expect(JSON.stringify(body)).not.toContain('processingLocations');
    expect(body.controls.blockingRules).toEqual([
      { control: 'feature', scope: 'workspace', feature: 'code' },
    ]);
  });

  it('answers 304 when the client already holds this revision', async () => {
    const response = await getEffective(effectiveRequest(CURRENT_ETAG));
    expect(response.status).toBe(304);
  });

  it('refreshes a legacy representation even when the tenant revision is unchanged', async () => {
    const response = await getEffective(effectiveRequest(`"${ORG}:4:o-1"`));
    expect(response.status).toBe(200);
    expect(response.headers.get('etag')).toBe(CURRENT_ETAG);
  });

  it('answers a new body once the revision moves', async () => {
    mocks.effective.mockResolvedValueOnce({
      organizationId: ORG,
      revision: 5,
      controls: { appliedOverrideIds: [] },
      code: {
        allowMcpServers: true,
        allowedMcpServers: [],
        mcpRestrictionActive: false,
        egressRestrictionActive: false,
      },
    });
    const response = await getEffective(effectiveRequest(CURRENT_ETAG));
    expect(response.status).toBe(200);
  });

  it('fails closed with a 503 when the policy cannot be read', async () => {
    const { createError } = await import('@/lib/errors');
    mocks.effective.mockRejectedValueOnce(createError.serviceUnavailable('down').asUserSafe());
    const response = await getEffective(effectiveRequest());
    expect(response.status).toBe(503);
  });
});

describe('PUT /api/settings/organization/policy/overrides', () => {
  it.each(['admin', 'member', 'viewer'])(
    'refuses a %s with policy.manage turning on fast mode through an override',
    async (role) => {
      mocks.role = role;
      mocks.permissions = new Set(['content.read', 'policy.manage']);
      const response = await putOverride(
        overrideRequest({
          subjectType: 'user',
          subjectId: 'user-2',
          layer: { featureAccess: { fast_mode: true } },
        }),
      );
      expect(response.status).toBe(403);
      expect(mocks.upsert).not.toHaveBeenCalled();
    },
  );

  it('allows the Owner with policy.manage turning on fast mode through an override', async () => {
    mocks.role = 'owner';
    mocks.permissions = new Set(['content.read', 'policy.manage']);
    mocks.upsert.mockResolvedValueOnce({ id: 'fast-override' });
    const response = await putOverride(
      overrideRequest({
        subjectType: 'user',
        subjectId: 'user-2',
        layer: { featureAccess: { fast_mode: true } },
      }),
    );
    expect(response.status).toBe(200);
    expect(mocks.upsert).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ layer: { featureAccess: { fast_mode: true } } }),
    );
  });

  it('still refuses the Owner without policy.manage', async () => {
    mocks.role = 'owner';
    const response = await putOverride(
      overrideRequest({
        subjectType: 'user',
        subjectId: 'user-2',
        layer: { featureAccess: { fast_mode: true } },
      }),
    );
    expect(response.status).toBe(403);
    expect(mocks.upsert).not.toHaveBeenCalled();
  });

  it('refuses a member without policy.manage', async () => {
    const response = await putOverride(
      overrideRequest({
        subjectType: 'user',
        subjectId: 'user-2',
        layer: { featureAccess: { code: true } },
      }),
    );
    expect(response.status).toBe(403);
    expect(mocks.upsert).not.toHaveBeenCalled();
  });

  it('stores a Code control narrowed for one member', async () => {
    mocks.permissions = new Set(['content.read', 'policy.manage']);
    mocks.upsert.mockResolvedValueOnce({ id: 'o-code' });

    const response = await putOverride(
      overrideRequest({
        subjectType: 'user',
        subjectId: 'user-2',
        layer: { code: { allowDesktopCloudSync: false } },
      }),
    );

    expect(response.status).toBe(200);
    expect(mocks.upsert).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ layer: { code: { allowDesktopCloudSync: false } } }),
    );
    expect(mocks.audit).toHaveBeenCalledWith(
      expect.objectContaining({ detail: expect.objectContaining({ changedKeys: ['code'] }) }),
    );
  });

  it('refuses a Code control the product does not define', async () => {
    mocks.permissions = new Set(['content.read', 'policy.manage']);

    const response = await putOverride(
      overrideRequest({
        subjectType: 'user',
        subjectId: 'user-2',
        layer: { code: { notAControl: false } },
      }),
    );

    expect(response.status).toBe(400);
    expect(mocks.upsert).not.toHaveBeenCalled();
  });

  it('stores an inference restriction narrowed for one group, named by registry ids', async () => {
    mocks.permissions = new Set(['policy.manage']);
    mocks.upsert.mockImplementation(async (_db, input) => ({ id: 'o-2', ...input }));
    const response = await putOverride(
      overrideRequest({
        subjectType: 'group',
        subjectId: 'grp-1',
        layer: { inference: { blockedOperators: ['Baseten'], allowedGateways: [] } },
      }),
    );

    expect(response.status).toBe(200);
    expect(mocks.upsert).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        layer: { inference: { blockedOperators: ['baseten'], allowedGateways: [] } },
      }),
    );
  });

  it('refuses an inference restriction naming an id no route carries', async () => {
    mocks.permissions = new Set(['policy.manage']);
    const response = await putOverride(
      overrideRequest({
        subjectType: 'group',
        subjectId: 'grp-1',
        layer: { inference: { blockedOperators: ['not-a-real-operator'] } },
      }),
    );

    expect(response.status).toBe(400);
    expect(mocks.upsert).not.toHaveBeenCalled();
  });

  it('refuses an exception for someone outside the workspace', async () => {
    mocks.permissions = new Set(['content.read', 'policy.manage']);
    mocks.subjectExists.mockResolvedValueOnce(false);
    const response = await putOverride(
      overrideRequest({
        subjectType: 'user',
        subjectId: 'stranger',
        layer: { featureAccess: { code: true } },
      }),
    );
    expect(response.status).toBe(404);
    expect(mocks.upsert).not.toHaveBeenCalled();
  });

  it('writes only the controls the exception sets and records it in the audit trail', async () => {
    mocks.permissions = new Set(['content.read', 'policy.manage']);
    mocks.upsert.mockResolvedValueOnce({
      id: 'o-2',
      organizationId: ORG,
      subjectType: 'group',
      subjectId: 'g-1',
      layer: { featureAccess: { research: false } },
      updatedAt: '2026-09-17T00:00:00.000Z',
    });

    const response = await putOverride(
      overrideRequest({
        subjectType: 'group',
        subjectId: 'g-1',
        layer: { featureAccess: { research: false } },
      }),
    );

    expect(response.status).toBe(200);
    expect(mocks.upsert).toHaveBeenCalledWith(expect.anything(), {
      organizationId: ORG,
      subjectType: 'group',
      subjectId: 'g-1',
      layer: { featureAccess: { research: false } },
      actorUserId: 'user-1',
    });
    expect(mocks.audit).toHaveBeenCalledWith(
      expect.objectContaining({ eventType: 'admin_policy_changed' }),
    );
  });

  it('rejects an exception that sets nothing', async () => {
    mocks.permissions = new Set(['content.read', 'policy.manage']);
    const response = await putOverride(
      overrideRequest({ subjectType: 'user', subjectId: 'user-2', layer: {} }),
    );
    expect(response.status).toBe(400);
  });
});
