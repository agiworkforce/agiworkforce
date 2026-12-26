import {
  MANAGED_CLOUD_ORGANIZATION_HEADER,
  MANAGED_CLOUD_PERSONAL_WORKSPACE_HEADER_VALUE,
} from '@agiworkforce/cloud-contracts';

/**
 * The workspace a synced row belongs to, as the server names it. Null means the server has not said,
 * and only then does a request go to whichever workspace the account has selected.
 */
export type WorkspaceScope = string | null;

export function isPersonalWorkspace(scope: WorkspaceScope): boolean {
  return scope === MANAGED_CLOUD_PERSONAL_WORKSPACE_HEADER_VALUE;
}

export function workspaceScopeOf(organizationId: string | null | undefined): WorkspaceScope {
  if (organizationId === undefined) return null;
  return organizationId ?? MANAGED_CLOUD_PERSONAL_WORKSPACE_HEADER_VALUE;
}

export function workspaceHeaders(scope: WorkspaceScope): Record<string, string> {
  return scope === null ? {} : { [MANAGED_CLOUD_ORGANIZATION_HEADER]: scope };
}

/** The trailing options argument of an `api` call, left off when there is no workspace to name. */
export function workspaceRequest(scope: WorkspaceScope): [{ headers: Record<string, string> }?] {
  return scope === null ? [] : [{ headers: workspaceHeaders(scope) }];
}
