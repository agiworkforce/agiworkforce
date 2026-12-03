'use client';

import { useMutation, useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query';
import type {
  EffectiveWorkspaceCodeControls,
  EffectiveWorkspacePolicy,
  OrganizationPermission,
  OrganizationRole,
  WorkspaceControlsLayer,
  WorkspacePolicyOverride,
  WorkspaceFeature,
  WorkspacePolicyOverrideSubject,
} from '@agiworkforce/types';
import { getAuthToken } from '@shared/lib/get-auth-token';
import { useStepUp } from '@/features/settings/hooks/useStepUp';
import { addCsrfHeaders } from '@/lib/client/csrf';
import { toUserMessage } from '@/lib/user-error-message';

export interface WorkspaceRole {
  id: string;
  key: string;
  name: string;
  description: string | null;
  builtIn: boolean;
  assignable: boolean;
  permissions: OrganizationPermission[];
  memberCount: number;
  groupCount: number;
  version: number;
}

export interface WorkspaceRolesResult {
  organizationId: string;
  currentUserId: string;
  currentUserRole: OrganizationRole;
  currentUserPermissions: OrganizationPermission[];
  canManageRoles: boolean;
  canManageGroups: boolean;
  grantablePermissions: OrganizationPermission[];
  primaryOwnerOnlyPermissions: OrganizationPermission[];
  roles: WorkspaceRole[];
  memberRoleGrants: Record<string, string[]>;
}

export interface WorkspaceDirectoryGroup {
  id: string;
  displayName: string;
  memberCount: number;
  roleIds: string[];
  managerUserIds: string[];
  source?: { kind: 'directory'; connectionName: string | null } | { kind: 'workspace' };
}

export interface WorkspaceGroupsResult {
  organizationId: string;
  canManageGroups: boolean;
  groups: WorkspaceDirectoryGroup[];
}

export interface CustomRoleDraft {
  name: string;
  description: string | null;
  permissions: OrganizationPermission[];
  version?: number;
}

export const WORKSPACE_ROLES_QUERY_KEY = ['workspace', 'roles'] as const;
export const WORKSPACE_GROUPS_QUERY_KEY = ['workspace', 'groups'] as const;
export const WORKSPACE_OVERRIDES_QUERY_KEY = ['workspace', 'policy-overrides'] as const;

async function readApiError(res: Response): Promise<string> {
  const fallback = `Request failed (${res.status}).`;
  try {
    const body = (await res.json()) as { error?: { message?: string } | string };
    const raw = typeof body.error === 'string' ? body.error : (body.error?.message ?? '');
    if (!raw.trim()) return fallback;
    return toUserMessage(Object.assign(new Error(raw), { status: res.status }), fallback);
  } catch {
    return fallback;
  }
}

async function send(
  url: string,
  init: RequestInit = {},
  extraHeaders: Record<string, string> = {},
): Promise<Response> {
  const token = await getAuthToken();
  if (!token) throw new Error('User not authenticated');
  const method = init.method ?? 'GET';
  const baseHeaders: Record<string, string> = { Authorization: `Bearer ${token}`, ...extraHeaders };
  if (init.body) baseHeaders['Content-Type'] = 'application/json';
  const headers = method === 'GET' ? baseHeaders : await addCsrfHeaders(baseHeaders);
  return fetch(url, { ...init, headers });
}

async function request<T>(url: string, init: RequestInit = {}): Promise<T> {
  const res = await send(url, init);
  if (!res.ok) throw new Error(await readApiError(res));
  return (await res.json()) as T;
}

async function readOrNull<T>(url: string): Promise<T | null> {
  const token = await getAuthToken();
  if (!token) throw new Error('User not authenticated');
  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  if (res.status === 403) return null;
  if (!res.ok) throw new Error(await readApiError(res));
  return (await res.json()) as T;
}

export function useWorkspaceRoles(): UseQueryResult<WorkspaceRolesResult | null, Error> {
  return useQuery({
    queryKey: WORKSPACE_ROLES_QUERY_KEY,
    queryFn: () => readOrNull<WorkspaceRolesResult>('/api/settings/organization/roles'),
    staleTime: 60 * 1000,
    meta: { errorMessage: 'Failed to load workspace roles' },
  });
}

export function useWorkspaceGroups(): UseQueryResult<WorkspaceGroupsResult | null, Error> {
  return useQuery({
    queryKey: WORKSPACE_GROUPS_QUERY_KEY,
    queryFn: () => readOrNull<WorkspaceGroupsResult>('/api/settings/organization/groups'),
    staleTime: 60 * 1000,
    meta: { errorMessage: 'Failed to load directory groups' },
  });
}

function useInvalidatingMutation<TInput, TResult>(
  mutationFn: (input: TInput) => Promise<TResult>,
  keys: readonly (readonly string[])[],
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: async () => {
      await Promise.all(keys.map((queryKey) => queryClient.invalidateQueries({ queryKey })));
    },
  });
}

