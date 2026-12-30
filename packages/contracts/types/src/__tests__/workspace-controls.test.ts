import { describe, expect, it } from 'vitest';
import {
  AUTHORIZATION_STAGES,
  BUILT_IN_ORGANIZATION_ROLES,
  DEFAULT_WORKSPACE_CODE_CONTROLS,
  DEFAULT_WORKSPACE_CONTROLS,
  ENTERPRISE_DENIAL_STAGE,
  GRANTABLE_ORGANIZATION_PERMISSIONS,
  PRIMARY_OWNER_ONLY_PERMISSIONS,
  WORKSPACE_CODE_CONTROL_HINTS,
  WORKSPACE_CODE_CONTROL_KEYS,
  WORKSPACE_CODE_CONTROL_LABELS,
  WORKSPACE_CODE_TOGGLE_KEYS,
  WORKSPACE_POLICY_OVERRIDE_SUBJECTS,
  WORKSPACE_POLICY_SCOPES,
  builtInRoleKeyForMembershipRole,
  clampReasoningEffort,
  evaluateAuthorization,
  evaluateWorkspaceCodeAct,
  isCodeHostAllowed,
  isWorkspaceCountryAllowed,
  isGrantableOrganizationPermission,
  missingOrganizationPermissions,
  resolveDefaultModelId,
  resolveWorkspaceCodeControls,
  resolveWorkspaceControls,
  type AuthorizationSubject,
  type WorkspaceCodeControls,
  type WorkspaceControls,
  type WorkspacePolicyOverride,
  type WorkspacePolicyOverrideSubject,
} from '../enterprise';

function override(
  subjectType: WorkspacePolicyOverrideSubject,
  subjectId: string,
  layer: WorkspacePolicyOverride['layer'],
): WorkspacePolicyOverride {
  return {
    id: `${subjectType}-${subjectId}`,
    organizationId: 'org-1',
    subjectType,
    subjectId,
    layer,
    updatedAt: '2026-09-17T00:00:00.000Z',
  };
}

const workspace: WorkspaceControls = {
  ...DEFAULT_WORKSPACE_CONTROLS,
  featureAccess: { ...DEFAULT_WORKSPACE_CONTROLS.featureAccess, code: false },
  maxReasoningEffort: 'high',
};

describe('country restriction intersections', () => {
  it('keeps genuinely unrestricted defaults and empty configured layers unrestricted', () => {
    const controls = resolveWorkspaceControls(DEFAULT_WORKSPACE_CONTROLS, [
      override('role', 'empty', { allowedCountries: [] }),
    ]);
    expect(controls.countryRestrictionActive).toBe(false);
    expect(isWorkspaceCountryAllowed(controls, null)).toBe(true);
  });

  it('never reopens a disjoint intersection through a later layer or resolution', () => {
    const controls = resolveWorkspaceControls(DEFAULT_WORKSPACE_CONTROLS, [
      override('role', 'us', { allowedCountries: ['US'] }),
      override('group', 'de', { allowedCountries: ['DE'] }),
      override('user', 'us', { allowedCountries: ['US'] }),
    ]);
    expect(controls.allowedCountries).toEqual([]);
    expect(controls.countryRestrictionActive).toBe(true);
    expect(isWorkspaceCountryAllowed(controls, 'US')).toBe(false);
    expect(isWorkspaceCountryAllowed(controls, null)).toBe(false);
    const again = resolveWorkspaceControls(controls, [
      override('user', 'de', { allowedCountries: ['DE'] }),
    ]);
    expect(again.allowedCountries).toEqual([]);
    expect(again.countryRestrictionActive).toBe(true);
  });

  it('infers active restrictions from legacy lists even when spread over default false', () => {
    const controls = { ...DEFAULT_WORKSPACE_CONTROLS, allowedCountries: ['DE'] };
    expect(isWorkspaceCountryAllowed(controls, ' de ')).toBe(true);
    expect(isWorkspaceCountryAllowed(controls, 'US')).toBe(false);
    expect(isWorkspaceCountryAllowed(controls, undefined)).toBe(false);
  });
});

