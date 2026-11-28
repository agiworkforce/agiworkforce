import 'server-only';

import { createHash } from 'node:crypto';

import type { NextRequest } from 'next/server';
import {
  CONNECTOR_DISPLAY_NAMES,
  type CatalogConnectorId,
  type MailCapability,
  type MailDraft,
  type MailSendErrorCode,
} from '@agiworkforce/cloud-contracts';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { CONNECTORS_COMING_SOON_MESSAGE, connectorReleased } from '@agiworkforce/types';

import {
  decisionTimeConnectorLevel,
  loadConnectorToolPermissions,
  type ConnectorToolPermissions,
} from '@/app/api/llm/v1/chat/completions/lib/connector-tool-permissions';
import { managedConversationGrantScope } from '@/app/api/llm/v1/chat/completions/lib/connector-tool-session-grants';
import { loadToolApprovalPolicy } from '@/app/api/llm/v1/chat/completions/lib/tool-approval-policy';
import { resolveToolCallGate } from '@/app/api/llm/v1/chat/completions/lib/tool-call-gate';
import {
  alreadySettledMessage,
  outcomeUnknownMessage,
  runToolCallOnce,
} from '@/app/api/llm/v1/chat/completions/lib/tool-idempotency';
import { connectorToolRiskTier } from '@/app/api/llm/v1/chat/completions/lib/tool-metadata';
import { parseConnectorAuthorizationRequired } from '@/lib/connectors/connect-required';
import {
  GMAIL_CONNECTOR_ID,
  GMAIL_SEND_COMPOSED_EMAIL_ACTION,
} from '@/lib/connectors/gmail-actions';
import { OUTLOOK_CONNECTOR_ID, OUTLOOK_SEND_MAIL_ACTION } from '@/lib/connectors/microsoft-graph';
import { listConnectorAccounts } from '@/lib/connectors/oauth-store';
import {
  buildConnectorOAuthStartPath,
  getConnectorOAuthProvider,
  isConnectorOAuthSupported,
} from '@/lib/connectors/oauth-registry';
import { authenticatedRequestSurface } from '@/app/api/llm/v1/chat/completions/lib/request-surface';
import { logger } from '@/lib/logger';
import { recordAuditEvent } from '@/lib/security-audit';
import { OUTBOUND_BLOCKED_MESSAGE } from '@/lib/security/outbound-content-inspection';
import { getKeyValueStore } from '@/lib/server/key-value';
import { readConversationOriginPrivacyMode } from '@/lib/services/artifact-runtime-service';
import { evaluateConnectorPolicyForUser } from '@/lib/services/connector-policy-gate';
import {
  CONFIRMED_CONTENT_REDACTED_MESSAGE,
  makeUserConnectorExecutor,
} from '@/lib/user-connector-tools';

const MANAGED_PRIVACY_MODE = 'managed';
const AUDIT_SOURCE = 'mail_card';
const IDEMPOTENCY_SCOPE = 'mail-send';

export const MAIL_SEND_FAILED_MESSAGE = 'The email was not sent. Your draft is still here.';
export const MAIL_SEND_OUTCOME_UNKNOWN_MESSAGE =
  'This email may already have been sent. Check your Sent folder before sending it again.';
export const MAIL_SEND_NOT_AVAILABLE_MESSAGE =
  'Sending from a connected mail account is not available for this chat.';
export const MAIL_SEND_TRUST_BOUNDARY_MESSAGE =
  'Email can be sent from a connected account only in a saved cloud chat.';
export const MAIL_SEND_TOOL_BLOCKED_MESSAGE =
  'Sending email is blocked for this account in connector permissions.';
export const MAIL_SEND_RECONNECT_MESSAGE =
  'Your mail account needs to be connected again before this email can be sent.';
export const MAIL_SEND_UNGUARDED_MESSAGE =
  'Email cannot be sent right now because a second send could not be ruled out. Try again later.';

const USER_SAFE_EXECUTOR_MESSAGES: ReadonlySet<string> = new Set([
  OUTBOUND_BLOCKED_MESSAGE,
  CONFIRMED_CONTENT_REDACTED_MESSAGE,
  CONNECTORS_COMING_SOON_MESSAGE,
]);

interface MailSendConnector {
  connectorId: CatalogConnectorId;
  toolName: string;
}

const MAIL_SEND_CONNECTORS: readonly MailSendConnector[] = [
  { connectorId: GMAIL_CONNECTOR_ID, toolName: GMAIL_SEND_COMPOSED_EMAIL_ACTION },
  { connectorId: OUTLOOK_CONNECTOR_ID, toolName: OUTLOOK_SEND_MAIL_ACTION },
];

export interface MailScope {
  db: DatabaseAdapter;
  userId: string;
  organizationId: string | null;
  conversationId: string;
  request: NextRequest;
}

