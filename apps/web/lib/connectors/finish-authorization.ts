import 'server-only';

import type { NextRequest } from 'next/server';
import type {
  ConnectorOAuthCallbackStatus,
  ConnectorPreviousAccountState,
} from '@agiworkforce/cloud-contracts';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { connectorReleased } from '@agiworkforce/types';

import { logger } from '@/lib/logger';
import { getUserScopedDb } from '@/lib/server/rls-db';
import { evaluateConnectorPolicyForUser } from '@/lib/services/connector-policy-gate';
import { authenticatedRequestSurface } from '@/app/api/llm/v1/chat/completions/lib/request-surface';
import { recordAuditEvent } from '@/lib/security-audit';
import {
  getConnectorOAuthProvider,
  isAllowedConnectorOAuthRedirectUri,
} from '@/lib/connectors/oauth-registry';
import {
  consumePendingAuthorization,
  upsertConnectorOAuthGrant,
  type ReplacedConnectorAccount,
} from '@/lib/connectors/oauth-store';
import {
  releaseCapturedConnectorCredentials,
  vendorRevocationAuditStatus,
  type ConnectorVendorRevocation,
} from '@/lib/connectors/oauth-access';
import { clearReplacedAccountApprovals } from '@/lib/connectors/mcp-custom-connections';
import { CUSTOM_SERVER_PREFIX } from '@/lib/connectors/custom-server-ids';
import { directoryServerId, isCuratedConnectorId } from '@/lib/connectors/mcp-directory-targets';
import {
  mcpAuthorizationContext,
  purgeMcpResponseCachePartitions,
} from '@/lib/connectors/mcp-runtime-cache';
import { ConnectorOAuthTokenError, exchangeAuthorizationCode } from '@/lib/connectors/oauth-client';
import {
  completeMcpAuthorization,
  type McpAuthorizationFailure,
} from '@/lib/connectors/mcp-discovery';
import { authorizationResponseIssuerMatches } from '@/lib/connectors/authorization-response';
import { canonicalResourceUri } from '@/lib/connectors/registry-authorization';

const MAX_CODE_LENGTH = 2048;
const COMPLETION_FAILURE_STATUS: Partial<
  Record<McpAuthorizationFailure, ConnectorOAuthCallbackStatus>
> = {
  'authorization-server-changed': 'reauthorize',
  'registration-rejected': 'registration_rejected',
};
const DEFAULT_COMPLETION_FAILURE_STATUS: ConnectorOAuthCallbackStatus = 'failed';

export interface ConnectorAuthorizationOutcome {
  returnPath: string;
  connectorId: string;
  status: ConnectorOAuthCallbackStatus;
  previousAccount?: ConnectorPreviousAccountState;
}

const PREVIOUS_ACCOUNT_STATES: Record<
  ConnectorVendorRevocation['status'],
  ConnectorPreviousAccountState
> = {
  revoked: 'removed',
  'nothing-to-revoke': 'removed',
  'not-revoked': 'remains',
  'kept-for-shared-client': 'in_use',
};

/** Saved tool approvals are keyed by the server id, which a directory connector derives. */
function permissionConnectorId(connectorId: string, discovered: boolean): string {
  return !discovered ||
    isCuratedConnectorId(connectorId) ||
    connectorId.startsWith(CUSTOM_SERVER_PREFIX)
    ? connectorId
    : directoryServerId(connectorId);
}

/**
 * A sign-in overwrote the credential of another account, so the first account is treated as
 * disconnected: its cached answers go and its access is handed back. Its approvals went in the
 * write that replaced it. When the account cannot be told, its access is not handed back.
 */
