import {
  AGI_WORK_MODE,
  CLOUD_WORK_MODE_AUTO,
  CLOUD_WORK_MODE_REQUESTS,
  isEffort,
  type Effort,
} from '@agiworkforce/types';
import { CouncilConfigSchema, CouncilSpendLimitSchema } from '@agiworkforce/cloud-contracts';
import { z } from 'zod';

import type { ComposerSendMeta } from '@/features/chat/components/Composer/ChatComposerNew';
import { NEW_CHAT_PATH } from '@features/chat/lib/new-chat-entry';
import { CHAT_OUTPUT_FORMATS } from '@/lib/chat-output-format';
import { useModelStore } from '@shared/stores/model-store';

export const PROJECT_CHAT_HANDOFF_KEY = 'agi.project.pendingHandoff.v1';
export const PROJECT_CHAT_HANDOFF_PARAM = 'handoff';
export const PROJECT_CHAT_HANDOFF_SETTLE_MS = 8_000;
// Must outlast the navigation plus the settle wait; past it a handoff is a draft
// to give back, never a turn to send.
export const PROJECT_CHAT_HANDOFF_MAX_AGE_MS = 60_000;

type ProjectChatHandoffStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

const ProjectChatHandoffSchema = z.object({
  id: z.string().min(1).max(200),
  createdAt: z.number().int().nonnegative(),
  userMessageId: z.string().uuid(),
  assistantMessageId: z.string().uuid(),
  content: z.string().trim().min(1).max(100_000),
  projectId: z.string().min(1).max(200),
  attachmentCount: z.number().int().min(0).max(20),
  skillId: z.string().min(1).max(200).optional(),
  modelId: z.string().min(1).max(200).optional(),
  meta: z.object({
    // A handoff an older page stored may still carry the retired choice of a task.
    workMode: z
      .enum(CLOUD_WORK_MODE_REQUESTS)
      .transform((mode) => (mode === AGI_WORK_MODE ? CLOUD_WORK_MODE_AUTO : mode)),
    projectId: z.string().min(1).max(200).nullable(),
    webSearchEnabled: z.boolean().optional(),
    thinkingEnabled: z.boolean().optional(),
    thinkingEffort: z.custom<Effort>(isEffort).optional(),
    codeExecutionEnabled: z.boolean().optional(),
    officeCreationEnabled: z.boolean().optional(),
    officeOutputFormat: z.enum(CHAT_OUTPUT_FORMATS).optional(),
    researchEnabled: z.boolean().optional(),
    council: z
      .object({
        config: CouncilConfigSchema.nullable(),
        limit: CouncilSpendLimitSchema.optional(),
      })
      .optional(),
    searchRequested: z.boolean().optional(),
    styleInstruction: z.string().max(10_000).optional(),
    artifactInstruction: z.string().max(10_000).optional(),
    attachmentRefusalNote: z.string().max(10_000).optional(),
    skillName: z.string().min(1).max(200).optional(),
    agiWorkGoal: z
      .object({
        goal: z.string().min(1).max(100_000),
        constraints: z.string().max(20_000).optional(),
        deliverable: z.string().max(20_000).optional(),
      })
      .optional(),
    disabledConnectorIds: z.array(z.string().min(1).max(200)).max(200).optional(),
    connectorToolsEnabled: z.boolean().optional(),
    memoryEnabled: z.boolean().optional(),
    modelOverrideId: z.string().min(1).max(200).optional(),
    queuedFollowUp: z.boolean().optional(),
    mcpContext: z
      .object({
        prompt: z
          .object({
            connectorId: z.string(),
            name: z.string(),
            arguments: z.record(z.string(), z.string()).optional(),
          })
          .optional(),
        resources: z
          .array(
            z.object({
              connectorId: z.string(),
              uri: z.string(),
              name: z.string().optional(),
            }),
          )
          .optional(),
      })
      .optional(),
  }),
});

type StoredProjectChatHandoff = z.infer<typeof ProjectChatHandoffSchema>;
type StoredHandoffMeta = StoredProjectChatHandoff['meta'];

type ExactKeys<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;

/**
 * Every composer field has somewhere to go in the handoff.
 *
 * This schema is a hand-written copy of `ComposerSendMeta`, and it was
 * `.strict()`. Two fields were later added to the composer,
 * `disabledConnectorIds` and `memoryEnabled`, and `memoryEnabled` is always
 * present because it is a boolean read from the store rather than an optional
 * flag. Strict parsing therefore threw `unrecognized_keys` on every single
 * send, and the caller turned that into "Could not open the project chat. Your
 * draft is still here." Starting a conversation from inside a project, which is
 * what a project is for, failed 100% of the time on every project and every
 * plan.
 *
 * The unit tests stayed green throughout, because their `meta` fixture was
 * also hand-written and also missing the two fields. So the guard is a type,
 * not another test case: adding a field to `ComposerSendMeta` without adding it
 * here fails the build.
 *
 * `.strict()` is gone as well. Unknown keys are now stripped, which is Zod's
 * default. The value being validated here is an object this module built one
 * line earlier out of our own composer state, so rejecting it outright cannot
 * protect anyone; every field is still individually validated, which is where
 * the real protection was. On read the payload is untrusted, and a failed
 * `safeParse` already clears storage and returns null.
 */