export type MailSendOutcome =
  | { kind: 'sent'; connectorId: string; replayed: boolean }
  | { kind: 'refused'; status: number; code: MailSendErrorCode; message: string };

function qualifiedToolName(connector: MailSendConnector): string {
  return `mcp__${connector.connectorId}__${connector.toolName}`;
}

function refused(status: number, code: MailSendErrorCode, message: string): MailSendOutcome {
  return { kind: 'refused', status, code, message };
}

export async function conversationIsManagedCloud(scope: MailScope): Promise<boolean> {
  const [conversation] = await scope.db.query<{ is_temporary: boolean | null }>(
    `select is_temporary
       from public.web_conversations
      where id = $1::uuid
        and user_id = $2::text
        and organization_id is not distinct from $3::uuid
        and deleted_at is null
      limit 1`,
    [scope.conversationId, scope.userId, scope.organizationId],
  );
  if (!conversation || conversation.is_temporary !== false) return false;
  const origin = await readConversationOriginPrivacyMode(
    scope.db,
    { userId: scope.userId, organizationId: scope.organizationId },
    scope.conversationId,
  );
  return origin === MANAGED_PRIVACY_MODE;
}

function loadMailPermissions(scope: MailScope): Promise<ConnectorToolPermissions> {
  return loadConnectorToolPermissions(
    scope.db,
    scope.userId,
    scope.organizationId,
    managedConversationGrantScope(scope.conversationId, false),
  );
}

function decisionLevel(permissions: ConnectorToolPermissions, connector: MailSendConnector) {
  return decisionTimeConnectorLevel(
    permissions,
    qualifiedToolName(connector),
    connectorToolRiskTier(connector.connectorId, connector.toolName),
  );
}

async function workspaceAllows(scope: MailScope, connectorId: string): Promise<boolean> {
  const decision = await evaluateConnectorPolicyForUser({
    db: scope.db,
    userId: scope.userId,
    organizationId: scope.organizationId,
    connectorId,
    request: scope.request,
    surface: authenticatedRequestSurface(scope.request),
  });
  return decision.allowed;
}

async function resolveCapability(
  scope: MailScope,
  permissions: ConnectorToolPermissions,
): Promise<MailCapability | null> {
  let connectable: MailCapability | null = null;
  for (const connector of MAIL_SEND_CONNECTORS) {
    const { connectorId } = connector;
    const provider = getConnectorOAuthProvider(connectorId);
    if (!connectorReleased(connectorId) || !provider || !isConnectorOAuthSupported(connectorId)) {
      continue;
    }
    if (decisionLevel(permissions, connector) === 'deny') continue;
    if (!(await workspaceAllows(scope, connectorId))) continue;
    const connectorName = provider.displayName ?? CONNECTOR_DISPLAY_NAMES[connectorId];
    const accounts = await listConnectorAccounts(scope.userId, connectorId);
    const account = accounts.find((candidate) => candidate.isDefault) ?? accounts[0];
    if (account && !account.needsReauthorization) {
      return {
        state: 'send',
        connectorId,
        connectorName,
        accountLabel: account.accountLabel ?? null,
      };
    }
    connectable ??= {
      state: 'connect',
      connectorId,
      connectorName,
      connectUrl: buildConnectorOAuthStartPath(connectorId),
    };
  }
  return connectable;
}

export async function resolveMailCapability(scope: MailScope): Promise<MailCapability | null> {
  if (!(await conversationIsManagedCloud(scope))) return null;
  return resolveCapability(scope, await loadMailPermissions(scope));
}

function idempotencyKeyFor(
  scope: MailScope,
  clientKey: string,
  connectorId: string,
  draft: MailDraft,
): string {
  const fingerprint = createHash('sha256')
    .update(JSON.stringify({ connectorId, draft }), 'utf8')
    .digest('hex');
  return [IDEMPOTENCY_SCOPE, scope.userId, scope.conversationId, clientKey, fingerprint].join(':');
}

function settledWithoutSending(result: { content: string; isError: boolean }): boolean {
  return result.isError && parseConnectorAuthorizationRequired(result.content) !== null;
}

async function auditApproval(
  scope: MailScope,
  connector: MailSendConnector,
  reason: string,
): Promise<void> {
  await recordAuditEvent({
    userId: scope.userId,
    organizationId: scope.organizationId,
    request: scope.request,
    surface: authenticatedRequestSurface(scope.request),
    eventType: 'tool_approval_decided',
    detail: {
      resourceType: 'tool',
      resourceId: qualifiedToolName(connector),
      resourceName: qualifiedToolName(connector),
      connectorId: connector.connectorId,
      conversationId: scope.conversationId,
      status: 'approved',
      reason,
      source: AUDIT_SOURCE,
    },
  });
}

