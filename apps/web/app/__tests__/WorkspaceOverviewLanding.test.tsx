import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  redirect: vi.fn(),
  getRequestIdentity: vi.fn(),
  resolveActiveOrganizationAccess: vi.fn(),
}));

vi.mock('next/navigation', () => ({ redirect: mocks.redirect }));
vi.mock('@/lib/server/identity', async (importOriginal) => ({
  ...(await importOriginal<IdentityModule>()),
  getRequestIdentity: mocks.getRequestIdentity,
}));
vi.mock('@/lib/services/organization-permission-service', async (importOriginal) => ({
  ...(await importOriginal<PermissionModule>()),
  resolveActiveOrganizationAccess: mocks.resolveActiveOrganizationAccess,
}));
vi.mock('@/features/workspace-console/components/WorkspacePostureOverview', () => ({
  WorkspacePostureOverview: () => null,
}));

type IdentityModule = typeof import('@/lib/server/identity');
type PermissionModule = typeof import('@/lib/services/organization-permission-service');

import WorkspaceOverviewPage from '../workspace/page';

function signedInWith(role: string, permissions: string[]) {
  mocks.resolveActiveOrganizationAccess.mockResolvedValue({
    organizationId: 'org-1',
    role,
    permissions: new Set(permissions),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getRequestIdentity.mockResolvedValue({ subject: 'user-1' });
});

describe('the first page of the workspace console', () => {
  it('sends a role without the security overview to the first page it opens', async () => {
    signedInWith('member', ['content.read', 'billing.read']);
    await WorkspaceOverviewPage();
    expect(mocks.redirect).toHaveBeenCalledWith('/workspace/usage');
  });

  it.each([
    ['an admin', 'admin', []],
    ['an auditor', 'member', ['audit.read']],
    ['a member the layout turns away', 'member', ['content.read']],
  ])('keeps %s where they are', async (_who, role, permissions) => {
    signedInWith(role, permissions);
    await WorkspaceOverviewPage();
    expect(mocks.redirect).not.toHaveBeenCalled();
  });

  it('leaves a failed membership read to the layout', async () => {
    mocks.resolveActiveOrganizationAccess.mockRejectedValue(new Error('database down'));
    await WorkspaceOverviewPage();
    expect(mocks.redirect).not.toHaveBeenCalled();
  });
});
