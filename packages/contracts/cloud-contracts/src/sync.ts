import { z } from 'zod';
import {
  MANAGED_MEMORY_MAX_CATEGORY_CHARS,
  MANAGED_MEMORY_MAX_CONTENT_CHARS,
} from '@agiworkforce/types';
import {
  CONVERSATION_TITLE_MAX_LENGTH,
  MANAGED_CLOUD_CHAT_MAX_STORED_MESSAGE_LENGTH,
  ManagedCloudConversationContinuedFromSchema,
} from './conversations';
import {
  PROJECT_NAME_MAX_LENGTH,
  PROJECT_DESCRIPTION_MAX_LENGTH,
  PROJECT_INSTRUCTIONS_MAX_LENGTH,
} from './projects';

export const ServerVersionSchema = z
  .string()
  .regex(/^\d{1,19}$/)
  .refine(
    (value) => value.length < 19 || value <= '9223372036854775807',
    'server version exceeds PostgreSQL bigint range',
  );

export const AppliedRowSchema = z.object({
  id: z.string(),
  server_version: ServerVersionSchema,
});
export type AppliedRow = z.infer<typeof AppliedRowSchema>;

// What this build speaks, and the oldest exchange it still understands. A
// peer below the floor is told it is out of date instead of meeting a parse
// failure it cannot explain to anyone.
export const SYNC_PROTOCOL_VERSION = 2;
export const SYNC_PROTOCOL_MIN_VERSION = 2;

export const SyncProtocolVersionSchema = z.literal(SYNC_PROTOCOL_VERSION);

export type SyncProtocolCompatibility = 'readable' | 'too_old' | 'too_new';

export function syncProtocolCompatibility(peerVersion: number): SyncProtocolCompatibility {
  if (!Number.isInteger(peerVersion) || peerVersion < SYNC_PROTOCOL_MIN_VERSION) return 'too_old';
  return peerVersion > SYNC_PROTOCOL_VERSION ? 'too_new' : 'readable';
}

// A peer that names no version is a build from before the field existed, so it
// resolves one step under the floor and can never be inside the window.
export const UNVERSIONED_SYNC_PROTOCOL_VERSION = SYNC_PROTOCOL_MIN_VERSION - 1;

export interface SyncProtocolDecision {
  compatibility: SyncProtocolCompatibility;
  version: number;
  declared: boolean;
}

/**
 * What one exchange's declared version means, from a body field or a header.
 * Anything that is not a version at all reads as too old: the remedy for a
 * caller the server cannot place is the same as for one it has outgrown.
 */
export function resolveSyncProtocolVersion(value: unknown): SyncProtocolDecision {
  if (value === undefined || value === null) {
    return {
      compatibility: syncProtocolCompatibility(UNVERSIONED_SYNC_PROTOCOL_VERSION),
      version: UNVERSIONED_SYNC_PROTOCOL_VERSION,
      declared: false,
    };
  }
  const version = typeof value === 'number' ? value : Number(String(value).trim());
  return { compatibility: syncProtocolCompatibility(version), version, declared: true };
}

/**
 * The sentence a refused caller is given. It names the version it sent and the
 * one this deployment needs, because a client told only "no" retries forever.
 */
export function syncProtocolRefusalMessage(
  decision: SyncProtocolDecision,
  subject: string,
): string {
  const named = decision.declared && Number.isInteger(decision.version);
  const spoken = named
    ? `sync protocol ${decision.version}`
    : 'no sync protocol this server can read';
  return decision.compatibility === 'too_new'
    ? `This version speaks ${spoken} and AGI ${subject} answers ${SYNC_PROTOCOL_VERSION}. Retry once the deployment catches up.`
    : `This version speaks ${spoken}, and AGI ${subject} now needs ${SYNC_PROTOCOL_MIN_VERSION} or newer. Update to continue.`;
}

