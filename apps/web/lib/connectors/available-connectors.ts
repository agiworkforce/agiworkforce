import 'server-only';

import { connectorReleased } from '@agiworkforce/types';

import { ACCOUNT_URL_CONNECTORS } from '@/lib/connectors/account-url-connectors';
import {
  connectorIdsWithMcpEndpoint,
  isSelfServiceConnector,
} from '@/lib/connectors/mcp-endpoints';
import { getOAuthConfiguredConnectorIds } from '@/lib/connectors/oauth-registry';
import { describeConnectorSetup } from '@/lib/connectors/oauth-setup';
import { BANK_ACCOUNTS_CONNECTOR_ID } from '@/lib/connectors/plaid-config';
import {
  getGitHubAppInstallUrl,
  isGitHubAppConfigured,
  isGitHubInstallationLinkingAvailable,
} from '@/lib/github-app';
import { getOperatorMappedConnectorIds } from '@/lib/user-connector-tools';

export const GITHUB_CONNECTOR_ID = 'github';

/**
 * The released connectors this deployment can connect right now: configured
 * with an OAuth app, an operator mapping, a self-service endpoint or the
 * GitHub App. The connectors list and the inline Connect card both read it.
 */
export function getAvailableConnectorIds(): string[] {
  const available = new Set<string>();
  for (const id of getOperatorMappedConnectorIds()) available.add(id);
  for (const id of getOAuthConfiguredConnectorIds()) available.add(id);
  for (const id of connectorIdsWithMcpEndpoint()) {
    if (isSelfServiceConnector(id) && describeConnectorSetup(id) === null) available.add(id);
  }
  if (describeConnectorSetup(BANK_ACCOUNTS_CONNECTOR_ID) === null) {
    available.add(BANK_ACCOUNTS_CONNECTOR_ID);
  }
  for (const { connectorId } of ACCOUNT_URL_CONNECTORS) {
    if (describeConnectorSetup(connectorId) === null) available.add(connectorId);
  }
  if (
    isGitHubInstallationLinkingAvailable() &&
    isGitHubAppConfigured() &&
    getGitHubAppInstallUrl()
  ) {
    available.add(GITHUB_CONNECTOR_ID);
  }
  return [...available].filter(connectorReleased);
}