interface SteppedUpRequest {
  url: string;
  init: RequestInit;
  /** What the proof is bound to; the route reads the same id from the path. */
  resourceId: string;
}

/**
 * For a change that can grant or remove administration: the route answers STEP_UP_REQUIRED
 * when it does, and the request is replayed once with a fresh proof naming `resourceId`.
 */
function useSteppedUpMutation<TInput>(
  describe: (input: TInput) => SteppedUpRequest,
  keys: readonly (readonly string[])[],
) {
  const queryClient = useQueryClient();
  const { withStepUp, dialog } = useStepUp();
  const mutation = useMutation({
    mutationFn: async (input: TInput) => {
      const { url, init, resourceId } = describe(input);
      const response = await withStepUp((headers) => send(url, init, headers), resourceId);
      if (!response.ok) throw new Error(await readApiError(response));
      return (await response.json()) as unknown;
    },
    onSuccess: async () => {
      await Promise.all(keys.map((queryKey) => queryClient.invalidateQueries({ queryKey })));
    },
  });
  return { ...mutation, stepUpDialog: dialog };
}

export function useCreateWorkspaceRole() {
  return useInvalidatingMutation(
    (draft: CustomRoleDraft) =>
      request<{ role: WorkspaceRole }>('/api/settings/organization/roles', {
        method: 'POST',
        body: JSON.stringify(draft),
      }),
    [WORKSPACE_ROLES_QUERY_KEY],
  );
}

export function useUpdateWorkspaceRole() {
  return useSteppedUpMutation(
    ({ roleId, draft }: { roleId: string; draft: CustomRoleDraft }) => ({
      url: `/api/settings/organization/roles/${roleId}`,
      init: { method: 'PATCH', body: JSON.stringify(draft) },
      resourceId: roleId,
    }),
    [WORKSPACE_ROLES_QUERY_KEY],
  );
}

export function useDeleteWorkspaceRole() {
  return useSteppedUpMutation(
    ({
      roleId,
      version,
      reassignToRoleId,
    }: {
      roleId: string;
      version: number;
      reassignToRoleId?: string;
    }) => {
      const params = new URLSearchParams({ version: String(version) });
      if (reassignToRoleId) params.set('reassignToRoleId', reassignToRoleId);
      return {
        url: `/api/settings/organization/roles/${roleId}?${params.toString()}`,
        init: { method: 'DELETE' },
        resourceId: roleId,
      };
    },
    [WORKSPACE_ROLES_QUERY_KEY, WORKSPACE_GROUPS_QUERY_KEY, WORKSPACE_OVERRIDES_QUERY_KEY],
  );
}

export function useSetMemberRoles() {
  const queryClient = useQueryClient();
  const { withStepUp, dialog } = useStepUp();
  const mutation = useMutation({
    mutationFn: async ({ userId, roleIds }: { userId: string; roleIds: string[] }) => {
      // Changing the roles a member holds asks for a fresh proof naming the member.
      const response = await withStepUp(
        (headers) =>
          send(
            `/api/settings/organization/members/${encodeURIComponent(userId)}/roles`,
            { method: 'PUT', body: JSON.stringify({ roleIds }) },
            headers,
          ),
        userId,
      );
      if (!response.ok) throw new Error(await readApiError(response));
      return (await response.json()) as unknown;
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: WORKSPACE_ROLES_QUERY_KEY });
    },
  });
  return { ...mutation, stepUpDialog: dialog };
}

export function useSetGroupRoles() {
  return useSteppedUpMutation(
    ({ groupId, roleIds }: { groupId: string; roleIds: string[] }) => ({
      url: `/api/settings/organization/groups/${groupId}/roles`,
      init: { method: 'PUT', body: JSON.stringify({ roleIds }) },
      resourceId: groupId,
    }),
    [WORKSPACE_GROUPS_QUERY_KEY, WORKSPACE_ROLES_QUERY_KEY],
  );
}

export function useCreateWorkspaceGroup() {
  return useInvalidatingMutation(
    ({ name }: { name: string }) =>
      request<{ groupId: string }>('/api/settings/organization/groups', {
        method: 'POST',
        body: JSON.stringify({ name }),
      }),
    [WORKSPACE_GROUPS_QUERY_KEY],
  );
}