describe('organization permission grid', () => {
  it('gives the Primary Owner alone the three ownership permissions', () => {
    for (const [key, role] of Object.entries(BUILT_IN_ORGANIZATION_ROLES)) {
      const holdsOwnership = PRIMARY_OWNER_ONLY_PERMISSIONS.some((p) =>
        role.permissions.includes(p),
      );
      expect(holdsOwnership, key).toBe(key === 'primary_owner');
    }
    expect(BUILT_IN_ORGANIZATION_ROLES.primary_owner.assignable).toBe(false);
  });

  it('keeps Owner distinct from Primary Owner and above Admin', () => {
    const owner = new Set(BUILT_IN_ORGANIZATION_ROLES.owner.permissions);
    expect([...GRANTABLE_ORGANIZATION_PERMISSIONS].every((p) => owner.has(p))).toBe(true);
    expect(BUILT_IN_ORGANIZATION_ROLES.admin.permissions.every((p) => owner.has(p))).toBe(true);
    expect(BUILT_IN_ORGANIZATION_ROLES.admin.permissions).not.toContain('owners.manage');
  });

  it('makes a viewer read-only and a member able to share', () => {
    expect(BUILT_IN_ORGANIZATION_ROLES.viewer.permissions).toEqual(['content.read']);
    expect(BUILT_IN_ORGANIZATION_ROLES.member.permissions).toContain('content.share');
  });

  it('maps the membership owner to the Primary Owner role and every other role to itself', () => {
    expect(builtInRoleKeyForMembershipRole('owner')).toBe('primary_owner');
    expect(builtInRoleKeyForMembershipRole('viewer')).toBe('viewer');
  });

  it('never treats a Primary Owner permission as grantable', () => {
    expect(isGrantableOrganizationPermission('workspace.delete')).toBe(false);
    expect(isGrantableOrganizationPermission('audit.read')).toBe(true);
    expect(isGrantableOrganizationPermission('made.up')).toBe(false);
  });

  it('names exactly the permissions a granter lacks', () => {
    expect(
      missingOrganizationPermissions(['content.read'], ['content.read', 'policy.manage']),
    ).toEqual(['policy.manage']);
  });
});

describe('resolveWorkspaceControls', () => {
  it('returns the workspace defaults when nothing overrides them', () => {
    const resolved = resolveWorkspaceControls(workspace, []);
    expect(resolved.featureAccess.code).toBe(false);
    expect(resolved.appliedOverrideIds).toEqual([]);
  });

  it('refuses to let a user exception re-enable what a group or the workspace denied', () => {
    const resolved = resolveWorkspaceControls(workspace, [
      override('group', 'contractors', { featureAccess: { research: false } }),
      override('user', 'u-1', { featureAccess: { research: true, code: true } }),
    ]);
    expect(resolved.featureAccess.research).toBe(false);
    expect(resolved.featureAccess.code).toBe(false);
  });

  it('applies group overrides over role overrides', () => {
    const resolved = resolveWorkspaceControls(workspace, [
      override('role', 'engineering', { featureAccess: { work: true } }),
      override('group', 'interns', { featureAccess: { work: false } }),
    ]);
    expect(resolved.featureAccess.work).toBe(false);
  });

  it('takes the most restrictive value when a member is in two groups', () => {
    const resolved = resolveWorkspaceControls(workspace, [
      override('group', 'a', { featureAccess: { browser: true }, maxReasoningEffort: 'medium' }),
      override('group', 'b', { featureAccess: { browser: false }, maxReasoningEffort: 'low' }),
    ]);
    expect(resolved.featureAccess.browser).toBe(false);
    expect(resolved.maxReasoningEffort).toBe('low');
  });

  it('intersects country and surface restrictions inside one tier', () => {
    const resolved = resolveWorkspaceControls(workspace, [
      override('role', 'r1', { allowedCountries: ['US', 'DE'], allowedSurfaces: ['web', 'cli'] }),
      override('role', 'r2', { allowedCountries: ['DE', 'FR'], allowedSurfaces: ['web'] }),
    ]);
    expect(resolved.allowedCountries).toEqual(['DE']);
    expect(resolved.allowedSurfaces).toEqual(['web']);
  });

  it('keeps workspace settings a layer does not mention', () => {
    const resolved = resolveWorkspaceControls(workspace, [
      override('user', 'u-1', { defaultModelId: 'model-x' }),
    ]);
    expect(resolved.maxReasoningEffort).toBe('high');
    expect(resolved.defaultModelId).toBe('model-x');
  });
});

describe('clampReasoningEffort', () => {
  it('lowers an effort above the workspace maximum and leaves one below it alone', () => {
    expect(clampReasoningEffort('xhigh', 'medium')).toBe('medium');
    expect(clampReasoningEffort('low', 'medium')).toBe('low');
    expect(clampReasoningEffort('high', null)).toBe('high');
    expect(clampReasoningEffort(undefined, 'low')).toBeUndefined();
  });
});

