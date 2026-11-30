import { describe, expect, it } from 'vitest';
import {
  DEFAULT_WORKSPACE_CONTROLS,
  resolveWorkspaceControls,
  type WorkspaceControls,
  type WorkspacePolicyOverride,
  type WorkspacePolicyOverrideSubject,
} from '../enterprise';

function override(
  subjectType: WorkspacePolicyOverrideSubject,
  subjectId: string,
  inference: WorkspacePolicyOverride['layer']['inference'],
): WorkspacePolicyOverride {
  return {
    id: `${subjectType}-${subjectId}`,
    organizationId: 'org-1',
    subjectType,
    subjectId,
    layer: { inference },
    updatedAt: '2026-11-30T00:00:00.000Z',
  };
}

function workspace(inference: WorkspaceControls['inference']): WorkspaceControls {
  return { ...DEFAULT_WORKSPACE_CONTROLS, inference };
}

describe('the inference block across organisation, group and user layers', () => {
  it('carries the organisation layer unchanged when nothing narrows it', () => {
    const resolved = resolveWorkspaceControls(
      workspace({ processingLocations: ['us', 'eu'], blockedGateways: ['open_router'] }),
      [],
    );
    expect(resolved.inference).toEqual({
      processingLocations: ['eu', 'us'],
      blockedGateways: ['open_router'],
    });
  });

  it('intersects allow-lists so a group or user can only tighten', () => {
    const resolved = resolveWorkspaceControls(workspace({ processingLocations: ['us', 'eu'] }), [
      override('group', 'grp-1', { processingLocations: ['eu', 'ae'] }),
      override('user', 'user-1', { processingLocations: ['eu', 'us'] }),
    ]);
    expect(resolved.inference?.processingLocations).toEqual(['eu']);
    expect(
      resolved.blockingRules.filter((rule) => rule.control === 'inference').map((r) => r.scope),
    ).toEqual(['workspace', 'group']);
  });

  it('denies everything when the intersection is empty rather than reopening', () => {
    const resolved = resolveWorkspaceControls(workspace({ allowedOperators: ['openai'] }), [
      override('user', 'user-1', { allowedOperators: ['anthropic'] }),
    ]);
    expect(resolved.inference?.allowedOperators).toEqual([]);
  });

  it('never lets a lower layer lift an allow-list or drop a block', () => {
    const resolved = resolveWorkspaceControls(
      workspace({ allowedDevelopers: ['openai'], blockedOperators: ['baseten'] }),
      [override('user', 'user-1', { allowedDevelopers: null, blockedOperators: [] })],
    );
    expect(resolved.inference).toEqual({
      allowedDevelopers: ['openai'],
      blockedOperators: ['baseten'],
    });
  });

  it('unions block lists from every layer', () => {
    const resolved = resolveWorkspaceControls(workspace({ blockedOperators: ['baseten'] }), [
      override('role', 'member', { blockedOperators: ['wafer'] }),
      override('user', 'user-1', { blockedGateways: ['vercel_gateway'] }),
    ]);
    expect(resolved.inference).toEqual({
      blockedOperators: ['baseten', 'wafer'],
      blockedGateways: ['vercel_gateway'],
    });
  });

  it('lets a group impose a restriction the organisation did not', () => {
    const resolved = resolveWorkspaceControls(workspace(null), [
      override('group', 'grp-1', { allowedGateways: [] }),
    ]);
    expect(resolved.inference).toEqual({ allowedGateways: [] });
  });

  it('restricts nothing for a workspace with no inference block', () => {
    expect(resolveWorkspaceControls(workspace(undefined), []).inference).toBeNull();
  });
});