export function useRenameWorkspaceGroup() {
  return useInvalidatingMutation(
    ({ groupId, name }: { groupId: string; name: string }) =>
      request(`/api/settings/organization/groups/${groupId}`, {
        method: 'PATCH',
        body: JSON.stringify({ name }),
      }),
    [WORKSPACE_GROUPS_QUERY_KEY],
  );
}

export function useDeleteWorkspaceGroup() {
  return useInvalidatingMutation(
    ({ groupId }: { groupId: string }) =>
      request(`/api/settings/organization/groups/${groupId}`, { method: 'DELETE' }),
    [WORKSPACE_GROUPS_QUERY_KEY, WORKSPACE_ROLES_QUERY_KEY, WORKSPACE_OVERRIDES_QUERY_KEY],
  );
}

export function useWorkspaceGroupMembers(
  groupId: string,
  enabled: boolean,
): UseQueryResult<{ userIds: string[] }, Error> {
  return useQuery({
    queryKey: [...WORKSPACE_GROUPS_QUERY_KEY, groupId, 'members'],
    queryFn: () =>
      request<{ userIds: string[] }>(`/api/settings/organization/groups/${groupId}/members`),
    enabled,
    staleTime: 60 * 1000,
    meta: { errorMessage: 'Failed to load group members' },
  });
}

export function useSetWorkspaceGroupMembers() {
  return useSteppedUpMutation(
    ({ groupId, userIds }: { groupId: string; userIds: string[] }) => ({
      url: `/api/settings/organization/groups/${groupId}/members`,
      init: { method: 'PUT', body: JSON.stringify({ userIds }) },
      resourceId: groupId,
    }),
    [WORKSPACE_GROUPS_QUERY_KEY, WORKSPACE_ROLES_QUERY_KEY],
  );
}

export function useSetGroupManagers() {
  return useInvalidatingMutation(
    ({ groupId, userIds }: { groupId: string; userIds: string[] }) =>
      request(`/api/settings/organization/groups/${groupId}/managers`, {
        method: 'PUT',
        body: JSON.stringify({ userIds }),
      }),
    [WORKSPACE_GROUPS_QUERY_KEY],
  );
}

export function usePolicyOverrides(
  enabled: boolean,
): UseQueryResult<{ overrides: WorkspacePolicyOverride[] } | null, Error> {
  return useQuery({
    queryKey: WORKSPACE_OVERRIDES_QUERY_KEY,
    queryFn: () =>
      readOrNull<{ overrides: WorkspacePolicyOverride[] }>(
        '/api/settings/organization/policy/overrides',
      ),
    enabled,
    staleTime: 60 * 1000,
    meta: { errorMessage: 'Failed to load policy exceptions' },
  });
}

export function useUpsertPolicyOverride() {
  return useInvalidatingMutation(
    (input: {
      subjectType: WorkspacePolicyOverrideSubject;
      subjectId: string;
      layer: WorkspaceControlsLayer;
    }) =>
      request<{ override: WorkspacePolicyOverride }>(
        '/api/settings/organization/policy/overrides',
        { method: 'PUT', body: JSON.stringify(input) },
      ),
    [WORKSPACE_OVERRIDES_QUERY_KEY],
  );
}

export function useDeletePolicyOverride() {
  return useInvalidatingMutation(
    (overrideId: string) =>
      request<{ success: true }>(`/api/settings/organization/policy/overrides/${overrideId}`, {
        method: 'DELETE',
      }),
    [WORKSPACE_OVERRIDES_QUERY_KEY],
  );
}

export type PolicyDiagnosisSurface =
  'web' | 'desktop' | 'mobile' | 'cli' | 'vscode' | 'chrome' | 'api';

export interface PolicyDiagnosisQuery {
  memberId: string;
  feature: WorkspaceFeature | '';
  surface: PolicyDiagnosisSurface | '';
  country: string;
}

export interface PolicyDiagnosis {
  memberId: string;
  effective: {
    organizationId: string;
    revision: number;
    controls: EffectiveWorkspacePolicy;
    code: EffectiveWorkspaceCodeControls;
  } | null;
  decision: { allowed: boolean; code: string; reason: string } | null;
}

export function usePolicyDiagnosis(
  query: PolicyDiagnosisQuery | null,
): UseQueryResult<PolicyDiagnosis, Error> {
  return useQuery({
    queryKey: ['workspace', 'policy-diagnosis', query],
    queryFn: () => {
      const params = new URLSearchParams();
      for (const [key, value] of Object.entries(query ?? {})) {
        if (value) params.set(key, value);
      }
      return request<PolicyDiagnosis>(`/api/settings/organization/policy/diagnose?${params}`);
    },
    enabled: Boolean(query?.memberId),
    staleTime: 0,
    meta: { errorMessage: 'Failed to explain the workspace policy' },
  });
}
