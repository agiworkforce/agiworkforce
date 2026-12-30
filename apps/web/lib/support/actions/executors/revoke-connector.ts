import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { logger } from '@/lib/logger';
import { resolveSupportAccountContext } from '../../account/context-resolver';
import { CUSTOM_SERVER_PREFIX } from '@/lib/connectors/custom-server-ids';
import { connectorResultsNotice } from '@/lib/connectors/google-disconnect-results';
import { clearConnectorToolPermissions } from '@/lib/connectors/mcp-custom-connections';
import { purgeMcpResponseCachePartitions } from '@/lib/connectors/mcp-runtime-cache';
import {
  connectorOAuthCacheContexts,
  disconnectConnectorOAuthGrant,
  vendorRevocationNotice,
} from '@/lib/connectors/oauth-access';
import { CONNECTORS } from '@/features/connectors/data/connectors';
import {
  GITHUB_UNLINKED_NOTICE,
  deleteGitHubAppInstallation,
  mayUninstallGitHubApp,
  type InstallationAuthorityRow,
} from '@/lib/github-app';
import { evictConnectorOAuthCaches } from '@/lib/user-connector-tools';
import { SupportActionRefusal, type SupportActionResult } from '../types';

export const CUSTOM_CONNECTOR_CONTROL = Object.freeze({
  label: 'Settings → Connections',
  href: '/settings/connections',
});

function refuseCustomConnector(): never {
  throw new SupportActionRefusal(
    'SUPPORT_ACTION_EXCLUDED',
    400,
    'Removing a custom MCP connector deletes its address and stored credential permanently, so the assistant will not do it for you.',
    {
      control: { ...CUSTOM_CONNECTOR_CONTROL },
      explain:
        'Open Settings → Connections, find the connector under your custom MCP servers, and remove it there. You will need its URL and token again to add it back.',
    },
  );
}

export async function assertConnectorRevocable(
  db: DatabaseAdapter,
  userId: string,
  connectorId: string,
): Promise<void> {
  if (connectorId.startsWith(CUSTOM_SERVER_PREFIX)) refuseCustomConnector();

  const context = await resolveSupportAccountContext(db, userId);
  const owned = context.connectors.some(
    (c) => c.connectorId === connectorId && c.source !== 'custom',
  );
  if (!owned) {
    throw new SupportActionRefusal(
      'SUPPORT_ACTION_TARGET_NOT_FOUND',
      404,
      'That connector is not connected on your account.',
    );
  }
}

/**
 * Uninstalls the App at GitHub only for a link that may act for the whole
 * account (`mayUninstallGitHubApp`); every other link is removed from AGI
 * alone. Returns whether any installation was left installed at GitHub.
 */
async function uninstallGitHubApp(db: DatabaseAdapter, userId: string): Promise<boolean> {
  const installations = await db.query<
    InstallationAuthorityRow & { installation_id: string | number }
  >(
    `select installation_id,
            account_login,
            ownership_verified_at is not null as ownership_verified,
            installation_authority
       from github_installations
      where user_id = $1`,
    [userId],
  );
  let appLeftInstalled = false;
  for (const row of installations) {
    if (!mayUninstallGitHubApp(row)) {
      appLeftInstalled = true;
      continue;
    }
    const installationId = Number(row.installation_id);
    const revocation = await deleteGitHubAppInstallation(installationId);
    if (revocation.status !== 'failed' && revocation.status !== 'unavailable') continue;
    logger.error(
      { userId, installationId, reason: revocation.reason },
      'Support action could not uninstall the GitHub App; connector left connected',
    );
    throw new SupportActionRefusal(
      'SUPPORT_ACTION_UNAVAILABLE',
      revocation.status === 'unavailable' ? 503 : 502,
      'The GitHub App is still installed on your account, so nothing was disconnected. Remove it from GitHub under Settings then Applications, or try again.',
    );
  }
  await db.execute(`delete from github_installations where user_id = $1`, [userId]);
  return appLeftInstalled;
}

export async function executeRevokeConnector(args: {
  db: DatabaseAdapter;
  userId: string;
  connectorId: string;
}): Promise<SupportActionResult> {
  const { db, userId, connectorId } = args;
  if (connectorId.startsWith(CUSTOM_SERVER_PREFIX)) refuseCustomConnector();

  const name = CONNECTORS.find((connector) => connector.id === connectorId)?.name ?? connectorId;
  const appLeftInstalled = connectorId === 'github' ? await uninstallGitHubApp(db, userId) : false;
  const cacheContexts = await connectorOAuthCacheContexts(userId, connectorId);
  const disconnect = await disconnectConnectorOAuthGrant(userId, connectorId);
  const resultsNotice = connectorResultsNotice(`“${name}”`, disconnect.googleResults, false);
  await evictConnectorOAuthCaches(userId, connectorId);
  await purgeMcpResponseCachePartitions(cacheContexts);
  if (connectorId !== 'github') {
    await db.execute(
      `update user_connectors
          set is_active = false, updated_at = $1
        where user_id = $2 and connector_id = $3`,
      [new Date().toISOString(), userId, connectorId],
    );
  }

  const cleared = await clearConnectorToolPermissions(db, userId, connectorId);
  const message = [
    cleared
      ? `“${name}” is disconnected. Its saved tool permissions were cleared, so reconnecting will ask you again.`
      : `“${name}” is disconnected, but its saved tool permissions could not be cleared, so reconnecting may reuse them. Reset them under Settings → Connections.`,
    resultsNotice,
    vendorRevocationNotice(name, disconnect.vendorRevocation),
    appLeftInstalled ? GITHUB_UNLINKED_NOTICE : null,
  ];

  return { kind: 'completed', message: message.filter(Boolean).join(' ') };
}