function rejectDuplicateIds(
  items: ReadonlyArray<{ id: string }>,
  path: string,
  context: z.RefinementCtx,
): void {
  const seen = new Set<string>();
  for (const [index, item] of items.entries()) {
    if (seen.has(item.id)) {
      context.addIssue({
        code: 'custom',
        path: [path, index, 'id'],
        message: `duplicate ${path.slice(0, -1)} id in sync batch`,
      });
    }
    seen.add(item.id);
  }
}

// The two branch pointers below are optional rather than nullable-only, and the
// difference carries meaning a client acts on: absent is an emitter that predates
// threading and cannot hold siblings, while null is a threading emitter reporting
// a conversation that is still linear. Collapsing them would make every delta
// from an old server look like a deliberate root.
//
// They are plain strings, like every other id in these delta schemas, even though
// both columns are uuid. A `parent_id` constrained tighter than the `id` it names
// would reject a delta whose parent is a message this same schema accepts.

export const ConversationWireDeltaSchema = z.object({
  id: z.string(),
  title: z.string(),
  model: z.string().nullable(),
  project_id: z.string().nullable(),
  pinned: z.boolean(),
  starred: z.boolean().optional(),
  archived: z.boolean().optional(),
  active_leaf_message_id: z.string().nullable().optional(),
  /** Resolved live per pull, never snapshotted; push ignores it. Absent from a server without 0464. */
  continued_from: ManagedCloudConversationContinuedFromSchema.nullable().optional(),
  created_at: z.string(),
  updated_at: z.string(),
  deleted_at: z.string().nullable(),
  server_version: ServerVersionSchema,
});
export type ConversationWireDelta = z.infer<typeof ConversationWireDeltaSchema>;

export const MessageWireDeltaSchema = z.object({
  id: z.string(),
  conversation_id: z.string(),
  parent_id: z.string().nullable().optional(),
  role: z.enum(['user', 'assistant', 'system']),
  content: z.string(),
  model: z.string().nullable(),
  provider: z.string().nullable(),
  input_tokens: z.number(),
  output_tokens: z.number(),
  metadata: z.record(z.string(), z.unknown()).nullable(),
  created_at: z.string(),
  updated_at: z.string(),
  deleted_at: z.string().nullable(),
  server_version: ServerVersionSchema,
});
export type MessageWireDelta = z.infer<typeof MessageWireDeltaSchema>;

export const ArtifactWireDeltaSchema = z.object({
  id: z.string(),
  conversation_id: z.string(),
  message_id: z.string().nullable(),
  title: z.string().nullable(),
  artifact_type: z.string(),
  language: z.string().nullable(),
  content: z.string(),
  current_version: z.number(),
  pinned: z.boolean(),
  tags: z.array(z.string()),
  created_at: z.string(),
  updated_at: z.string(),
  deleted_at: z.string().nullable(),
  server_version: ServerVersionSchema,
});
export type ArtifactWireDelta = z.infer<typeof ArtifactWireDeltaSchema>;

export const CHAT_SYNC_PATH = '/api/chat/sync';
export const CHAT_SYNC_CONVERSATIONS_SCOPE = 'conversations';
export const CHAT_SYNC_ARTIFACTS_SCOPE = 'artifacts';

export function chatSyncPullPath(
  since: string,
  scope?: typeof CHAT_SYNC_CONVERSATIONS_SCOPE | typeof CHAT_SYNC_ARTIFACTS_SCOPE,
): string {
  const query = new URLSearchParams({ since, ...(scope ? { scope } : {}) });
  return `${CHAT_SYNC_PATH}?${query.toString()}`;
}

export const ChatSyncPullResponseSchema = z.object({
  conversations: z.array(ConversationWireDeltaSchema),
  messages: z.array(MessageWireDeltaSchema),
  artifacts: z.array(ArtifactWireDeltaSchema),
  cursor: ServerVersionSchema,
  hasMore: z.boolean(),
  workspaceScope: z.string().min(1).optional(),
});
export type ChatSyncPullResponse = z.infer<typeof ChatSyncPullResponseSchema>;

