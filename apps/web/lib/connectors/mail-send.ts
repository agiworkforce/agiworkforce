import 'server-only';

import { createHash } from 'node:crypto';

import type { NextRequest } from 'next/server';
import {
  CONNECTOR_DISPLAY_NAMES,
  MAIL_SENDS_METADATA_KEY,
  MailSendRecordSchema,
  findMailPlaceholder,
  mailDraftFingerprintSource,
  mailSendRecordKey,
  type CatalogConnectorId,
  type MailCapability,
  type MailCardRef,
  type MailDraft,
  type MailSendErrorCode,
  type MailSendRecord,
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
import { gmailDraftIdForCard } from '@/lib/connectors/mail-card-draft';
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
import { normalizeMessageMetadata } from '@/lib/server/neon-chat';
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
export function mailPlaceholderMessage(placeholder: string): string {
  return `Fill in ${placeholder} before sending.`;
}
export const MAIL_SEND_ALREADY_SENT_MESSAGE =
  'This email was already sent from this card. Change the draft to send a new one.';
export const MAIL_SEND_CARD_NOT_FOUND_MESSAGE =
  'This email card is not in a saved answer, so it cannot be sent from here.';
export const MAIL_SEND_CONTENDED_MESSAGE =
  'The email was not sent because this answer was changing. Try again.';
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
  | { kind: 'sent'; connectorId: string; replayed: boolean; sentAt: string }
  | {
      kind: 'refused';
      status: number;
      code: MailSendErrorCode;
      message: string;
      sentAt?: string;
    };

function qualifiedToolName(connector: MailSendConnector): string {
  return `mcp__${connector.connectorId}__${connector.toolName}`;
}

function refused(status: number, code: MailSendErrorCode, message: string): MailSendOutcome {
  return { kind: 'refused', status, code, message };
}

/**
 * A saved, non-temporary conversation whose origin is managed cloud. The mail
 * card and the inline Connect card both ask this before offering anything.
 */
export async function conversationIsManagedCloud(
  scope: Pick<MailScope, 'db' | 'userId' | 'organizationId' | 'conversationId'>,
): Promise<boolean> {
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
  let comingSoon: MailCapability | null = null;
  for (const connector of MAIL_SEND_CONNECTORS) {
    const { connectorId } = connector;
    const provider = getConnectorOAuthProvider(connectorId);
    const connectorName = provider?.displayName ?? CONNECTOR_DISPLAY_NAMES[connectorId];
    if (decisionLevel(permissions, connector) === 'deny') continue;
    if (!connectorReleased(connectorId)) {
      comingSoon ??= { state: 'coming_soon', connectorName };
      continue;
    }
    if (!provider || !isConnectorOAuthSupported(connectorId)) continue;
    if (!(await workspaceAllows(scope, connectorId))) continue;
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
  return connectable ?? comingSoon;
}

export async function resolveMailCapability(scope: MailScope): Promise<MailCapability | null> {
  if (!(await conversationIsManagedCloud(scope))) return null;
  return resolveCapability(scope, await loadMailPermissions(scope));
}

export function mailDraftFingerprint(draft: MailDraft): string {
  return createHash('sha256').update(mailDraftFingerprintSource(draft), 'utf8').digest('hex');
}

/**
 * The card and the draft name the send, not a key the client mints: a reload
 * or a second device holds no memory of the first click. A changed draft has a
 * new fingerprint and is a new send.
 */
function idempotencyKeyFor(scope: MailScope, card: MailCardRef, fingerprint: string): string {
  return [
    IDEMPOTENCY_SCOPE,
    scope.userId,
    scope.conversationId,
    card.messageId,
    String(card.blockIndex),
    fingerprint,
  ].join(':');
}

/**
 * Only a send that went out settles the draft. A connector that answered with
 * an error did not send, and the card tells the person to try again, so that
 * retry must reach the connector rather than replay the failure.
 */
function settledBySending(result: { isError: boolean }): boolean {
  return !result.isError;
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

type StoredMetadata = Record<string, unknown> | null;

const RECORD_WRITE_ATTEMPTS = 3;

async function readCardMessage(
  scope: MailScope,
  card: MailCardRef,
): Promise<StoredMetadata | undefined> {
  const [row] = await scope.db.query<{ metadata: StoredMetadata }>(
    `select metadata
       from web_messages
      where id = $1::uuid
        and conversation_id = $2::uuid
        and role = 'assistant'
        and deleted_at is null
      limit 1`,
    [card.messageId, scope.conversationId],
  );
  return row ? row.metadata : undefined;
}

function storedSends(metadata: StoredMetadata): Record<string, unknown> {
  const raw = metadata?.[MAIL_SENDS_METADATA_KEY];
  return raw && typeof raw === 'object' && !Array.isArray(raw)
    ? { ...(raw as Record<string, unknown>) }
    : {};
}

function storedRecord(metadata: StoredMetadata, key: string): MailSendRecord | null {
  const parsed = MailSendRecordSchema.safeParse(storedSends(metadata)[key]);
  return parsed.success ? parsed.data : null;
}

/**
 * Writes one send record the way interactive-card responses are written: the
 * whole metadata, normalized, only if nobody changed it since it was read.
 */
async function replaceRecord(
  scope: MailScope,
  card: MailCardRef,
  current: StoredMetadata,
  key: string,
  record: MailSendRecord | null,
): Promise<boolean> {
  const sends = storedSends(current);
  if (record) sends[key] = record;
  else delete sends[key];
  const { [MAIL_SENDS_METADATA_KEY]: _previous, ...rest } = current ?? {};
  const next = normalizeMessageMetadata(
    Object.keys(sends).length > 0 ? { ...rest, [MAIL_SENDS_METADATA_KEY]: sends } : rest,
  );
  const updated = await scope.db.execute(
    `update web_messages
        set metadata = $1::jsonb
      where id = $2::uuid
        and conversation_id = $3::uuid
        and metadata is not distinct from $4::jsonb`,
    [
      JSON.stringify(next ?? {}),
      card.messageId,
      scope.conversationId,
      current === null ? null : JSON.stringify(current),
    ],
  );
  return updated > 0;
}

type ClaimResult =
  | { kind: 'claimed'; metadata: StoredMetadata }
  | { kind: 'existing'; record: MailSendRecord }
  | { kind: 'missing' }
  | { kind: 'contended' };

async function claimSend(
  scope: MailScope,
  card: MailCardRef,
  key: string,
  pending: MailSendRecord,
): Promise<ClaimResult> {
  for (let attempt = 0; attempt < RECORD_WRITE_ATTEMPTS; attempt += 1) {
    const metadata = await readCardMessage(scope, card);
    if (metadata === undefined) return { kind: 'missing' };
    const existing = storedRecord(metadata, key);
    if (existing) return { kind: 'existing', record: existing };
    if (await replaceRecord(scope, card, metadata, key, pending)) {
      return { kind: 'claimed', metadata };
    }
  }
  return { kind: 'contended' };
}

/** Settles the pending record: `sent` keeps it for good, null removes it so a retry may run. */
async function settleSend(
  scope: MailScope,
  card: MailCardRef,
  key: string,
  settled: MailSendRecord | null,
): Promise<void> {
  try {
    for (let attempt = 0; attempt < RECORD_WRITE_ATTEMPTS; attempt += 1) {
      const metadata = await readCardMessage(scope, card);
      if (metadata === undefined) break;
      if (await replaceRecord(scope, card, metadata, key, settled)) return;
    }
  } catch (error) {
    logger.error({ error, messageId: card.messageId }, '[mail-send] send record not settled');
    return;
  }
  // A record left pending blocks a resend of this draft, which is the safe side.
  logger.error({ messageId: card.messageId }, '[mail-send] send record not settled');
}

export async function sendConversationMail(
  scope: MailScope,
  input: { connectorId: string; card: MailCardRef; draft: MailDraft },
): Promise<MailSendOutcome> {
  if (!(await conversationIsManagedCloud(scope))) {
    return refused(403, 'mail_trust_boundary', MAIL_SEND_TRUST_BOUNDARY_MESSAGE);
  }
  const placeholder = findMailPlaceholder(input.draft);
  if (placeholder) {
    return refused(422, 'mail_unfilled_placeholder', mailPlaceholderMessage(placeholder.text));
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
      cloudHostPresent: false,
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

  const { card, draft } = input;
  const fingerprint = mailDraftFingerprint(draft);
  const recordKey = mailSendRecordKey(card.blockIndex, fingerprint);
  const pending: MailSendRecord = {
    status: 'pending',
    blockIndex: card.blockIndex,
    fingerprint,
    connectorId: connector.connectorId,
    to: draft.to,
    claimedAt: new Date().toISOString(),
  };
  const claim = await claimSend(scope, card, recordKey, pending);
  if (claim.kind === 'missing') {
    return refused(404, 'mail_card_not_found', MAIL_SEND_CARD_NOT_FOUND_MESSAGE);
  }
  if (claim.kind === 'contended') {
    return refused(409, 'mail_send_failed', MAIL_SEND_CONTENDED_MESSAGE);
  }
  if (claim.kind === 'existing') {
    return claim.record.status === 'sent' && claim.record.sentAt
      ? {
          ...refused(409, 'mail_already_sent', MAIL_SEND_ALREADY_SENT_MESSAGE),
          sentAt: claim.record.sentAt,
        }
      : refused(409, 'mail_send_outcome_unknown', MAIL_SEND_OUTCOME_UNKNOWN_MESSAGE);
  }

  const markSent = async (): Promise<string> => {
    const sentAt = new Date().toISOString();
    await settleSend(scope, card, recordKey, { ...pending, status: 'sent', sentAt });
    return sentAt;
  };
  const release = () => settleSend(scope, card, recordKey, null);

  await auditApproval(scope, connector, gate.reason);

  const gmailDraftId =
    connector.connectorId === GMAIL_CONNECTOR_ID
      ? (card.gmailDraftId ?? gmailDraftIdForCard(claim.metadata, draft))
      : null;
  const execute = makeUserConnectorExecutor(scope.userId, scope.organizationId);
  let executed = false;
  let result: { content: string; isError: boolean; unavailable?: boolean };
  try {
    result = await runToolCallOnce({
      idempotencyKey: idempotencyKeyFor(scope, card, fingerprint),
      retrySafety: 'unsafe',
      toolName: qualifiedName,
      settles: settledBySending,
      execute: async () => {
        executed = true;
        const outcome = await execute(
          connector.connectorId,
          connector.toolName,
          { ...draft, ...(gmailDraftId ? { draft_id: gmailDraftId } : {}) },
          { refuseRedactedContent: true },
        );
        if (outcome.outcomeUnknown) throw new Error('The mail provider did not answer the send.');
        return { content: outcome.content, isError: outcome.isError || !outcome.handled };
      },
    });
  } catch (error) {
    // The connector may have sent before it failed, so the pending record stays.
    logger.error({ error, connectorId: connector.connectorId }, '[mail-send] send threw');
    await auditExecution(scope, connector, 'unknown');
    return refused(502, 'mail_send_outcome_unknown', MAIL_SEND_OUTCOME_UNKNOWN_MESSAGE);
  }

  if (!executed) {
    if (result.unavailable === true) {
      await release();
      return refused(503, 'mail_send_failed', MAIL_SEND_UNGUARDED_MESSAGE);
    }
    if (
      result.content === outcomeUnknownMessage(qualifiedName) ||
      result.content === alreadySettledMessage(qualifiedName)
    ) {
      return refused(409, 'mail_send_outcome_unknown', MAIL_SEND_OUTCOME_UNKNOWN_MESSAGE);
    }
    if (result.isError) {
      await release();
      return failedOutcome(result);
    }
    return {
      kind: 'sent',
      connectorId: connector.connectorId,
      replayed: true,
      sentAt: await markSent(),
    };
  }

  await auditExecution(scope, connector, result.isError ? 'failed' : 'sent');
  if (result.isError) {
    await release();
    return failedOutcome(result);
  }
  return {
    kind: 'sent',
    connectorId: connector.connectorId,
    replayed: false,
    sentAt: await markSent(),
  };
}