const governed: WorkspaceControls = {
  ...DEFAULT_WORKSPACE_CONTROLS,
  featureAccess: { ...DEFAULT_WORKSPACE_CONTROLS.featureAccess, browser: false },
  maxReasoningEffort: 'high',
  allowedCountries: ['US', 'DE', 'FR'],
  allowedSurfaces: ['web', 'desktop', 'cli'],
};

describe('settings scopes', () => {
  it('names the workspace scope plus every override scope, workspace first', () => {
    expect(WORKSPACE_POLICY_SCOPES[0]).toBe('workspace');
    expect(WORKSPACE_POLICY_SCOPES.slice(1)).toEqual([...WORKSPACE_POLICY_OVERRIDE_SUBJECTS]);
    expect(WORKSPACE_POLICY_OVERRIDE_SUBJECTS).toEqual([
      'role',
      'group',
      'project',
      'device',
      'user',
    ]);
  });

  it('resolves project and device layers alongside role, group and user layers', () => {
    const resolved = resolveWorkspaceControls(DEFAULT_WORKSPACE_CONTROLS, [
      override('role', 'r-1', { featureAccess: { code: false } }),
      override('group', 'g-1', { featureAccess: { research: false } }),
      override('project', 'p-1', { featureAccess: { plugins: false } }),
      override('device', 'd-1', { featureAccess: { computer_use: false } }),
      override('user', 'u-1', { featureAccess: { schedules: false } }),
    ]);

    expect(resolved.featureAccess.code).toBe(false);
    expect(resolved.featureAccess.research).toBe(false);
    expect(resolved.featureAccess.plugins).toBe(false);
    expect(resolved.featureAccess.computer_use).toBe(false);
    expect(resolved.featureAccess.schedules).toBe(false);
    expect(resolved.appliedOverrideIds).toHaveLength(5);
  });

  it('is deterministic whatever order the layers arrive in', () => {
    const layers = [
      override('user', 'u-1', { maxReasoningEffort: 'medium' }),
      override('project', 'p-1', { allowedSurfaces: ['web', 'cli'] }),
      override('role', 'r-1', { allowedCountries: ['US', 'DE'] }),
      override('device', 'd-1', { featureAccess: { browser: true } }),
    ];
    const forwards = resolveWorkspaceControls(governed, layers, 7);
    const backwards = resolveWorkspaceControls(governed, [...layers].reverse(), 7);
    expect(backwards).toEqual(forwards);
  });
});

describe('a later layer may only narrow', () => {
  it('keeps an organization-wide deny that a group and a user exception both try to lift', () => {
    const resolved = resolveWorkspaceControls(governed, [
      override('group', 'g-1', { featureAccess: { browser: true } }),
      override('user', 'u-1', { featureAccess: { browser: true } }),
    ]);
    expect(resolved.featureAccess.browser).toBe(false);
  });

  it('never raises a reasoning cap, widens a country list or adds a surface', () => {
    const resolved = resolveWorkspaceControls(governed, [
      override('user', 'u-1', {
        maxReasoningEffort: 'max',
        allowedCountries: ['US', 'DE', 'FR', 'BR'],
        allowedSurfaces: ['web', 'desktop', 'cli', 'mobile'],
      }),
    ]);
    expect(resolved.maxReasoningEffort).toBe('high');
    expect(resolved.allowedCountries).toEqual(['US', 'DE', 'FR']);
    expect(resolved.allowedSurfaces).toEqual(['web', 'desktop', 'cli']);
  });
});

