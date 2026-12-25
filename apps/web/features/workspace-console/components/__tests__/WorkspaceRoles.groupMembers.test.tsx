import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  BUILT_IN_ORGANIZATION_ROLES,
  GRANTABLE_ORGANIZATION_PERMISSIONS,
} from '@agiworkforce/types';

const mocks = vi.hoisted(() => ({
  members: vi.fn(),
  setMembers: vi.fn(async () => undefined),
  groupsError: null as Error | null,
}));

function mutation() {
  return { mutate: vi.fn(), mutateAsync: vi.fn(), isPending: false, error: null };
}

vi.mock('../../hooks/use-workspace-roles', async (importOriginal) => ({
  ...(await importOriginal<ImportedModule1>()),
  useWorkspaceRoles: () => ({
    isPending: false,
    isError: false,
    data: {
      organizationId: 'org-1',
      currentUserId: 'admin-1',
      currentUserRole: 'admin',
      currentUserPermissions: [...BUILT_IN_ORGANIZATION_ROLES.admin.permissions],
      canManageRoles: true,
      canManageGroups: true,
      grantablePermissions: [...GRANTABLE_ORGANIZATION_PERMISSIONS],
      primaryOwnerOnlyPermissions: [],
      roles: [],
      memberRoleGrants: {},
    },
  }),
  useWorkspaceGroups: () => ({
    isPending: false,
    isError: mocks.groupsError !== null,
    error: mocks.groupsError,
    refetch: vi.fn(),
    data: mocks.groupsError
      ? undefined
      : {
          canManageGroups: true,
          groups: [
            {
              id: 'group-1',
              displayName: 'Engineering',
              memberCount: 0,
              roleIds: [],
              managerUserIds: [],
              source: { kind: 'workspace' },
            },
          ],
        },
  }),
  useCreateWorkspaceRole: mutation,
  useUpdateWorkspaceRole: mutation,
  useDeleteWorkspaceRole: mutation,
  useSetMemberRoles: mutation,
  useSetGroupRoles: mutation,
  useSetGroupManagers: mutation,
  useCreateWorkspaceGroup: mutation,
  useRenameWorkspaceGroup: mutation,
  useDeleteWorkspaceGroup: mutation,
  useSetWorkspaceGroupMembers: () => ({ ...mutation(), mutateAsync: mocks.setMembers }),
  useWorkspaceGroupMembers: () => mocks.members(),
}));

vi.mock('@/features/settings/hooks/use-settings-queries', async (importOriginal) => ({
  ...(await importOriginal<ImportedModule0>()),
  useTeamMembers: () => ({
    isError: false,
    data: [
      { userId: 'user-1', name: 'Ada Admin', email: 'ada@acme.test', role: 'admin' },
      { userId: 'user-2', name: 'Vera Viewer', email: 'vera@acme.test', role: 'viewer' },
    ],
  }),
}));

import { WorkspaceRoles } from '../WorkspaceRoles';

function serverMembers(userIds: string[]) {
  mocks.members.mockReturnValue({
    data: { userIds },
    isPending: false,
    error: null,
  });
}

function selectedIds(): string[] {
  const select = screen.getByLabelText('Members') as HTMLSelectElement;
  return Array.from(select.selectedOptions, (option) => option.value);
}

function pick(userId: string) {
  const select = screen.getByLabelText('Members') as HTMLSelectElement;
  for (const option of Array.from(select.options)) option.selected = option.value === userId;
  fireEvent.change(select);
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.groupsError = null;
});

describe('WorkspaceRoles group members draft', () => {
  it('keeps an unsaved member selection when the saved members change underneath it', () => {
    serverMembers([]);
    const { rerender } = render(<WorkspaceRoles />);

    pick('user-1');
    expect(selectedIds()).toEqual(['user-1']);

    serverMembers(['user-2']);
    rerender(<WorkspaceRoles />);

    expect(selectedIds()).toEqual(['user-1']);
  });

  it('adopts the saved members when nothing is unsaved', () => {
    serverMembers([]);
    const { rerender } = render(<WorkspaceRoles />);

    serverMembers(['user-2']);
    rerender(<WorkspaceRoles />);

    expect(selectedIds()).toEqual(['user-2']);
  });

  it('asks before saving a selection that takes somebody out of the group', () => {
    serverMembers(['user-1', 'user-2']);
    render(<WorkspaceRoles />);

    pick('user-1');
    fireEvent.click(screen.getByRole('button', { name: 'Save group' }));

    expect(mocks.setMembers).not.toHaveBeenCalled();
    expect(screen.getByText('Remove Vera Viewer from Engineering?')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Remove and save' }));
    expect(mocks.setMembers).toHaveBeenCalledWith({ groupId: 'group-1', userIds: ['user-1'] });
  });

  it('keeps the selection closed when the group membership could not be read', () => {
    mocks.members.mockReturnValue({ data: undefined, isPending: false, error: new Error('no') });
    render(<WorkspaceRoles />);

    expect(screen.getByLabelText('Members')).toBeDisabled();
  });

  it('says the groups could not be loaded instead of dropping the section', () => {
    serverMembers([]);
    mocks.groupsError = new Error('Something went wrong on our side. Try again shortly.');
    render(<WorkspaceRoles />);

    expect(screen.getByRole('heading', { name: 'Groups' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });
});

type ImportedModule1 = typeof import('../../hooks/use-workspace-roles');
type ImportedModule0 = typeof import('@/features/settings/hooks/use-settings-queries');
