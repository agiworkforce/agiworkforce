import { NextRequest, NextResponse } from 'next/server';
import { randomBytes } from 'crypto';
import { z } from 'zod';
import {
  ConversationShareListQuerySchema,
  ConversationShareVisibilitySchema,
  type ConversationShareCreated,
  type ConversationShareListResponse,
  type ConversationSharesRefreshed,
  type ConversationSharesRevoked,
} from '@agiworkforce/cloud-contracts';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import type { InteractiveCard } from '@agiworkforce/types';
import { stripCitationMarkup } from '@agiworkforce/provider-protocol';
import { getNeonDb } from '@/lib/server/neon-db';
import { getUserScopedDb } from '@/lib/server/rls-db';
import { readJsonBody } from '@/lib/read-json-body';
import { withErrorHandler } from '@/lib/error-handler';
import { withRateLimit } from '@/lib/rate-limit';
import { requireCsrfToken } from '@/lib/csrf';
import { createError } from '@/lib/errors';
import { EnterpriseDenialError } from '@/lib/authorization/denial';
import { logger } from '@/lib/logger';
import { getClerkAuthUser } from '@/lib/api-auth';
import { handleCorsPreflightRequest } from '@/lib/cors';
import { buildExternalSharingGateResponse } from '@/lib/managed-compute-gate';
import { recordAuditEvent } from '@/lib/security-audit';
import { inspectOutboundContent } from '@/lib/security/outbound-content-inspection';
import { resolveSecretHandlingPolicy } from '@/lib/services/organization-policy-gate';
import { TEMPORARY_CHAT_SHARE_REFUSAL } from '@/lib/temporary-chat-policy';
import { SITE_URL } from '@/lib/seo/site';
import {
  SHARED_CARD_SUMMARIES_FIELD,
  SHARED_CARDS_FIELD,
  snapshotAnswerContent,
  snapshotInteractiveCards,
  withoutSystemMessages,
} from '@features/chat/lib/shared-conversation-snapshot';
import { clientMessageRole } from '@/lib/server/client-message-role';
import { withoutStoredCitationMarkup } from '@/lib/server/stored-assistant-text';
import {
  redactSecretsFromValue,
  SecretRedactionIncompleteError,
} from '@/lib/security/secrets-audit';
import {
  requireSelectedWorkspace,
  resolveActiveOrganizationId,
} from '@/lib/services/active-workspace-service';
import {
  NO_WORKSPACE_AUDIENCE_MESSAGE,
  SHARE_IN_OTHER_WORKSPACE_MESSAGE,
  shareSessionWithOrganization,
  toSharedSessionVisibility,
  type SharedSessionVisibility,
} from '@/lib/services/org-shared-session-service';
import { resolveOrgMembershipForOrganization } from '@/lib/services/org-sharing-service';
import {
  LEGAL_HOLD_KEPT_COPY,
  revokeConversationShares,
} from '@/lib/services/shared-session-revocation';
import {
  requireOrganizationPermission,
  SHARE_INTO_WORKSPACE_DENIED_MESSAGE,
} from '@/lib/services/organization-permission-service';

export function OPTIONS(request: NextRequest) {
  return handleCorsPreflightRequest(request) ?? new NextResponse(null, { status: 204 });
}

const DEFAULT_SHARE_EXPIRY_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;

function shareExpiresAt(days: number): string {
  return new Date(Date.now() + days * DAY_MS).toISOString();
}

// The secret scanner reads the whole share body, so it is bounded here rather
// than by the 4 MiB payload ceiling alone.
const MAX_SHARE_MESSAGES = 2_000;
const MAX_SHARE_SERIALIZED_CHARS = 1_000_000;
const SHARE_LIST_LIMIT = 200;

const ShareMessagesSchema = z
  .array(z.record(z.string(), z.unknown()))
  .max(MAX_SHARE_MESSAGES)
  .refine(
    (value) => JSON.stringify(value).length <= MAX_SHARE_SERIALIZED_CHARS,
    'messages exceed the size limit',
  );

const DEFAULT_SHARE_TITLE = 'Shared Session';
const SHARE_TITLE_MAX_CHARS = 200;

const CreateShareSchema = z.object({
  conversation_id: z.string().uuid().optional(),
  messages: ShareMessagesSchema.default([]),
  expires_in_days: z
    .union([z.literal(1), z.literal(7), z.literal(30)])
    .default(DEFAULT_SHARE_EXPIRY_DAYS),
  visibility: ConversationShareVisibilitySchema.default('public'),
});