describe('rule version and blocking rules', () => {
  it('returns the rule version it was resolved from', () => {
    expect(resolveWorkspaceControls(governed, [], 42).revision).toBe(42);
    expect(resolveWorkspaceControls(governed, []).revision).toBe(0);
  });

  it('turns a feature off for one group and leaves it on for everyone else', () => {
    const withoutWork = override('group', 'g-1', { featureAccess: { work: false } });

    expect(
      resolveWorkspaceControls(DEFAULT_WORKSPACE_CONTROLS, [withoutWork]).featureAccess.work,
    ).toBe(false);
    expect(resolveWorkspaceControls(DEFAULT_WORKSPACE_CONTROLS, []).featureAccess.work).toBe(true);
  });

  it('names the layer that narrowed each control', () => {
    const resolved = resolveWorkspaceControls(governed, [
      override('group', 'g-1', { maxReasoningEffort: 'low' }),
    ]);

    const workspaceRules = resolved.blockingRules.filter((rule) => rule.scope === 'workspace');
    expect(workspaceRules.map((rule) => rule.control)).toEqual(
      expect.arrayContaining(['feature', 'reasoning_effort', 'country', 'surface']),
    );

    const groupRule = resolved.blockingRules.find((rule) => rule.scope === 'group');
    expect(groupRule).toMatchObject({
      control: 'reasoning_effort',
      overrideId: 'group-g-1',
      subjectId: 'g-1',
      reason: 'reasoning_effort_capped',
    });
  });

  it('records no blocking rule for a workspace that restricts nothing', () => {
    expect(resolveWorkspaceControls(DEFAULT_WORKSPACE_CONTROLS, []).blockingRules).toEqual([]);
  });
});

describe('a default model is not a grant', () => {
  it('takes the most specific layer that sets one', () => {
    const resolved = resolveWorkspaceControls(governed, [
      override('role', 'r-1', { defaultModelId: 'role-model' }),
      override('user', 'u-1', { defaultModelId: 'user-model' }),
    ]);
    expect(resolved.defaultModelId).toBe('user-model');
  });

  it('drops a default the model policy does not permit', () => {
    expect(resolveDefaultModelId('m-1', { allowedModelIds: ['m-2'] })).toEqual({
      modelId: null,
      resolution: 'not_permitted',
    });
    expect(resolveDefaultModelId('m-1', { blockedModelIds: ['m-1'] })).toEqual({
      modelId: null,
      resolution: 'not_permitted',
    });
    expect(resolveDefaultModelId('m-1', { allowedModelIds: ['m-1'] })).toEqual({
      modelId: 'm-1',
      resolution: 'permitted',
    });
    expect(resolveDefaultModelId(null, {})).toEqual({ modelId: null, resolution: 'not_set' });
  });
});

describe('authorization precedence', () => {
  function subject(patch: Partial<AuthorizationSubject> = {}): AuthorizationSubject {
    return {
      organizationId: 'org-1',
      isMember: true,
      isPrimaryOwner: false,
      permissions: ['content.read', 'content.share'],
      entitledFeatures: null,
      controls: DEFAULT_WORKSPACE_CONTROLS,
      policyRevision: 3,
      ...patch,
    };
  }

  it('answers with the earliest refusal, not an incidental later one', () => {
    const decision = evaluateAuthorization(
      subject({
        isMember: false,
        controls: {
          ...DEFAULT_WORKSPACE_CONTROLS,
          featureAccess: { ...DEFAULT_WORKSPACE_CONTROLS.featureAccess, code: false },
        },
      }),
      { permission: 'policy.manage', feature: 'code' },
    );
    expect(decision.allowed).toBe(false);
    if (decision.allowed) return;
    expect(decision.denial.code).toBe('not_a_member');
    expect(decision.denial.stage).toBe('membership');
  });

  it('refuses a capability the plan does not include even to a permitted member', () => {
    const decision = evaluateAuthorization(
      subject({ permissions: ['content.read'], entitledFeatures: ['work'] }),
      { feature: 'code' },
    );
    expect(decision.allowed).toBe(false);
    if (decision.allowed) return;
    expect(decision.denial.code).toBe('plan_does_not_include');
  });

  it('lets policy refuse a feature the member holds every permission for', () => {
    const decision = evaluateAuthorization(
      subject({
        permissions: ['content.read', 'content.share', 'policy.manage'],
        controls: {
          ...DEFAULT_WORKSPACE_CONTROLS,
          featureAccess: { ...DEFAULT_WORKSPACE_CONTROLS.featureAccess, browser: false },
        },
      }),
      { permission: 'policy.manage', feature: 'browser' },
    );
    expect(decision.allowed).toBe(false);
    if (decision.allowed) return;
    expect(decision.denial.code).toBe('feature_disabled');
    expect(decision.denial.stage).toBe('policy');
    expect(decision.denial.blockingRule).toBe('featureAccess.browser');
    expect(decision.denial.policyRevision).toBe(3);
  });

  it('withholds a rollout without ever granting one', () => {
    const withheld = evaluateAuthorization(subject({ withheldByRollout: ['work'] }), {
      feature: 'work',
    });
    expect(withheld.allowed).toBe(false);
    if (withheld.allowed) return;
    expect(withheld.denial.code).toBe('rollout_withheld');
  });

  it('gives every denial code a stage', () => {
    for (const [code, stage] of Object.entries(ENTERPRISE_DENIAL_STAGE)) {
      expect(AUTHORIZATION_STAGES, code).toContain(stage);
    }
  });

  it('answers personal scope without a workspace to govern it', () => {
    const decision = evaluateAuthorization(subject({ organizationId: null, isMember: false }), {
      feature: 'code',
    });
    expect(decision.allowed).toBe(true);
  });
});

