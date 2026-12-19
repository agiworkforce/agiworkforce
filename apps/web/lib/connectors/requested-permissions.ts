import 'server-only';

import {
  describeGrantedConnectorScopes,
  type ConnectorGrantedPermission,
} from '@agiworkforce/cloud-contracts';

import { authorizationRequestScopes, getConnectorOAuthProvider } from './oauth-registry';

/**
 * What connecting asks the provider for, described the way a grant's permissions are. Only a
 * pre-registered connector's request is fixed in advance; a discovered server names its own
 * scopes at connect time, so it has no entry here.
 */
export function requestedConnectorPermissions(
  connectorId: string,
): ConnectorGrantedPermission[] | null {
  const provider = getConnectorOAuthProvider(connectorId);
  if (!provider) return null;
  return describeGrantedConnectorScopes(authorizationRequestScopes(provider));
}

export function requestedPermissionsFor(
  connectorIds: readonly string[],
): Record<string, ConnectorGrantedPermission[]> {
  const requested: Record<string, ConnectorGrantedPermission[]> = {};
  for (const connectorId of connectorIds) {
    const permissions = requestedConnectorPermissions(connectorId);
    if (permissions) requested[connectorId] = permissions;
  }
  return requested;
}