export const HANDOFF_CARRIES_EVERY_COMPOSER_FIELD: ExactKeys<
  keyof StoredHandoffMeta,
  keyof ComposerSendMeta
> = true;

export interface ProjectChatHandoff extends StoredProjectChatHandoff {
  attachments?: File[];
  attachmentsUnavailable: boolean;
  sendable: boolean;
}

const pendingAttachments = new Map<string, File[]>();
const acknowledgedHandoffIds = new Set<string>();
const handoffPages = new Map<string, object>();

function createHandoffId(): string {
  return globalThis.crypto?.randomUUID?.() ?? `project-handoff-${Date.now()}`;
}

export function projectChatHandoffHref(projectId: string, handoffId: string): string {
  const params = new URLSearchParams({ projectId, [PROJECT_CHAT_HANDOFF_PARAM]: handoffId });
  return `${NEW_CHAT_PATH}?${params.toString()}`;
}

export function saveProjectChatHandoff(
  storage: ProjectChatHandoffStorage,
  input: {
    content: string;
    projectId: string;
    attachments?: File[];
    skillId?: string;
    modelId?: string;
    meta: ComposerSendMeta;
  },
): string {
  const id = createHandoffId();
  const stored = ProjectChatHandoffSchema.parse({
    id,
    createdAt: Date.now(),
    userMessageId: crypto.randomUUID(),
    assistantMessageId: crypto.randomUUID(),
    content: input.content,
    projectId: input.projectId,
    attachmentCount: input.attachments?.length ?? 0,
    skillId: input.skillId,
    modelId: input.modelId ?? (useModelStore.getState().selectedModelId || undefined),
    meta: { ...input.meta, projectId: input.projectId },
  });
  if (input.attachments?.length) pendingAttachments.set(id, [...input.attachments]);
  try {
    storage.setItem(PROJECT_CHAT_HANDOFF_KEY, JSON.stringify(stored));
  } catch (error) {
    pendingAttachments.delete(id);
    throw error;
  }
  return id;
}

export function readProjectChatHandoff(
  storage: ProjectChatHandoffStorage,
  expectedProjectId: string | null,
  handedOffId: string | null,
): ProjectChatHandoff | null {
  if (!expectedProjectId) return null;
  const raw = storage.getItem(PROJECT_CHAT_HANDOFF_KEY);
  if (!raw) return null;
  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(raw);
  } catch {
    storage.removeItem(PROJECT_CHAT_HANDOFF_KEY);
    return null;
  }
  const parsed = ProjectChatHandoffSchema.safeParse(parsedJson);
  if (!parsed.success || parsed.data.projectId !== expectedProjectId) {
    if (parsed.success) pendingAttachments.delete(parsed.data.id);
    storage.removeItem(PROJECT_CHAT_HANDOFF_KEY);
    return null;
  }
  if (acknowledgedHandoffIds.has(parsed.data.id)) return null;
  const attachments = pendingAttachments.get(parsed.data.id);
  return {
    ...parsed.data,
    ...(attachments ? { attachments: [...attachments] } : {}),
    attachmentsUnavailable: parsed.data.attachmentCount > 0 && !attachments,
    sendable:
      parsed.data.id === handedOffId &&
      Date.now() - parsed.data.createdAt <= PROJECT_CHAT_HANDOFF_MAX_AGE_MS,
  };
}

export function claimProjectChatHandoff(handoffId: string, page: object): boolean {
  const claimedBy = handoffPages.get(handoffId);
  if (claimedBy === undefined) handoffPages.set(handoffId, page);
  return claimedBy === undefined || claimedBy === page;
}

export function acknowledgeProjectChatHandoff(
  storage: ProjectChatHandoffStorage,
  handoffId: string,
): void {
  acknowledgedHandoffIds.add(handoffId);
  handoffPages.delete(handoffId);
  let raw: string | null = null;
  try {
    raw = storage.getItem(PROJECT_CHAT_HANDOFF_KEY);
  } catch {
    pendingAttachments.delete(handoffId);
    return;
  }
  if (raw) {
    try {
      const parsed = ProjectChatHandoffSchema.safeParse(JSON.parse(raw));
      if (parsed.success && parsed.data.id !== handoffId) return;
    } catch {
      // Malformed storage is safe to remove below.
    }
  }
  try {
    storage.removeItem(PROJECT_CHAT_HANDOFF_KEY);
  } catch {
    // The in-memory tombstone and stable operation IDs keep this fail-safe.
  }
  pendingAttachments.delete(handoffId);
}
