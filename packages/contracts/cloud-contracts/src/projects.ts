import { z } from 'zod';
import { SYNCED_APP_SURFACES, type ResourceRole } from '@agiworkforce/types';
import projectContract from './project-contract.json' with { type: 'json' };

export const MANAGED_CLOUD_PROJECTS_PATH = projectContract.path;
export const MANAGED_CLOUD_PROJECT_DEFAULT_PAGE_SIZE = projectContract.listDefaultPageSize;
export const MANAGED_CLOUD_PROJECT_MAX_PAGE_SIZE = projectContract.listMaxPageSize;
export const MANAGED_CLOUD_PROJECT_MAX_OFFSET = projectContract.listMaxOffset;
export const MANAGED_CLOUD_PROJECTS_SYNC_PATH = '/api/projects/sync';

const ProjectAccentColorSchema = z.enum(['emerald', 'sky', 'amber', 'rose', 'violet', 'zinc']);
const ProjectImportSourceSchema = z.enum(['claude', 'openai', 'manual']);
const PrivacyModeSchema = z.literal('managed');
const ProviderModeSchema = z.enum(['ManagedGateway', 'ManagedNative']);
const SourceSurfaceSchema = z.enum(SYNCED_APP_SURFACES);

export const PROJECT_CHAT_DEFAULT_SKILL_MAX_LENGTH = 128;

/** Composer tools a new chat in the project starts with; absent keys leave the composer's own default. */
export const ProjectChatDefaultsSchema = z
  .object({
    codeExecution: z.boolean().optional(),
    research: z.boolean().optional(),
    skillName: z
      .string()
      .trim()
      .min(1)
      .max(PROJECT_CHAT_DEFAULT_SKILL_MAX_LENGTH)
      .nullable()
      .optional(),
  })
  .strict();
export type ProjectChatDefaults = z.infer<typeof ProjectChatDefaultsSchema>;

export const ManagedCloudProjectSchema = z.object({
  id: z.string().min(1),
  ownerUserId: z.string().min(1),
  serverVersion: z.string().regex(/^\d+$/).optional(),
  organizationId: z.string().nullable().optional(),
  name: z.string(),
  description: z.string().nullable().optional(),
  instructions: z.string().nullable().optional(),
  color: z.string().nullable().optional(),
  isArchived: z.boolean().optional(),
  usesGlobalMemory: z.boolean().optional(),
  usesAccountInstructions: z.boolean().optional(),
  usesAccountStyle: z.boolean().optional(),
  metadata: z.record(z.string(), z.unknown()).nullable().optional(),
  defaultPrivacyMode: PrivacyModeSchema,
  defaultProviderMode: ProviderModeSchema,
  allowedSurfaces: z.array(SourceSurfaceSchema),
  defaultModelId: z.string().nullable().optional(),
  chatDefaults: ProjectChatDefaultsSchema.optional(),
  knowledgeFileCount: z.number().int().nonnegative().nullable().optional(),
  conversationCount: z.number().int().nonnegative().nullable().optional(),
  memberCount: z.number().int().nonnegative().nullable().optional(),
  lastUsedAt: z.string().nullable().optional(),
  iconEmoji: z.string().nullable().optional(),
  accentColor: ProjectAccentColorSchema.nullable().optional(),
  importedFrom: ProjectImportSourceSchema.nullable().optional(),
  isOrgShared: z.boolean().optional(),
  sharedAccess: z.enum(['read', 'write']).nullable().optional(),
  space: z.enum(['health']).nullable().optional(),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
});
export type ManagedCloudProject = z.infer<typeof ManagedCloudProjectSchema>;

export type ManagedCloudProjectAccess = Exclude<ResourceRole, 'commenter'>;

/**
 * What the caller may do with a project. The routes set `isOrgShared` only for
 * a project shared with the caller, never for one the caller owns, so an owner
 * reads as not shared even after sharing the project out. An editor changes
 * the name, instructions, appearance and sources; pinning, archiving, copying
 * and deleting stay with the owner.
 */