async function auditExecution(
  scope: MailScope,
  connector: MailSendConnector,
  status: 'sent' | 'failed' | 'unknown',
): Promise<void> {
  await recordAuditEvent({
    userId: scope.userId,
    organizationId: scope.organizationId,
    request: scope.request,
    surface: authenticatedRequestSurface(scope.request),
    eventType: 'tool_executed',
    outcome: status === 'sent' ? 'success' : 'failure',
    detail: {
      resourceType: 'connector',
      resourceId: qualifiedToolName(connector),
      connectorId: connector.connectorId,
      conversationId: scope.conversationId,
      status,
      source: AUDIT_SOURCE,
    },
  });
}

function failedOutcome(result: { content: string }): MailSendOutcome {
  if (parseConnectorAuthorizationRequired(result.content) !== null) {
    return refused(409, 'mail_reconnect_required', MAIL_SEND_RECONNECT_MESSAGE);
  }
  if (USER_SAFE_EXECUTOR_MESSAGES.has(result.content)) {
    return refused(422, 'mail_send_failed', result.content);
  }
  return refused(502, 'mail_send_failed', MAIL_SEND_FAILED_MESSAGE);
}

export async function sendConversationMail(
  scope: MailScope,
  input: { connectorId: string; draft: MailDraft; idempotencyKey: string },
): Promise<MailSendOutcome> {
  if (!(await conversationIsManagedCloud(scope))) {
    return refused(403, 'mail_trust_boundary', MAIL_SEND_TRUST_BOUNDARY_MESSAGE);
  }
  const permissions = await loadMailPermissions(scope);
  const capability = await resolveCapability(scope, permissions);
  const connector = MAIL_SEND_CONNECTORS.find(
    (candidate) => candidate.connectorId === input.connectorId,
  );
  if (!connector || capability?.state !== 'send' || capability.connectorId !== input.connectorId) {
    return refused(409, 'mail_not_available', MAIL_SEND_NOT_AVAILABLE_MESSAGE);
  }

  const qualifiedName = qualifiedToolName(connector);
  const gate = resolveToolCallGate(
    {
      qualifiedName,
      savedLevel: decisionLevel(permissions, connector),
      batchIntroducesUntrustedContent: false,
    },
    {
      approvalMode: 'manual',
      toolApprovalPolicy: await loadToolApprovalPolicy(scope.db, scope.userId),
      unattended: false,
      deviceHostPresent: false,
      untrustedContentInContext: true,
      sensitiveSourceAvailable: true,
    },
  );
  if (gate.verdict === 'deny') {
    return refused(403, 'mail_tool_blocked', MAIL_SEND_TOOL_BLOCKED_MESSAGE);
  }
  if (!getKeyValueStore()) {
    logger.error({ connectorId: connector.connectorId }, '[mail-send] no idempotency store');
    return refused(503, 'mail_send_failed', MAIL_SEND_UNGUARDED_MESSAGE);
  }
  await auditApproval(scope, connector, gate.reason);

  const execute = makeUserConnectorExecutor(scope.userId, scope.organizationId);
  let executed = false;
  let result: { content: string; isError: boolean; unavailable?: boolean };
  try {
    result = await runToolCallOnce({
      idempotencyKey: idempotencyKeyFor(
        scope,
        input.idempotencyKey,
        connector.connectorId,
        input.draft,
      ),
      retrySafety: 'unsafe',
      toolName: qualifiedName,
      settles: (settled) => !settledWithoutSending(settled),
      execute: async () => {
        executed = true;
        const outcome = await execute(
          connector.connectorId,
          connector.toolName,
          { ...input.draft },
          { refuseRedactedContent: true },
        );
        return { content: outcome.content, isError: outcome.isError || !outcome.handled };
      },
    });
  } catch (error) {
    logger.error({ error, connectorId: connector.connectorId }, '[mail-send] send threw');
    await auditExecution(scope, connector, 'unknown');
    return refused(502, 'mail_send_outcome_unknown', MAIL_SEND_OUTCOME_UNKNOWN_MESSAGE);
  }

  if (!executed) {
    if (result.unavailable === true) {
      return refused(503, 'mail_send_failed', MAIL_SEND_UNGUARDED_MESSAGE);
    }
    if (
      result.content === outcomeUnknownMessage(qualifiedName) ||
      result.content === alreadySettledMessage(qualifiedName)
    ) {
      return refused(409, 'mail_send_outcome_unknown', MAIL_SEND_OUTCOME_UNKNOWN_MESSAGE);
    }
    return result.isError
      ? failedOutcome(result)
      : { kind: 'sent', connectorId: connector.connectorId, replayed: true };
  }

  await auditExecution(scope, connector, result.isError ? 'failed' : 'sent');
  return result.isError
    ? failedOutcome(result)
    : { kind: 'sent', connectorId: connector.connectorId, replayed: false };
}