export const ConversationSyncPushItemSchema = z
  .object({
    id: z.string().uuid(),
    title: z.string().max(CONVERSATION_TITLE_MAX_LENGTH).optional(),
    model: z.string().max(200).nullable().optional(),
    projectId: z.string().max(200).nullable().optional(),
    pinned: z.boolean().optional(),
    baseVersion: ServerVersionSchema,
    isDeleted: z.boolean().optional(),
  })
  .refine((item) => item.title !== undefined || Number(item.baseVersion) !== 0, {
    path: ['title'],
    message: 'A conversation created by a push must carry a title.',
  });
export type ConversationSyncPushItem = z.infer<typeof ConversationSyncPushItemSchema>;

export const MessageSyncPushItemSchema = z.object({
  id: z.string().uuid(),
  conversationId: z.string().uuid(),
  role: z.enum(['user', 'assistant', 'system']),
  content: z.string().max(MANAGED_CLOUD_CHAT_MAX_STORED_MESSAGE_LENGTH),
  model: z.string().max(200).nullable().optional(),
  provider: z.string().max(200).nullable().optional(),
  inputTokens: z.number().int().nonnegative().optional(),
  outputTokens: z.number().int().nonnegative().optional(),
  metadata: z.record(z.string(), z.unknown()).nullable().optional(),
  baseVersion: ServerVersionSchema,
  isDeleted: z.boolean().optional(),
});
export type MessageSyncPushItem = z.infer<typeof MessageSyncPushItemSchema>;

export const ArtifactSyncPushItemSchema = z.object({
  id: z.string().uuid(),
  conversationId: z.string().uuid(),
  messageId: z.string().uuid().nullable().optional(),
  title: z.string().max(500).nullable().optional(),
  artifactType: z.string().max(50),
  language: z.string().max(50).nullable().optional(),
  content: z.string().max(2_000_000),
  currentVersion: z.number().int().positive().optional(),
  pinned: z.boolean().optional(),
  tags: z.array(z.string().max(100)).max(50).optional(),
  baseVersion: ServerVersionSchema,
  isDeleted: z.boolean().optional(),
});
export type ArtifactSyncPushItem = z.infer<typeof ArtifactSyncPushItemSchema>;

export const ChatSyncPushRequestSchema = z
  .object({
    protocolVersion: SyncProtocolVersionSchema,
    conversations: z.array(ConversationSyncPushItemSchema).max(500).optional().default([]),
    messages: z.array(MessageSyncPushItemSchema).max(2_000).optional().default([]),
    artifacts: z.array(ArtifactSyncPushItemSchema).max(500).optional().default([]),
  })
  .superRefine(({ conversations, messages, artifacts }, context) => {
    rejectDuplicateIds(conversations, 'conversations', context);
    rejectDuplicateIds(messages, 'messages', context);
    rejectDuplicateIds(artifacts, 'artifacts', context);
  });
export type ChatSyncPushRequest = z.infer<typeof ChatSyncPushRequestSchema>;

export const ConversationSyncConflictSchema = z.object({
  id: z.string(),
  current: ConversationWireDeltaSchema.nullable(),
});
export const MessageSyncConflictSchema = z.object({
  id: z.string(),
  current: MessageWireDeltaSchema.nullable(),
});
export const ArtifactSyncConflictSchema = z.object({
  id: z.string(),
  current: ArtifactWireDeltaSchema.nullable(),
});

export const ChatSyncPushResponseSchema = z.object({
  protocolVersion: SyncProtocolVersionSchema,
  applied: z.object({
    conversations: z.array(AppliedRowSchema),
    messages: z.array(AppliedRowSchema),
    artifacts: z.array(AppliedRowSchema),
  }),
  conflicts: z.object({
    conversations: z.array(ConversationSyncConflictSchema),
    messages: z.array(MessageSyncConflictSchema),
    artifacts: z.array(ArtifactSyncConflictSchema),
  }),
  cursor: ServerVersionSchema,
});
export type ChatSyncPushResponse = z.infer<typeof ChatSyncPushResponseSchema>;