describe('organization Code controls', () => {
  const codeGoverned: WorkspaceCodeControls = {
    ...DEFAULT_WORKSPACE_CODE_CONTROLS,
    allowGithubConnection: false,
    allowedEgressHosts: ['api.example.com', 'git.example.com'],
    sessionRetentionDays: 90,
  };

  it('defaults every Code connection to allowed, so an ungoverned workspace is unchanged', () => {
    const resolved = resolveWorkspaceCodeControls(DEFAULT_WORKSPACE_CODE_CONTROLS, []);
    for (const key of WORKSPACE_CODE_TOGGLE_KEYS) expect(resolved[key]).toBe(true);
    expect(resolved.sessionRetentionDays).toBeNull();
    expect(resolved.blockingRules).toEqual([]);
  });

  it('names the workspace layer that turned a connection off', () => {
    const resolved = resolveWorkspaceCodeControls(codeGoverned, [], 7);
    expect(resolved.allowGithubConnection).toBe(false);
    expect(resolved.revision).toBe(7);
    expect(resolved.blockingRules).toContainEqual({
      control: 'code',
      scope: 'workspace',
      overrideId: null,
      subjectId: null,
      codeControl: 'allowGithubConnection',
      reason: 'code_control_disabled',
    });
  });

  it('lets a group exception take desktop sync and MCP away but never give GitHub back', () => {
    const resolved = resolveWorkspaceCodeControls(codeGoverned, [
      override('group', 'g-1', { code: { allowDesktopCloudSync: false, allowMcpServers: false } }),
      override('user', 'u-1', { code: { allowGithubConnection: true } }),
    ]);
    expect(resolved.allowDesktopCloudSync).toBe(false);
    expect(resolved.allowMcpServers).toBe(false);
    expect(resolved.allowGithubConnection).toBe(false);
    expect(resolved.appliedOverrideIds).toEqual(['group-g-1', 'user-u-1']);
  });

  it('intersects host lists and only ever shortens retention', () => {
    const resolved = resolveWorkspaceCodeControls(codeGoverned, [
      override('role', 'r-1', {
        code: {
          allowedEgressHosts: ['api.example.com', 'other.example.com'],
          sessionRetentionDays: 30,
        },
      }),
      override('user', 'u-1', { code: { sessionRetentionDays: 365 } }),
    ]);
    expect(resolved.allowedEgressHosts).toEqual(['api.example.com']);
    expect(resolved.sessionRetentionDays).toBe(30);
    expect(
      resolved.blockingRules.filter((rule) => rule.codeControl === 'sessionRetentionDays'),
    ).toHaveLength(2);
  });

  it('keeps disjoint host and MCP restrictions closed through later layers and re-resolution', () => {
    const base = {
      ...DEFAULT_WORKSPACE_CODE_CONTROLS,
      allowedMcpServers: ['first.example'],
      allowedEgressHosts: ['first.example'],
    };
    const resolved = resolveWorkspaceCodeControls(base, [
      override('group', 'g-1', {
        code: { allowedMcpServers: ['second.example'], allowedEgressHosts: ['second.example'] },
      }),
      override('user', 'u-1', {
        code: { allowedMcpServers: ['third.example'], allowedEgressHosts: ['third.example'] },
      }),
    ]);
    for (const policy of [resolved, resolveWorkspaceCodeControls(resolved, [])]) {
      expect(policy.allowedMcpServers).toEqual([]);
      expect(policy.allowedEgressHosts).toEqual([]);
      expect(policy.mcpRestrictionActive).toBe(true);
      expect(policy.egressRestrictionActive).toBe(true);
      expect(policy.allowMcpServers).toBe(true);
      for (const host of [undefined, 'first.example', 'second.example', 'third.example']) {
        expect(
          evaluateWorkspaceCodeAct(policy, { act: 'use_mcp_server', server: host }).allowed,
        ).toBe(false);
        expect(evaluateWorkspaceCodeAct(policy, { act: 'reach_host', host }).allowed).toBe(false);
      }
      expect(evaluateWorkspaceCodeAct(policy, { act: 'connect_github' }).allowed).toBe(true);
    }
    expect(base.allowedMcpServers).toEqual(['first.example']);
    expect(resolved.blockingRules).toContainEqual(
      expect.objectContaining({
        subjectId: 'g-1',
        codeControl: 'allowedMcpServers',
        reason: 'code_control_narrowed',
      }),
    );
  });

  it('distinguishes unrestricted defaults from an active empty effective restriction', () => {
    const defaults = resolveWorkspaceCodeControls(DEFAULT_WORKSPACE_CODE_CONTROLS, []);
    expect(defaults.mcpRestrictionActive).toBe(false);
    expect(defaults.egressRestrictionActive).toBe(false);
    expect(evaluateWorkspaceCodeAct(defaults, { act: 'use_mcp_server' }).allowed).toBe(true);
    expect(evaluateWorkspaceCodeAct(defaults, { act: 'reach_host' }).allowed).toBe(true);
    const single = resolveWorkspaceCodeControls(
      {
        ...DEFAULT_WORKSPACE_CODE_CONTROLS,
        allowedMcpServers: ['*.example.com'],
      },
      [override('user', 'u-1', { code: { allowedMcpServers: [] } })],
    );
    expect(single.mcpRestrictionActive).toBe(true);
    expect(
      evaluateWorkspaceCodeAct(single, { act: 'use_mcp_server', server: 'example.com' }).allowed,
    ).toBe(true);
    expect(
      evaluateWorkspaceCodeAct(single, { act: 'use_mcp_server', server: 'elsewhere.test' }).allowed,
    ).toBe(false);
    expect(WORKSPACE_CODE_CONTROL_KEYS).not.toContain('mcpRestrictionActive');
    expect(WORKSPACE_CODE_CONTROL_KEYS).not.toContain('egressRestrictionActive');
  });

  it('reads an empty allow list as no rule and a populated one as exhaustive', () => {
    expect(isCodeHostAllowed([], 'anything.example.com')).toBe(true);
    expect(isCodeHostAllowed([], null)).toBe(true);
    expect(isCodeHostAllowed(['api.example.com'], 'API.Example.com')).toBe(true);
    expect(isCodeHostAllowed(['api.example.com'], 'evil.com')).toBe(false);
    expect(isCodeHostAllowed(['api.example.com'], null)).toBe(false);
    expect(isCodeHostAllowed(['*.example.com'], 'mcp.example.com')).toBe(true);
    expect(isCodeHostAllowed(['*.example.com'], 'example.com')).toBe(true);
    expect(isCodeHostAllowed(['*.example.com'], 'notexample.com')).toBe(false);
  });

  it('gives every Code control a label and a hint an administrator can read', () => {
    for (const key of WORKSPACE_CODE_CONTROL_KEYS) {
      expect(WORKSPACE_CODE_CONTROL_LABELS[key]).toBeTruthy();
      expect(WORKSPACE_CODE_CONTROL_HINTS[key]).toBeTruthy();
    }
  });
});

