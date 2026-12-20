import 'server-only';

import { connectorReleased } from '@agiworkforce/types';
import { getOperatorMappedConnectorIds } from '@/lib/user-connector-tools';
import {
  getGitHubAppInstallUrl,
  isGitHubAppConfigured,
  isGitHubInstallationLinkingAvailable,
} from '@/lib/github-app';
import { getOAuthConfiguredConnectorIds } from '@/lib/connectors/oauth-registry';
import {
  connectorIdsWithMcpEndpoint,
  isSelfServiceConnector,
} from '@/lib/connectors/mcp-endpoints';
import { describeConnectorSetup } from '@/lib/connectors/oauth-setup';
import { BANK_ACCOUNTS_CONNECTOR_ID } from '@/lib/connectors/plaid-config';
import { ACCOUNT_URL_CONNECTORS } from '@/lib/connectors/account-url-connectors';

export const GITHUB_CONNECTOR_ID = 'github';

/**
 * The connectors this deployment can connect right now: released, and with
 * whatever the provider needs in place. A connector that signs in through a
 * registered provider app (Google, Microsoft, Slack) is released in the
 * registry before that app exists in every deployment, so the registry alone
 * never says a connector can be connected.
 */
export function offeredConnectorIds(): string[] {
  const offered = new Set<string>();
  for (const id of getOperatorMappedConnectorIds()) offered.add(id);
  for (const id of getOAuthConfiguredConnectorIds()) offered.add(id);
  for (const id of connectorIdsWithMcpEndpoint()) {
    if (isSelfServiceConnector(id) && describeConnectorSetup(id) === null) offered.add(id);
  }
  if (describeConnectorSetup(BANK_ACCOUNTS_CONNECTOR_ID) === null) {
    offered.add(BANK_ACCOUNTS_CONNECTOR_ID);
  }
  for (const { connectorId } of ACCOUNT_URL_CONNECTORS) {
    if (describeConnectorSetup(connectorId) === null) offered.add(connectorId);
  }
  if (
    isGitHubInstallationLinkingAvailable() &&
    isGitHubAppConfigured() &&
    getGitHubAppInstallUrl()
  ) {
    offered.add(GITHUB_CONNECTOR_ID);
  }
  return [...offered].filter(connectorReleased);
}