export const MemoryWireDeltaSchema = z.object({
  id: z.string(),
  content: z.string(),
  category: z.string().nullable(),
  source: z.string().nullable(),
  pinned: z.boolean(),
  is_deleted: z.boolean(),
  created_at: z.string(),
  updated_at: z.string(),
  server_version: ServerVersionSchema,
  source_conversation_id: z.string().nullable().optional(),
  source_conversation_title: z.string().nullable().optional(),
  project_id: z.string().nullable().optional(),
  project_name: z.string().nullable().optional(),
});
export type MemoryWireDelta = z.infer<typeof MemoryWireDeltaSchema>;

export const MemorySyncPullResponseSchema = z.object({
  memories: z.array(MemoryWireDeltaSchema),
  cursor: ServerVersionSchema,
  hasMore: z.boolean(),
  memoryEnabled: z.boolean().optional(),
  workspaceScope: z.string().min(1).optional(),
});
export type MemorySyncPullResponse = z.infer<typeof MemorySyncPullResponseSchema>;

export const MemorySyncPushItemSchema = z.object({
  id: z.string().uuid(),
  content: z.string().max(MANAGED_MEMORY_MAX_CONTENT_CHARS),
  category: z.string().max(MANAGED_MEMORY_MAX_CATEGORY_CHARS).nullable().optional(),
  source: z.string().max(50).nullable().optional(),
  pinned: z.boolean().optional(),
  baseVersion: ServerVersionSchema,
  isDeleted: z.boolean().optional(),
});
export type MemorySyncPushItem = z.infer<typeof MemorySyncPushItemSchema>;

export const MemorySyncPushRequestSchema = z
  .object({
    protocolVersion: SyncProtocolVersionSchema,
    memories: z.array(MemorySyncPushItemSchema).max(1_000),
  })
  .superRefine(({ memories }, context) => rejectDuplicateIds(memories, 'memories', context));
export type MemorySyncPushRequest = z.infer<typeof MemorySyncPushRequestSchema>;

export const MemorySyncConflictSchema = z.object({
  id: z.string(),
  current: MemoryWireDeltaSchema.nullable(),
});

export const MemorySyncRejectionSchema = z.object({
  id: z.string(),
  term: z.string().nullable().optional(),
  reason: z.string().optional(),
  message: z.string().optional(),
});
export type MemorySyncRejection = z.infer<typeof MemorySyncRejectionSchema>;

export const MemorySyncPushResponseSchema = z.object({
  protocolVersion: SyncProtocolVersionSchema,
  applied: z.array(AppliedRowSchema),
  conflicts: z.array(MemorySyncConflictSchema),
  rejected: z.array(MemorySyncRejectionSchema).optional(),
  cursor: ServerVersionSchema,
});
export type MemorySyncPushResponse = z.infer<typeof MemorySyncPushResponseSchema>;

export const ProjectWireDeltaSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  instructions: z.string().nullable(),
  color: z.string().nullable(),
  is_archived: z.boolean(),
  metadata: z.record(z.string(), z.unknown()).nullable(),
  created_at: z.string(),
  updated_at: z.string(),
  deleted_at: z.string().nullable(),
  server_version: ServerVersionSchema,
});
export type ProjectWireDelta = z.infer<typeof ProjectWireDeltaSchema>;

export const ProjectsSyncPullResponseSchema = z.object({
  projects: z.array(ProjectWireDeltaSchema),
  cursor: ServerVersionSchema,
  hasMore: z.boolean(),
  workspaceScope: z.string().min(1).optional(),
});
export type ProjectsSyncPullResponse = z.infer<typeof ProjectsSyncPullResponseSchema>;