export function managedCloudProjectAccess(project: {
  isOrgShared?: boolean | null;
  sharedAccess?: 'read' | 'write' | null;
}): ManagedCloudProjectAccess {
  if (project.isOrgShared !== true) return 'owner';
  return project.sharedAccess === 'write' ? 'editor' : 'viewer';
}

export const ManagedCloudProjectListQuerySchema = z.object({
  cursor: z.string().min(1).optional(),
  limit: z.number().int().min(1).max(projectContract.listMaxPageSize).optional(),
  offset: z.number().int().min(0).max(projectContract.listMaxOffset).optional(),
});
export type ManagedCloudProjectListQuery = z.infer<typeof ManagedCloudProjectListQuerySchema>;

export const ManagedCloudProjectListResponseSchema = z.object({
  projects: z.array(ManagedCloudProjectSchema),
  hasMore: z.boolean().optional(),
  nextCursor: z.string().nullable().optional(),
});

export const PROJECT_NAME_MAX_LENGTH = projectContract.nameMaxLength;
export const PROJECT_DESCRIPTION_MAX_LENGTH = projectContract.descriptionMaxLength;
export const PROJECT_INSTRUCTIONS_MAX_LENGTH = projectContract.instructionsMaxLength;

const ManagedCloudProjectWriteFields = {
  description: z.string().max(PROJECT_DESCRIPTION_MAX_LENGTH).nullable().optional(),
  instructions: z.string().max(PROJECT_INSTRUCTIONS_MAX_LENGTH).nullable().optional(),
  color: z.string().optional(),
  iconEmoji: z.string().max(16).nullable().optional(),
  accentColor: ProjectAccentColorSchema.nullable().optional(),
  defaultPrivacyMode: PrivacyModeSchema.optional(),
  defaultProviderMode: ProviderModeSchema.optional(),
  allowedSurfaces: z.array(SourceSurfaceSchema).optional(),
  defaultModelId: z.string().nullable().optional(),
  chatDefaults: ProjectChatDefaultsSchema.optional(),
  importedFrom: ProjectImportSourceSchema.nullable().optional(),
  conversationIds: z.array(z.string().min(1).max(200)).max(500).optional(),
};

export const ManagedCloudProjectCreateRequestSchema = z.object({
  name: z.string().trim().min(1).max(PROJECT_NAME_MAX_LENGTH),
  ...ManagedCloudProjectWriteFields,
});
export type ManagedCloudProjectCreateRequest = z.infer<
  typeof ManagedCloudProjectCreateRequestSchema
>;

export const ManagedCloudProjectUpdateRequestSchema = z.object({
  name: z.string().trim().min(1).max(PROJECT_NAME_MAX_LENGTH).optional(),
  isArchived: z.boolean().optional(),
  starred: z.boolean().optional(),
  /** False confines this project's chats to its own memories. */
  usesGlobalMemory: z.boolean().optional(),
  usesAccountInstructions: z.boolean().optional(),
  usesAccountStyle: z.boolean().optional(),
  ...ManagedCloudProjectWriteFields,
});
export type ManagedCloudProjectUpdateRequest = z.infer<
  typeof ManagedCloudProjectUpdateRequestSchema
>;

export const ManagedCloudProjectResponseSchema = z.object({
  project: ManagedCloudProjectSchema,
});

export const ManagedCloudProjectDuplicateResponseSchema = z.object({
  project: ManagedCloudProjectSchema,
  copiedKnowledgeFiles: z.number().int().nonnegative(),
});
export type ManagedCloudProjectDuplicateResponse = z.infer<
  typeof ManagedCloudProjectDuplicateResponseSchema
>;

export const ManagedCloudProjectDeleteResponseSchema = z.object({ success: z.literal(true) });

export function managedCloudProjectPath(projectId: string): string {
  return `${MANAGED_CLOUD_PROJECTS_PATH}/${encodeURIComponent(projectId)}`;
}

export function managedCloudProjectDuplicatePath(projectId: string): string {
  return `${managedCloudProjectPath(projectId)}/duplicate`;
}