const RefreshSharesSchema = z.object({
  tokens: z.array(z.string().min(1)).min(1).max(SHARE_LIST_LIMIT),
  messages: ShareMessagesSchema.min(1, 'A link cannot be updated to an empty chat.'),
});

interface SanitizedMessages {
  messages: Array<Record<string, unknown>>;
  secretPatternNames: string[];
  secretMatchCount: number;
}

const LOCAL_PATH_PATTERN = /\/[^\s"']*(\/[^\s"']+)+/g;
const LOCAL_PATH_PLACEHOLDER = '[local-path]';
const TOOL_CALL_FIELDS = ['tool_calls', 'toolCalls'] as const;

function stripLocalPaths(value: unknown): unknown {
  if (typeof value === 'string') return value.replace(LOCAL_PATH_PATTERN, LOCAL_PATH_PLACEHOLDER);
  if (Array.isArray(value)) return value.map(stripLocalPaths);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([key, entry]) => [
        key,
        stripLocalPaths(entry),
      ]),
    );
  }
  return value;
}

function stripToolCallPaths(msg: Record<string, unknown>): Record<string, unknown> {
  let next = msg;
  if (typeof next['display_args'] === 'string') {
    next = { ...next, display_args: stripLocalPaths(next['display_args']) };
  }
  for (const field of TOOL_CALL_FIELDS) {
    if (Array.isArray(next[field])) {
      next = { ...next, [field]: stripLocalPaths(next[field]) };
    }
  }
  return next;
}

function sanitizeMessages(messages: Array<Record<string, unknown>>): SanitizedMessages {
  const pathStripped = messages.map(stripToolCallPaths);

  const { value, detections } = redactSecretsFromValue(pathStripped);
  return {
    messages: value,
    secretPatternNames: [...new Set(detections.map((detection) => detection.name))],
    secretMatchCount: detections.length,
  };
}

type SharedSessionRow = {
  id: string;
  token: string;
  expires_at: string;
  total_messages: number;
  visibility: string;
};

type ShareLinkEvent = 'share_link_created' | 'share_link_updated' | 'share_link_revoked';

function requireConversationQuery(request: NextRequest, refusal: string): string {
  const query = ConversationShareListQuerySchema.required().safeParse({
    conversation_id: request.nextUrl.searchParams.get('conversation_id') ?? undefined,
  });
  if (!query.success) {
    throw createError.validation(refusal, query.error);
  }
  return query.data.conversation_id;
}

interface ShareableConversation {
  organizationId: string | null;
  title: string | null;
  model: string | null;
}

async function requireShareableConversation(
  db: DatabaseAdapter,
  request: NextRequest,
  conversationId: string,
  userId: string,
): Promise<ShareableConversation> {
  const [conversation] = await db.query<{
    is_temporary: boolean;
    organization_id: string | null;
    title: string | null;
    model: string | null;
  }>(
    `select is_temporary, organization_id, title, model
       from web_conversations
      where id = $1 and user_id = $2 and deleted_at is null
      limit 1`,
    [conversationId, userId],
  );
  if (!conversation) {
    throw createError.notFound('Conversation not found');
  }
  if (conversation.is_temporary === true) {
    throw createError.conflict(TEMPORARY_CHAT_SHARE_REFUSAL);
  }
  const organizationId = conversation.organization_id ?? null;
  await requireSelectedWorkspace(
    db,
    userId,
    request,
    organizationId,
    SHARE_IN_OTHER_WORKSPACE_MESSAGE,
  );
  return {
    organizationId,
    title: typeof conversation.title === 'string' ? conversation.title : null,
    model: typeof conversation.model === 'string' ? conversation.model : null,
  };
}

const UNSAVED_CHAT_SHARE_REFUSAL =
  'Only a chat saved to your account can be shared. Turn on sync for this chat, then share it again.';
const SNAPSHOT_MISMATCH_REFUSAL =
  'This chat has changes that are not saved to your account yet. Wait for them to save, then share again.';

interface StoredTranscriptRow {
  role: string | null;
  content: string | null;
  model: string | null;
  provider: string | null;
  metadata: unknown;
}

interface VerifiedSnapshot {
  title: string;
  modelId: string | null;
  provider: string | null;
  messages: Array<Record<string, unknown>>;
}

function transcriptKey(role: unknown, content: unknown): string | null {
  if (typeof role !== 'string' || typeof content !== 'string') return null;
  const text = role === 'assistant' ? stripCitationMarkup(content) : content;
  return `${role}\u0000${text.trim()}`;
}

