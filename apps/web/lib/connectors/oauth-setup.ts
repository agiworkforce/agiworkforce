import 'server-only';

import { CONNECTOR_SETUP_KIND_GOOGLE_ACCOUNT_CAP } from '@agiworkforce/cloud-contracts';

import { getConnectorCapability, isDeviceLocalConnector } from '@/lib/connectors/catalog';
import { getMcpEndpoint, isSelfServiceConnector } from '@/lib/connectors/mcp-endpoints';
import {
  CONNECTOR_OAUTH_PROVIDERS_ENV,
  CONNECTOR_OAUTH_REDIRECT_BASE_ENV,
  connectorOAuthCredentialEnvNames,
  getConnectorOAuthRedirectUri,
  hasConnectorOAuthDescriptor,
  isConnectorOAuthConfigured,
} from '@/lib/connectors/oauth-registry';
import {
  CUSTOM_CONNECTOR_TOKEN_ENCRYPTION_KEY_ENV,
  isConnectorTokenStorageAvailable,
} from '@/lib/custom-connector-crypto';
import { missingGitHubInstallationLinkingVars } from '@/lib/github-app';

import { accountUrlConnector } from './account-url-connectors';
import { BANK_ACCOUNTS_CONNECTOR_ID, missingPlaidEnv } from './plaid-config';

export type ConnectorSetupKind =
  | 'github-app'
  | 'oauth-client-pair'
  | 'oauth-redirect-base'
  | 'token-storage'
  | 'vendor-credentials'
  | 'region'
  | typeof CONNECTOR_SETUP_KIND_GOOGLE_ACCOUNT_CAP
  | 'no-remote'
  | 'device-local';

export interface ConnectorSetupRequirement {
  readonly connectorId: string;
  readonly kind: ConnectorSetupKind;
  readonly missingEnv: readonly string[];
  readonly message: string;
}

const GITHUB_CONNECTOR_ID = 'github';
const OAUTH2_SCHEME = 'oauth2';

function notSetUpMessage(displayName: string): string {
  return `Connecting ${displayName} needs setup by the operator of this deployment.`;
}

function requirement(
  connectorId: string,
  kind: ConnectorSetupKind,
  missingEnv: readonly string[],
  message: string,
): ConnectorSetupRequirement {
  return { connectorId, kind, missingEnv, message };
}

function tokenStorageRequirement(
  connectorId: string,
  displayName: string,
): ConnectorSetupRequirement | null {
  if (isConnectorTokenStorageAvailable()) return null;
  const missingEnv = [CUSTOM_CONNECTOR_TOKEN_ENCRYPTION_KEY_ENV];
  return requirement(connectorId, 'token-storage', missingEnv, notSetUpMessage(displayName));
}

function redirectBaseRequirement(
  connectorId: string,
  displayName: string,
): ConnectorSetupRequirement | null {
  if (getConnectorOAuthRedirectUri()) return null;
  return requirement(
    connectorId,
    'oauth-redirect-base',
    [CONNECTOR_OAUTH_REDIRECT_BASE_ENV],
    notSetUpMessage(displayName),
  );
}

function selfServiceRequirement(
  connectorId: string,
  displayName: string,
): ConnectorSetupRequirement | null {
  return (
    tokenStorageRequirement(connectorId, displayName) ??
    redirectBaseRequirement(connectorId, displayName)
  );
}

function clientPairRequirement(
  connectorId: string,
  displayName: string,
): ConnectorSetupRequirement | null {
  const storage = tokenStorageRequirement(connectorId, displayName);
  if (storage) return storage;
  if (isConnectorOAuthConfigured(connectorId)) return null;
  const names = connectorOAuthCredentialEnvNames(connectorId);
  const missingEnv: string[] = [];
  if (!hasConnectorOAuthDescriptor(connectorId)) missingEnv.push(CONNECTOR_OAUTH_PROVIDERS_ENV);
  if (!process.env[names.clientId]?.trim()) missingEnv.push(names.clientId);
  if (!process.env[names.clientSecret]?.trim()) missingEnv.push(names.clientSecret);
  if (!getConnectorOAuthRedirectUri()) missingEnv.push(CONNECTOR_OAUTH_REDIRECT_BASE_ENV);
  if (missingEnv.length === 0) {
    return requirement(
      connectorId,
      'oauth-client-pair',
      [names.clientId, names.clientSecret],
      notSetUpMessage(displayName),
    );
  }
  return requirement(connectorId, 'oauth-client-pair', missingEnv, notSetUpMessage(displayName));
}

function githubRequirement(displayName: string): ConnectorSetupRequirement | null {
  const missingEnv = missingGitHubInstallationLinkingVars();
  if (missingEnv.length === 0) return null;
  return requirement(GITHUB_CONNECTOR_ID, 'github-app', missingEnv, notSetUpMessage(displayName));
}

function plaidRequirement(displayName: string): ConnectorSetupRequirement | null {
  const missingEnv = missingPlaidEnv();
  if (missingEnv.length > 0) {
    return requirement(
      BANK_ACCOUNTS_CONNECTOR_ID,
      'vendor-credentials',
      missingEnv,
      notSetUpMessage(displayName),
    );
  }
  return tokenStorageRequirement(BANK_ACCOUNTS_CONNECTOR_ID, displayName);
}

export function regionRequirement(connectorId: string, message: string): ConnectorSetupRequirement {
  return requirement(connectorId, 'region', [], message);
}

export function googleAccountCapRequirement(
  connectorId: string,
  message: string,
): ConnectorSetupRequirement {
  return requirement(connectorId, CONNECTOR_SETUP_KIND_GOOGLE_ACCOUNT_CAP, [], message);
}

function noRemoteRequirement(connectorId: string, displayName: string): ConnectorSetupRequirement {
  return requirement(
    connectorId,
    'no-remote',
    [],
    `${displayName} has no remote MCP server this deployment can reach, so it cannot be connected from the browser.`,
  );
}

function deviceLocalRequirement(
  connectorId: string,
  displayName: string,
): ConnectorSetupRequirement {
  return requirement(
    connectorId,
    'device-local',
    [],
    `${displayName} runs on your own machine, so connect it from the CLI rather than from the browser. Desktop reports no local MCP capability.`,
  );
}

/**
 * A directory record authorizes through discovery, so the only deployment
 * inputs it can be missing are the secret store and a public callback origin.
 */
export function describeDiscoveredConnectorSetup(
  connectorId: string,
  displayName: string = connectorId,
): ConnectorSetupRequirement | null {
  return selfServiceRequirement(connectorId, displayName);
}

export function describeConnectorSetup(
  connectorId: string,
  displayName: string = connectorId,
): ConnectorSetupRequirement | null {
  if (isDeviceLocalConnector(connectorId)) return deviceLocalRequirement(connectorId, displayName);
  if (connectorId === GITHUB_CONNECTOR_ID) return githubRequirement(displayName);
  if (connectorId === BANK_ACCOUNTS_CONNECTOR_ID) return plaidRequirement(displayName);
  if (accountUrlConnector(connectorId)) return tokenStorageRequirement(connectorId, displayName);
  if (getMcpEndpoint(connectorId)) {
    return isSelfServiceConnector(connectorId)
      ? selfServiceRequirement(connectorId, displayName)
      : clientPairRequirement(connectorId, displayName);
  }
  if (getConnectorCapability(connectorId)?.authScheme === OAUTH2_SCHEME) {
    return clientPairRequirement(connectorId, displayName);
  }
  return noRemoteRequirement(connectorId, displayName);
}