export const ProjectSyncPushItemSchema = z.object({
  id: z.string().uuid(),
  name: z.string().max(PROJECT_NAME_MAX_LENGTH),
  description: z.string().max(PROJECT_DESCRIPTION_MAX_LENGTH).nullable().optional(),
  instructions: z.string().max(PROJECT_INSTRUCTIONS_MAX_LENGTH).nullable().optional(),
  color: z.string().max(50).nullable().optional(),
  isArchived: z.boolean().optional(),
  metadata: z.record(z.string(), z.unknown()).nullable().optional(),
  /** Read only when the push creates the project; later changes go through the project update route. */
  usesGlobalMemory: z.boolean().optional(),
  baseVersion: ServerVersionSchema,
  deletedAt: z.string().datetime().nullable().optional(),
});
export type ProjectSyncPushItem = z.infer<typeof ProjectSyncPushItemSchema>;

export const ProjectsSyncPushRequestSchema = z
  .object({
    projects: z.array(ProjectSyncPushItemSchema).max(500).optional().default([]),
  })
  .superRefine(({ projects }, context) => {
    const seen = new Set<string>();
    for (const [index, project] of projects.entries()) {
      if (seen.has(project.id)) {
        context.addIssue({
          code: 'custom',
          path: ['projects', index, 'id'],
          message: 'duplicate project id in sync batch',
        });
      }
      seen.add(project.id);
    }
  });
export type ProjectsSyncPushRequest = z.infer<typeof ProjectsSyncPushRequestSchema>;

export const ProjectSyncConflictSchema = z.object({
  id: z.string(),
  current: ProjectWireDeltaSchema.nullable(),
});
export type ProjectSyncConflict = z.infer<typeof ProjectSyncConflictSchema>;

const ProjectAppliedRowSchema = AppliedRowSchema.extend({
  server_version: ServerVersionSchema,
});

export const ProjectsSyncPushResponseSchema = z.object({
  applied: z.array(ProjectAppliedRowSchema),
  conflicts: z.array(ProjectSyncConflictSchema).optional().default([]),
  cursor: ServerVersionSchema,
});
export type ProjectsSyncPushResponse = z.infer<typeof ProjectsSyncPushResponseSchema>;

const CloudSafeSettingsNamespaceSchema = z.record(z.string(), z.unknown());

export const CloudSafeSettingsSchema = z.object({
  appearance: CloudSafeSettingsNamespaceSchema.optional(),
  personalization: CloudSafeSettingsNamespaceSchema.optional(),
  general: CloudSafeSettingsNamespaceSchema.optional(),
  profile: CloudSafeSettingsNamespaceSchema.optional(),
  notifications: CloudSafeSettingsNamespaceSchema.optional(),
  language: CloudSafeSettingsNamespaceSchema.optional(),
  accessibility: CloudSafeSettingsNamespaceSchema.optional(),
  capabilities: CloudSafeSettingsNamespaceSchema.optional(),
  chat: CloudSafeSettingsNamespaceSchema.optional(),
  editor: CloudSafeSettingsNamespaceSchema.optional(),
});
export type CloudSafeSettings = z.infer<typeof CloudSafeSettingsSchema>;

/** @deprecated Prefer the boundary-neutral ServerVersionSchema. */
export const SettingsServerVersionSchema = ServerVersionSchema;

export const SettingsSyncPullResponseSchema = z.object({
  settings: CloudSafeSettingsSchema,
  cursor: SettingsServerVersionSchema,
  hasMore: z.boolean(),
});
export type SettingsSyncPullResponse = z.infer<typeof SettingsSyncPullResponseSchema>;

export const SettingsSyncPushRequestSchema = z.object({
  settings: CloudSafeSettingsSchema,
  baseVersion: SettingsServerVersionSchema,
});
export type SettingsSyncPushRequest = z.infer<typeof SettingsSyncPushRequestSchema>;

export const SettingsSyncPushResponseSchema = z.object({
  applied: z.boolean(),
  cursor: SettingsServerVersionSchema,
});
export type SettingsSyncPushResponse = z.infer<typeof SettingsSyncPushResponseSchema>;