function plainArtifactContent(content: string): string {
  return stripCitationMarkup(content).trim();
}

function withoutSnapshotCitationMarkup(
  messages: Array<Record<string, unknown>>,
): Array<Record<string, unknown>> {
  return withoutStoredCitationMarkup(messages).map((message) => {
    const artifacts = message['artifacts'];
    if (!Array.isArray(artifacts)) return message;
    return {
      ...message,
      artifacts: artifacts.map((artifact: unknown) => {
        if (!artifact || typeof artifact !== 'object') return artifact;
        const record = artifact as Record<string, unknown>;
        const content = record['content'];
        return typeof content === 'string'
          ? { ...record, content: stripCitationMarkup(content) }
          : artifact;
      }),
    };
  });
}

function snapshotArtifactContents(messages: Array<Record<string, unknown>>): string[] {
  return messages.flatMap((message) => {
    const artifacts = message['artifacts'];
    if (!Array.isArray(artifacts)) return [];
    return artifacts.map((artifact: unknown) => {
      const content =
        artifact && typeof artifact === 'object'
          ? (artifact as Record<string, unknown>)['content']
          : undefined;
      return typeof content === 'string' ? plainArtifactContent(content) : '';
    });
  });
}

const PRIVATE_FILE_REFERENCE = /^\/api\/files\/[^/?#\s]+$/;

function isPrivateFileArtifact(artifact: unknown): boolean {
  if (!artifact || typeof artifact !== 'object') return false;
  const content = (artifact as Record<string, unknown>)['content'];
  return typeof content === 'string' && PRIVATE_FILE_REFERENCE.test(content.trim());
}

function withoutPrivateFileArtifacts(
  messages: Array<Record<string, unknown>>,
): Array<Record<string, unknown>> {
  return messages.map((message) => {
    const artifacts = message['artifacts'];
    if (!Array.isArray(artifacts) || !artifacts.some(isPrivateFileArtifact)) return message;
    const kept = artifacts.filter((artifact: unknown) => !isPrivateFileArtifact(artifact));
    if (kept.length > 0) return { ...message, artifacts: kept };
    const { artifacts: _dropped, ...rest } = message;
    return rest;
  });
}

function takeOne(
  rows: Map<string, StoredTranscriptRow[]>,
  key: string,
): StoredTranscriptRow | undefined {
  return rows.get(key)?.shift();
}

/**
 * The cards in a published turn come from the stored row it matched, never from
 * the submitted snapshot, so a share shows only cards the chat produced. The
 * answer text is the stored answer as the chat presents it, without the notes
 * the model wrote before its tool steps.
 */
function withStoredCards(
  message: Record<string, unknown>,
  row: StoredTranscriptRow,
): Record<string, unknown> {
  const {
    [SHARED_CARDS_FIELD]: _cards,
    [SHARED_CARD_SUMMARIES_FIELD]: _summaries,
    ...submitted
  } = message;
  if (row.role !== 'assistant') return submitted;
  const answer = snapshotAnswerContent(row.content ?? '', row.metadata);
  return {
    ...submitted,
    ...(answer === null ? {} : { content: answer }),
    ...snapshotInteractiveCards(row.metadata),
  };
}

// Clients receive a stored system row as an assistant turn. A submitted turn that
// matches one is accepted but never published, like a submitted system message.
function publishableStoredMessages(
  messages: Array<Record<string, unknown>>,
  stored: readonly StoredTranscriptRow[],
): Array<Record<string, unknown>> | null {
  const storedTurns = new Map<string, StoredTranscriptRow[]>();
  const storedSystemRows = new Map<string, StoredTranscriptRow[]>();
  for (const row of stored) {
    if (typeof row.role !== 'string') continue;
    const key = transcriptKey(clientMessageRole(row.role), row.content ?? '');
    if (key === null) continue;
    const rows = row.role === 'system' ? storedSystemRows : storedTurns;
    rows.set(key, [...(rows.get(key) ?? []), row]);
  }
  const publishable: Array<Record<string, unknown>> = [];
  for (const message of messages) {
    const key = transcriptKey(message['role'], message['content']);
    if (key === null) return null;
    const turn = takeOne(storedTurns, key);
    if (turn) publishable.push(withStoredCards(message, turn));
    else if (!takeOne(storedSystemRows, key)) return null;
  }
  return publishable;
}

async function artifactsMatchStored(
  db: DatabaseAdapter,
  userId: string,
  conversationId: string,
  organizationId: string | null,
  messages: Array<Record<string, unknown>>,
  stored: readonly StoredTranscriptRow[],
): Promise<boolean> {
  const claimed = snapshotArtifactContents(messages);
  if (claimed.length === 0) return true;
  const storedArtifacts = await db.query<{ content: string | null }>(
    `select artifact.content
       from web_artifacts artifact
      where artifact.conversation_id = $1
        and artifact.user_id = $2
        and artifact.organization_id is not distinct from $3::uuid
        and artifact.deleted_at is null`,
    [conversationId, userId, organizationId],
  );
  const artifactContents = new Set(
    storedArtifacts.map((artifact) => plainArtifactContent(artifact.content ?? '')),
  );
  const messageContents = withoutStoredCitationMarkup([...stored]).map((row) => row.content ?? '');
  return claimed.every(
    (content) =>
      content.length > 0 &&
      (artifactContents.has(content) || messageContents.some((text) => text.includes(content))),
  );
}

async function verifySnapshotAgainstStored(
  db: DatabaseAdapter,
  userId: string,
  conversationId: string,
  conversation: ShareableConversation,
  messages: Array<Record<string, unknown>>,
): Promise<VerifiedSnapshot> {
  const stored = await db.query<StoredTranscriptRow>(
    `select message.role, message.content, message.model, message.provider, message.metadata
       from web_messages message
       join web_conversations conversation on conversation.id = message.conversation_id
      where message.conversation_id = $1
        and conversation.user_id = $2
        and conversation.organization_id is not distinct from $3::uuid
        and conversation.deleted_at is null
        and message.deleted_at is null
      order by message.created_at asc, message.id asc`,
    [conversationId, userId, conversation.organizationId],
  );
  const publishable = publishableStoredMessages(withoutPrivateFileArtifacts(messages), stored);
  if (
    !publishable ||
    !(await artifactsMatchStored(
      db,
      userId,
      conversationId,
      conversation.organizationId,
      publishable,
      stored,
    ))
  ) {
    logger.warn(
      { userId, conversationId, submitted: messages.length, stored: stored.length },
      '[share] snapshot does not match the stored conversation; refusing to publish',
    );
    throw createError.conflict(SNAPSHOT_MISMATCH_REFUSAL);
  }
  const answeredBy = [...stored]
    .reverse()
    .find((row) => row.role === 'assistant' && typeof row.model === 'string' && row.model);
  const title = conversation.title?.trim().slice(0, SHARE_TITLE_MAX_CHARS);
  return {
    title: title || DEFAULT_SHARE_TITLE,
    modelId: answeredBy?.model ?? conversation.model,
    provider: answeredBy?.provider ?? null,
    messages: withinShareSize(publishable),
  };
}

/**
 * Cards come from the stored rows, so they can take a snapshot past the bound
 * the submitted one passed. A snapshot that would then be too large to scan
 * keeps each card's headline and text and drops the drawn cards.
 */
function withinShareSize(messages: Array<Record<string, unknown>>): Array<Record<string, unknown>> {
  if (JSON.stringify(messages).length <= MAX_SHARE_SERIALIZED_CHARS) return messages;
  logger.warn(
    { messageCount: messages.length },
    '[share] snapshot with cards exceeds the size limit; sharing card summaries only',
  );
  return messages.map((message) => {
    const { [SHARED_CARDS_FIELD]: cards, ...rest } = message;
    if (!Array.isArray(cards)) return message;
    const summaries = cards.flatMap((card: unknown) => {
      if (!card || typeof card !== 'object') return [];
      const { cardId, kind, fallback } = card as InteractiveCard;
      return [{ cardId, kind, headline: fallback.headline, text: fallback.text }];
    });
    const existing = rest[SHARED_CARD_SUMMARIES_FIELD];
    return {
      ...rest,
      [SHARED_CARD_SUMMARIES_FIELD]: [...summaries, ...(Array.isArray(existing) ? existing : [])],
    };
  });
}

type LiveLinkRow = { id: string; visibility: string; organization_id: string | null };

function nothingToUpdate() {
  return createError
    .notFound(
      'This link was revoked or has expired, so there is nothing to update. Create a new link instead.',
    )
    .asUserSafe();
}

async function readLiveLinks(
  db: DatabaseAdapter,
  userId: string,
  conversationId: string,
  tokens: readonly string[],
): Promise<LiveLinkRow[]> {
  return db.query<LiveLinkRow>(
    `select session.id, session.visibility, share.organization_id
       from shared_sessions session
       left join organization_shared_sessions share
         on share.shared_session_id = session.id
      where session.owner_id = $1
        and session.conversation_id = $2
        and session.token = any($3::text[])
        and session.expires_at > now()`,
    [userId, conversationId, tokens],
  );
}

async function buildLinkAudienceGateResponse(
  request: NextRequest,
  userId: string,
  conversationOrganizationId: string | null,
  links: readonly LiveLinkRow[],
): Promise<NextResponse | null> {
  const workspacesOf = (visibility: SharedSessionVisibility) =>
    links
      .filter((link) => toSharedSessionVisibility(link.visibility) === visibility)
      .flatMap((link) => [link.organization_id, conversationOrganizationId]);

  const publicLinkWorkspaces = workspacesOf('public');
  if (publicLinkWorkspaces.length > 0) {
    const sharingGateResponse = await buildExternalSharingGateResponse(
      userId,
      request,
      publicLinkWorkspaces,
    );
    if (sharingGateResponse) return sharingGateResponse;
  }
  for (const organizationId of new Set(workspacesOf('organization'))) {
    if (!organizationId) continue;
    await requireOrganizationPermission(
      userId,
      organizationId,
      'content.share',
      SHARE_INTO_WORKSPACE_DENIED_MESSAGE,
    );
  }
  return null;
}

async function inspectSnapshot(
  db: DatabaseAdapter,
  userId: string,
  conversationId: string | undefined,
  messages: Array<Record<string, unknown>>,
): Promise<SanitizedMessages> {
  const plainMessages = withoutSnapshotCitationMarkup(messages);
  const outbound = await inspectOutboundContent({
    channel: 'share',
    value: plainMessages,
    userId,
    organizationId: null,
    ...(conversationId ? { resourceId: conversationId } : {}),
    auditUnblocked: false,
    resolveMode: () => resolveSecretHandlingPolicy(db, userId),
  });
  if (outbound.action === 'blocked') {
    throw createError.validation(outbound.message);
  }

  try {
    return sanitizeMessages(plainMessages);
  } catch (error) {
    if (error instanceof SecretRedactionIncompleteError) {
      logger.error(
        { userId, patternNames: error.patternNames },
        '[share] redaction left a credential in the transcript; refusing to publish',
      );
      throw createError.validation(
        'This conversation contains a credential that could not be removed. Remove it and share again.',
      );
    }
    throw error;
  }
}

async function recordSecretRedaction(
  request: NextRequest,
  userId: string,
  organizationId: string | null,
  shareId: string,
  sanitized: SanitizedMessages,
): Promise<void> {
  if (sanitized.secretMatchCount === 0) return;
  await recordAuditEvent({
    userId,
    organizationId,
    eventType: 'secret_detected',
    request,
    outcome: 'success',
    severity: 'info',
    detail: {
      resourceType: 'share',
      resourceId: shareId,
      source: sanitized.secretPatternNames.join(','),
      count: sanitized.secretMatchCount,
      status: 'redacted',
    },
  }).catch((error) => {
    logger.error({ error, userId }, 'Failed to record secret-redaction audit event');
  });
}

async function recordShareLinkEvents(
  request: NextRequest,
  userId: string,
  organizationId: string | null,
  eventType: ShareLinkEvent,
  shareIds: string[],
  conversationId: string | undefined,
  /** Links a legal hold kept, by id, each recorded in the log of the workspace whose hold kept it. */
  keptByHold: ReadonlyMap<string, string | null> = new Map(),
): Promise<void> {
  await Promise.all(
    shareIds.map((resourceId) =>
      recordAuditEvent({
        userId,
        organizationId: keptByHold.get(resourceId) ?? organizationId,
        eventType,
        request,
        outcome: 'success',
        severity: 'info',
        detail: {
          resourceType: 'share_link',
          resourceId,
          ...(conversationId ? { conversationId } : {}),
          ...(keptByHold.has(resourceId) ? LEGAL_HOLD_KEPT_COPY : {}),
        },
      }).catch((error) => {
        logger.error({ error, userId }, 'Failed to record share-link audit event');
      }),
    ),
  );
}

/**
 * The workspace this share could be aimed at, or null when the owner is not an
 * active member of one with `content.share` there. The dialog renders its
 * audience control from this rather than offering a workspace option that would
 * answer 403, and names only the active members who could open the link.
 */
async function describeWorkspaceAudience(
  db: DatabaseAdapter,
  userId: string,
  organizationId: string | null,
): Promise<{ memberCount: number } | null> {
  if (!organizationId) return null;
  try {
    await requireOrganizationPermission(
      userId,
      organizationId,
      'content.share',
      SHARE_INTO_WORKSPACE_DENIED_MESSAGE,
    );
  } catch (error) {
    if (error instanceof EnterpriseDenialError) return null;
    throw error;
  }
  const [row] = await db.query<{ member_count: number | string | null }>(
    `select count(*) as member_count
       from public.organization_members
      where organization_id = $1
        and status = 'active'`,
    [organizationId],
  );
  const parsed = Number(row?.member_count ?? 0);
  return { memberCount: Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : 0 };
}

interface WorkspaceAudience {
  organizationId: string;
  scopedDb: DatabaseAdapter;
}

/**
 * The workspace a workspace-only link is for: the organization this request
 * captured, resolved the same way PATCH resolves it, which must also be the
 * workspace that stores the chat. Public sharing being off never refuses this
 * audience, because nothing leaves the workspace; the member still needs
 * `content.share` in it, and the grant insert checks that again under RLS.
 */
async function requireWorkspaceAudience(
  request: NextRequest,
  userId: string,
  conversationOrganizationId: string | null,
): Promise<WorkspaceAudience> {
  const scoped = await getUserScopedDb(request);
  if (scoped.userId !== userId) throw createError.unauthorized();
  const membership = await resolveOrgMembershipForOrganization(
    scoped.db,
    userId,
    scoped.organizationId,
  );
  if (!membership) {
    throw createError.forbidden(NO_WORKSPACE_AUDIENCE_MESSAGE).asUserSafe();
  }
  if (conversationOrganizationId && conversationOrganizationId !== membership.organizationId) {
    throw createError.forbidden(SHARE_IN_OTHER_WORKSPACE_MESSAGE).asUserSafe();
  }
  await requireOrganizationPermission(
    userId,
    membership.organizationId,
    'content.share',
    SHARE_INTO_WORKSPACE_DENIED_MESSAGE,
  );
  return { organizationId: membership.organizationId, scopedDb: scoped.db };
}

/**
 * The row is inserted with `visibility = 'organization'`, so until the grant
 * exists only its owner can read it and no anonymous path serves it. A refused
 * grant removes the row rather than leaving a link nobody else can open; if
 * that cleanup fails too, the row stays owner-only, never public.
 */
async function grantWorkspaceAudience(
  ownerDb: DatabaseAdapter,
  audience: WorkspaceAudience,
  userId: string,
  sharedSessionId: string,
): Promise<void> {
  try {
    await shareSessionWithOrganization(audience.scopedDb, {
      organizationId: audience.organizationId,
      sharedSessionId,
      actorUserId: userId,
    });
  } catch (error) {
    await ownerDb
      .query('delete from shared_sessions where id = $1 and owner_id = $2', [
        sharedSessionId,
        userId,
      ])
      .catch((cleanupError: unknown) => {
        logger.error(
          { error: cleanupError, userId },
          '[share] could not remove a workspace share whose grant failed; it stays owner-only',
        );
      });
    throw error;
  }
}

async function handleCreateShare(request: NextRequest) {
  const csrfResponse = await requireCsrfToken(request);
  if (csrfResponse) return csrfResponse;

  const rateLimitResponse = await withRateLimit(request, 'share-create');
  if (rateLimitResponse) return rateLimitResponse;

  const { userId } = await getClerkAuthUser(request);

  const accountLimitResponse = await withRateLimit(
    request,
    'share-create-account-day',
    `user:${userId}`,
  );
  if (accountLimitResponse) return accountLimitResponse;

  const db = getNeonDb();

  const parsed = CreateShareSchema.safeParse(await readJsonBody(request));
  if (!parsed.success) {
    throw createError.validation('Invalid request body', parsed.error);
  }
  const {
    conversation_id: conversationId,
    expires_in_days: expiresInDays,
    visibility,
  } = parsed.data;
  const messages = withoutSystemMessages(parsed.data.messages);
  if (!conversationId) throw createError.validation(UNSAVED_CHAT_SHARE_REFUSAL);

  const conversation = await requireShareableConversation(db, request, conversationId, userId);

  const workspaceAudience =
    visibility === 'organization'
      ? await requireWorkspaceAudience(request, userId, conversation.organizationId)
      : null;
  if (!workspaceAudience) {
    const sharingGateResponse = await buildExternalSharingGateResponse(userId, request, [
      conversation.organizationId,
    ]);
    if (sharingGateResponse) return sharingGateResponse;
  }

  const snapshot = await verifySnapshotAgainstStored(
    db,
    userId,
    conversationId,
    conversation,
    messages,
  );
  const sanitized = await inspectSnapshot(db, userId, conversationId, snapshot.messages);
  const organizationId = await resolveActiveOrganizationId(db, userId, request);

  const [data] = await db.query<SharedSessionRow>(
    `insert into shared_sessions
       (token, owner_id, title, model_id, provider, messages, total_messages, conversation_id,
        expires_at, visibility)
     values ($1, $2, $3, $4, $5, $6::jsonb, $7, $8, $9, $10)
     returning id, token, expires_at, total_messages, visibility`,
    [
      randomBytes(18).toString('base64url'),
      userId,
      snapshot.title,
      snapshot.modelId,
      snapshot.provider,
      JSON.stringify(sanitized.messages),
      sanitized.messages.length,
      conversationId,
      shareExpiresAt(expiresInDays),
      workspaceAudience ? 'organization' : 'public',
    ],
  );

  if (!data) {
    logger.error({ userId: userId }, 'Failed to create shared session');
    throw createError.internal('Failed to create share');
  }
  if (workspaceAudience) {
    await grantWorkspaceAudience(db, workspaceAudience, userId, data.id);
    await recordAuditEvent({
      userId,
      organizationId: workspaceAudience.organizationId,
      eventType: 'organization_share_granted',
      request,
      endpoint: '/api/share',
      detail: { resourceType: 'conversation', resourceId: data.id },
    }).catch((error) => {
      logger.error({ error, userId }, 'Failed to record workspace-share audit event');
    });
  }

  await recordSecretRedaction(request, userId, organizationId, data.id, sanitized);
  await recordShareLinkEvents(
    request,
    userId,
    organizationId,
    'share_link_created',
    [data.id],
    conversationId,
  );

  const shareUrl = `${SITE_URL}/share/${data.token}`;

  const created: ConversationShareCreated = {
    shareUrl,
    token: data.token,
    expiresAt: data.expires_at,
    messageCount: data.total_messages,
    visibility: toSharedSessionVisibility(data.visibility),
    workspace: await describeWorkspaceAudience(
      db,
      userId,
      workspaceAudience?.organizationId ?? organizationId,
    ),
  };
  return NextResponse.json(created, { status: 201 });
}

async function handleRefreshConversationShares(request: NextRequest) {
  const csrfResponse = await requireCsrfToken(request);
  if (csrfResponse) return csrfResponse;

  const rateLimitResponse = await withRateLimit(request, 'share-create');
  if (rateLimitResponse) return rateLimitResponse;

  const { userId } = await getClerkAuthUser(request);

  const accountLimitResponse = await withRateLimit(
    request,
    'share-create-account-day',
    `user:${userId}`,
  );
  if (accountLimitResponse) return accountLimitResponse;

  const conversationId = requireConversationQuery(
    request,
    'Name the conversation whose links to update',
  );
  const parsed = RefreshSharesSchema.safeParse(await readJsonBody(request));
  if (!parsed.success) {
    throw createError.validation('Invalid request body', parsed.error);
  }
  const { tokens } = parsed.data;
  const messages = withoutSystemMessages(parsed.data.messages);

  const db = getNeonDb();

  const conversation = await requireShareableConversation(db, request, conversationId, userId);
  const links = await readLiveLinks(db, userId, conversationId, tokens);
  if (links.length === 0) throw nothingToUpdate();
  const audienceGateResponse = await buildLinkAudienceGateResponse(
    request,
    userId,
    conversation.organizationId,
    links,
  );
  if (audienceGateResponse) return audienceGateResponse;

  const snapshot = await verifySnapshotAgainstStored(
    db,
    userId,
    conversationId,
    conversation,
    messages,
  );
  if (snapshot.messages.length === 0) {
    throw createError.validation('A link cannot be updated to an empty chat.');
  }
  const sanitized = await inspectSnapshot(db, userId, conversationId, snapshot.messages);
  const organizationId = await resolveActiveOrganizationId(db, userId, request);

  const refreshed = await db.query<{ id: string; token: string }>(
    `with refreshed as (
       update shared_sessions
          set title = $4,
              model_id = $5,
              provider = $6,
              messages = $7::jsonb,
              total_messages = $8
        where owner_id = $1
          and conversation_id = $2
          and token = any($3::text[])
          and id = any($9::uuid[])
          and expires_at > now()
        returning id, token, created_at
     )
     select id, token from refreshed order by created_at desc`,
    [
      userId,
      conversationId,
      tokens,
      snapshot.title,
      snapshot.modelId,
      snapshot.provider,
      JSON.stringify(sanitized.messages),
      sanitized.messages.length,
      links.map((link) => link.id),
    ],
  );
  const [newest] = refreshed;
  if (!newest) throw nothingToUpdate();

  await recordSecretRedaction(request, userId, organizationId, newest.id, sanitized);
  await recordShareLinkEvents(
    request,
    userId,
    organizationId,
    'share_link_updated',
    refreshed.map((share) => share.id),
    conversationId,
  );

  const answer: ConversationSharesRefreshed = {
    refreshed: refreshed.length,
    tokens: refreshed.map((share) => share.token),
    messageCount: sanitized.messages.length,
  };
  return NextResponse.json(answer);
}

type SharedSessionListRow = {
  token: string;
  title: string | null;
  model_id: string | null;
  provider: string | null;
  total_messages: number;
  visibility: string;
  expires_at: string;
  created_at: string;
  /** Asked of the database clock, which wrote `expires_at` when the link was revoked. */
  expired: boolean;
};

async function handleListShares(request: NextRequest) {
  const rateLimitResponse = await withRateLimit(request, 'share-view');
  if (rateLimitResponse) return rateLimitResponse;

  const { userId } = await getClerkAuthUser(request);
  const query = ConversationShareListQuerySchema.safeParse({
    conversation_id: request.nextUrl.searchParams.get('conversation_id') ?? undefined,
  });
  if (!query.success) {
    throw createError.validation('Invalid conversation id', query.error);
  }
  const conversationId = query.data.conversation_id ?? null;
  const db = getNeonDb();

  const rows = await db.query<SharedSessionListRow>(
    `select token, title, model_id, provider, total_messages, visibility, expires_at, created_at,
            expires_at <= now() as expired
     from shared_sessions
     where owner_id = $1
     ${conversationId ? 'and conversation_id = $2' : ''}
     order by created_at desc
     limit ${SHARE_LIST_LIMIT + 1}`,
    conversationId ? [userId, conversationId] : [userId],
  );

  const listed: ConversationShareListResponse = {
    complete: rows.length <= SHARE_LIST_LIMIT,
    shares: rows.slice(0, SHARE_LIST_LIMIT).map((row) => ({
      token: row.token,
      title: row.title ?? DEFAULT_SHARE_TITLE,
      shareUrl: `${SITE_URL}/share/${row.token}`,
      modelId: row.model_id,
      provider: row.provider,
      messageCount: row.total_messages,
      visibility: toSharedSessionVisibility(row.visibility) satisfies SharedSessionVisibility,
      createdAt: row.created_at,
      expiresAt: row.expires_at,
      expired: row.expired === true,
    })),
    ...(conversationId
      ? {
          workspace: await describeWorkspaceAudience(
            db,
            userId,
            await resolveActiveOrganizationId(db, userId, request),
          ),
        }
      : {}),
  };
  return NextResponse.json(listed);
}

async function handleRevokeConversationShares(request: NextRequest) {
  const csrfResponse = await requireCsrfToken(request);
  if (csrfResponse) return csrfResponse;

  const { userId } = await getClerkAuthUser(request);
  const conversationId = requireConversationQuery(
    request,
    'Name the conversation whose links to revoke',
  );
  const db = getNeonDb();
  const organizationId = await resolveActiveOrganizationId(db, userId, request);

  // Only the links that were still live count as revoked.
  const deleted = await revokeConversationShares(db, { userId, conversationId });
  const revoked = deleted.filter((share) => share.was_live === true);

  await recordShareLinkEvents(
    request,
    userId,
    organizationId,
    'share_link_revoked',
    revoked.map((share) => share.id),
    conversationId,
    new Map(
      revoked
        .filter((share) => share.kept)
        .map((share) => [share.id, share.legal_hold_organization_id] as const),
    ),
  );

  const answer: ConversationSharesRevoked = { success: true, revoked: revoked.length };
  return NextResponse.json(answer);
}

export const POST = withErrorHandler(handleCreateShare);
export const PUT = withErrorHandler(handleRefreshConversationShares);
export const GET = withErrorHandler(handleListShares);
export const DELETE = withErrorHandler(handleRevokeConversationShares);
