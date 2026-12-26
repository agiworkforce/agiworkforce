import projectContract from './project-contract.json' with { type: 'json' };
import { z } from 'zod';
import type { ProjectKnowledgeFile } from '@agiworkforce/types';

export const MANAGED_CLOUD_PROJECT_KNOWLEDGE_PRESIGN_PATH = '/api/uploads/presign';

export function managedCloudProjectKnowledgePath(projectId: string): string {
  return `${projectContract.path}/${encodeURIComponent(projectId)}/${projectContract.knowledgeFilesSegment}`;
}

export function managedCloudProjectKnowledgeFilePath(projectId: string, fileId: string): string {
  return `${managedCloudProjectKnowledgePath(projectId)}/${encodeURIComponent(fileId)}`;
}

export function managedCloudProjectKnowledgeOriginsPath(projectId: string): string {
  return `${managedCloudProjectKnowledgePath(projectId)}/origins`;
}

export function managedCloudProjectKnowledgeRefreshPath(projectId: string, fileId: string): string {
  return `${managedCloudProjectKnowledgeFilePath(projectId, fileId)}/refresh`;
}

export function managedCloudProjectKnowledgeReindexPath(projectId: string, fileId: string): string {
  return `${managedCloudProjectKnowledgeFilePath(projectId, fileId)}/reindex`;
}

export function managedCloudProjectKnowledgeTextPath(projectId: string, fileId: string): string {
  return `${managedCloudProjectKnowledgeFilePath(projectId, fileId)}/text`;
}

export const KNOWLEDGE_INDEX_IN_PROGRESS_STATUSES = ['pending', 'indexing', 'stale'] as const;

const IN_PROGRESS_STATUSES: ReadonlySet<string> = new Set(KNOWLEDGE_INDEX_IN_PROGRESS_STATUSES);

export function isKnowledgeIndexInProgress(
  indexing: { status: string } | null | undefined,
): boolean {
  return indexing ? IN_PROGRESS_STATUSES.has(indexing.status) : false;
}

export const ManagedCloudProjectKnowledgeFileIdSchema = z.string().uuid();

/** Where a source added from a connected service came from, and whether it can be pulled again. */
export interface ManagedCloudProjectKnowledgeOrigin {
  fileId: string;
  provider: string;
  uri: string;
  refreshable: boolean;
  checkedAt: string;
}

export interface ManagedCloudProjectKnowledgeOriginsResponse {
  origins: ManagedCloudProjectKnowledgeOrigin[];
}

export type ManagedCloudProjectKnowledgeRefreshResponse =
  { status: 'unchanged' } | { status: 'refreshed'; file: ProjectKnowledgeFile; notice?: string };

export const PROJECT_KNOWLEDGE_UPLOAD_PROTOCOL_VERSION = 2;

export const GOOGLE_DRIVE_KNOWLEDGE_IMPORT_MAX_FILES = 10;

export const GoogleDriveKnowledgeImportRequestSchema = z
  .object({
    fileIds: z
      .array(
        z
          .string()
          .trim()
          .regex(/^[A-Za-z0-9_-]{10,200}$/),
      )
      .min(1)
      .max(GOOGLE_DRIVE_KNOWLEDGE_IMPORT_MAX_FILES),
  })
  .strict();
export type GoogleDriveKnowledgeImportRequest = z.infer<
  typeof GoogleDriveKnowledgeImportRequestSchema
>;

/**
 * `checksumSha256` is what the upload is authorized against, not metadata. The
 * server binds it into the upload authorization and refuses any body that
 * hashes to something else, so the bytes it inspected at registration are the
 * only bytes that key can ever hold. A request without it is refused: version 1
 * authorized a key rather than its content, which let a registered object be
 * rewritten after it passed inspection.
 */
export const ManagedCloudProjectKnowledgePresignRequestSchema = z.object({
  kind: z.literal('knowledge-file'),
  uploadProtocolVersion: z.literal(PROJECT_KNOWLEDGE_UPLOAD_PROTOCOL_VERSION),
  projectId: z.string().min(1).max(200),
  fileName: z.string().min(1).max(255),
  mimeType: z.string().min(1).max(255),
  byteCount: z.number().int().positive(),
  checksumSha256: z.string().regex(/^[a-f0-9]{64}$/i),
});

export const ManagedCloudProjectKnowledgePresignResponseSchema = z.object({
  uploadUrl: z.string().url(),
  uploadMethod: z.literal('PUT'),
  uploadHeaders: z.record(z.string(), z.string()),
  storageKey: z.string().min(1),
  publicUrl: z.string().url().optional(),
});

export const ManagedCloudProjectKnowledgeIndexStateSchema = z.object({
  status: z.enum(['pending', 'indexing', 'indexed', 'stale', 'failed']),
  chunkCount: z.number().int().nonnegative(),
  semantic: z.boolean(),
  attempts: z.number().int().nonnegative(),
  error: z.string().nullable(),
  indexedAt: z.string().nullable(),
});

export const ManagedCloudProjectKnowledgeFileSchema = z.object({
  id: z.string().min(1),
  projectId: z.string().min(1),
  fileName: z.string().min(1),
  mimeType: z.string().min(1),
  byteCount: z.number().int().positive(),
  checksumSha256: z.string().regex(/^[a-f0-9]{64}$/i),
  summary: z.string().nullable().optional(),
  sourceSurface: z.enum(['web', 'desktop', 'mobile', 'cli']),
  addedByUserId: z.string().nullable(),
  addedAt: z.string().min(1),
  retentionExpiresAt: z.string().nullable().optional(),
  deletedAt: z.string().nullable().optional(),
  storageUri: z.string().min(1),
  textPreviewKind: z.enum(['text', 'table', 'office']).nullable().optional(),
  indexing: ManagedCloudProjectKnowledgeIndexStateSchema.nullable().optional(),
});

export const ManagedCloudProjectKnowledgeReindexResponseSchema = z.object({
  indexing: ManagedCloudProjectKnowledgeIndexStateSchema.nullable(),
  dispatched: z.boolean().optional(),
});
export type ManagedCloudProjectKnowledgeReindexResponse = z.input<
  typeof ManagedCloudProjectKnowledgeReindexResponseSchema
>;

export const ManagedCloudProjectKnowledgeListResponseSchema = z.object({
  files: z.array(ManagedCloudProjectKnowledgeFileSchema),
});

export const ManagedCloudProjectKnowledgeRegisterRequestSchema = z.object({
  fileName: z.string().min(1).max(255),
  mimeType: z.string().min(1).max(255),
  byteCount: z.number().int().positive(),
  checksumSha256: z.string().regex(/^[a-f0-9]{64}$/i),
  sourceSurface: z.enum(['web', 'desktop', 'mobile', 'cli']),
  storageUri: z.string().min(1),
  /**
   * The live source this one was made from, or null when none should hold its
   * name: the server refuses with 409 when that is no longer so. Absent, a
   * source of the same name is replaced and the answer's notice says it.
   */
  replacesFileId: z.string().uuid().nullable().optional(),
});
export type ManagedCloudProjectKnowledgeRegisterRequest = z.infer<
  typeof ManagedCloudProjectKnowledgeRegisterRequestSchema
>;

export const ManagedCloudProjectKnowledgeRegisterResponseSchema = z.object({
  file: ManagedCloudProjectKnowledgeFileSchema,
  notice: z.string().min(1).optional(),
});

export const ManagedCloudProjectKnowledgeDeleteResponseSchema = z.object({
  success: z.literal(true),
});

export type ManagedCloudProjectKnowledgeFile = z.infer<
  typeof ManagedCloudProjectKnowledgeFileSchema
>;