describe('opt-in workspace features', () => {
  const override = (layer: WorkspacePolicyOverride['layer']): WorkspacePolicyOverride => ({
    id: 'override-1',
    organizationId: 'org-1',
    subjectType: 'role',
    subjectId: 'member',
    layer,
    updatedAt: '2026-09-29T00:00:00.000Z',
  });

  it('holds fast mode off until the workspace turns it on, and lets overrides only narrow it', () => {
    expect(resolveWorkspaceControls(DEFAULT_WORKSPACE_CONTROLS, []).featureAccess.fast_mode).toBe(
      false,
    );
    const enabled: WorkspaceControls = {
      ...DEFAULT_WORKSPACE_CONTROLS,
      featureAccess: { ...DEFAULT_WORKSPACE_CONTROLS.featureAccess, fast_mode: true },
    };
    expect(resolveWorkspaceControls(enabled, []).featureAccess.fast_mode).toBe(true);
    expect(
      resolveWorkspaceControls(enabled, [override({ featureAccess: { fast_mode: false } })])
        .featureAccess.fast_mode,
    ).toBe(false);
    expect(
      resolveWorkspaceControls(DEFAULT_WORKSPACE_CONTROLS, [
        override({ featureAccess: { fast_mode: true } }),
      ]).featureAccess.fast_mode,
    ).toBe(false);
  });
});