async function releaseReplacedAccount(input: {
  request: NextRequest;
  userId: string;
  connectorId: string;
  source: string;
  replaced: NonNullable<ReplacedConnectorAccount>;
}): Promise<ConnectorPreviousAccountState> {
  const { request, userId, connectorId, replaced } = input;
  const tokens = replaced === 'unknown' ? [] : replaced.tokens;
  await purgeMcpResponseCachePartitions([
    mcpAuthorizationContext.userOauthConnector(userId, connectorId),
    ...tokens.map((token) =>
      mcpAuthorizationContext.userOauthConnector(userId, connectorId, token.accountKey),
    ),
  ]).catch((error: unknown) => {
    logger.warn({ error, connectorId }, '[connector-oauth] replaced account cache not cleared');
  });
  if (replaced === 'unknown') return replaced;
  const revocation = await releaseCapturedConnectorCredentials(userId, connectorId, replaced);
  await recordAuditEvent({
    userId,
    eventType: 'connector_removed',
    request,
    detail: {
      resourceType: 'connector',
      connectorId,
      source: input.source,
      reason: 'account_replaced',
      status: vendorRevocationAuditStatus(revocation),
    },
  });
  return PREVIOUS_ACCOUNT_STATES[revocation.status];
}

export async function finishConnectorAuthorization(input: {
  request: NextRequest;
  userId: string;
  state: string;
  code: string | null;
  iss: string | undefined;
  providerError: string | null;
}): Promise<ConnectorAuthorizationOutcome> {
  const { request, userId, state, code, iss, providerError } = input;
  const pending = await consumePendingAuthorization(state, userId);
  if (!pending) {
    logger.warn(
      '[connector-oauth] callback rejected: unknown, expired, replayed, or another account state',
    );
    return { returnPath: '/connectors', connectorId: '', status: 'invalid_state' };
  }

  const unavailable: ConnectorAuthorizationOutcome = {
    returnPath: pending.returnPath,
    connectorId: pending.connectorId,
    status: 'unavailable',
  };
  if (!connectorReleased(pending.connectorId)) return unavailable;

  if (!authorizationResponseIssuerMatches(pending, iss)) {
    // An error redirect carries no code, so nothing is exchanged on it. Google
    // declares the `iss` parameter and still leaves it off the redirect it sends
    // when the user presses Cancel, which is a refusal and not a broken sign-in.
    // A response that carries a code, or names another issuer, is still refused.
    if (providerError && !code && iss === undefined) {
      return { returnPath: pending.returnPath, connectorId: pending.connectorId, status: 'denied' };
    }
    logger.warn(
      { connectorId: pending.connectorId },
      '[connector-oauth] callback rejected: the response names a different issuer than the one recorded',
    );
    return { returnPath: pending.returnPath, connectorId: pending.connectorId, status: 'failed' };
  }

  if (providerError) {
    return { returnPath: pending.returnPath, connectorId: pending.connectorId, status: 'denied' };
  }
  if (!code || code.length > MAX_CODE_LENGTH) {
    return { returnPath: pending.returnPath, connectorId: pending.connectorId, status: 'failed' };
  }

  const provider = pending.mcpUrl ? null : getConnectorOAuthProvider(pending.connectorId);
  try {
    const { db, userId: scopedUserId, organizationId } = await getUserScopedDb(request);
    if (scopedUserId !== userId) return unavailable;
    const decision = await evaluateConnectorPolicyForUser({
      db,
      userId,
      organizationId,
      connectorId: pending.connectorId,
      isCustom: Boolean(pending.mcpUrl),
      url: pending.mcpUrl ?? provider?.mcpUrl ?? null,
      request,
      surface: authenticatedRequestSurface(request),
    });
    if (!decision.allowed) return unavailable;
  } catch (error) {
    logger.warn(
      { error, connectorId: pending.connectorId },
      '[connector-oauth] callback policy unavailable; no credential was exchanged',
    );
    return unavailable;
  }

  const permissionId = permissionConnectorId(pending.connectorId, Boolean(pending.mcpUrl));
  const onAccountReplaced = (tx: DatabaseAdapter) =>
    clearReplacedAccountApprovals(tx, userId, permissionId);

  if (pending.mcpUrl) {
    const completion = await completeMcpAuthorization({
      pending,
      state,
      code,
      iss,
      onAccountReplaced,
    });

    if (completion.status === 'superseded') {
      return {
        returnPath: pending.returnPath,
        connectorId: pending.connectorId,
        status: 'invalid_state',
      };
    }

    if (completion.status === 'error') {
      logger.warn(
        { connectorId: pending.connectorId, reason: completion.reason },
        '[connector-oauth] discovered-connector exchange failed',
      );
      return {
        returnPath: pending.returnPath,
        connectorId: pending.connectorId,
        status: COMPLETION_FAILURE_STATUS[completion.reason] ?? DEFAULT_COMPLETION_FAILURE_STATUS,
      };
    }

    await recordAuditEvent({
      userId,
      eventType: 'connector_added',
      request,
      detail: {
        resourceType: 'connector',
        connectorId: pending.connectorId,
        source: 'mcp-discovery',
        status: 'connected',
        scopes: completion.grantedScopes,
      },
    });

    return {
      returnPath: pending.returnPath,
      connectorId: pending.connectorId,
      status: 'connected',
      ...(completion.replaced
        ? {
            previousAccount: await releaseReplacedAccount({
              request,
              userId,
              connectorId: pending.connectorId,
              source: 'mcp-discovery',
              replaced: completion.replaced,
            }),
          }
        : {}),
    };
  }

  if (!provider || !isAllowedConnectorOAuthRedirectUri(pending.redirectUri)) {
    logger.warn(
      { connectorId: pending.connectorId },
      '[connector-oauth] callback rejected: provider configuration changed mid-flow',
    );
    return {
      returnPath: pending.returnPath,
      connectorId: pending.connectorId,
      status: 'unavailable',
    };
  }

  const resource = pending.resourceUrl ?? canonicalResourceUri(provider.mcpUrl);
  let grantedScopes: string[];
  let replaced: ReplacedConnectorAccount;
  try {
    const tokens = await exchangeAuthorizationCode({
      provider,
      code,
      codeVerifier: pending.codeVerifier || null,
      redirectUri: pending.redirectUri,
      requestedScopes: pending.requestedScopes,
      resource,
    });
    const write = await upsertConnectorOAuthGrant(
      userId,
      pending.connectorId,
      {
        accessToken: tokens.accessToken,
        refreshToken: tokens.refreshToken,
        tokenType: tokens.tokenType,
        grantedScopes: tokens.grantedScopes,
        accessTokenExpiresAt: tokens.accessTokenExpiresAt,
        tokenEndpoint: provider.tokenUrl,
        issuer: pending.issuer ?? null,
        resourceUrl: resource,
      },
      { accountLabel: tokens.accountLabel },
      pending.authorizationId,
      onAccountReplaced,
    );
    if (!write.stored) {
      logger.warn(
        { connectorId: pending.connectorId },
        '[connector-oauth] authorization was replaced or cancelled before it was saved; nothing was stored',
      );
      return {
        returnPath: pending.returnPath,
        connectorId: pending.connectorId,
        status: 'invalid_state',
      };
    }
    grantedScopes = tokens.grantedScopes;
    replaced = write.replaced;
  } catch (error) {
    logger.warn(
      {
        connectorId: pending.connectorId,
        status: error instanceof ConnectorOAuthTokenError ? error.status : undefined,
        oauthError: error instanceof ConnectorOAuthTokenError ? error.oauthError : undefined,
      },
      '[connector-oauth] authorization code exchange failed',
    );
    return { returnPath: pending.returnPath, connectorId: pending.connectorId, status: 'failed' };
  }

  await recordAuditEvent({
    userId,
    eventType: 'connector_added',
    request,
    detail: {
      resourceType: 'connector',
      connectorId: pending.connectorId,
      source: 'oauth',
      status: 'connected',
      scopes: grantedScopes,
    },
  });

  return {
    returnPath: pending.returnPath,
    connectorId: pending.connectorId,
    status: 'connected',
    ...(replaced
      ? {
          previousAccount: await releaseReplacedAccount({
            request,
            userId,
            connectorId: pending.connectorId,
            source: 'oauth',
            replaced,
          }),
        }
      : {}),
  };
}
