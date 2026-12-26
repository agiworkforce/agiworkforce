import {
  ManagedCloudProjectKnowledgeReindexResponseSchema,
  createManagedCloudProjectKnowledgeClient,
  managedCloudProjectKnowledgeReindexPath,
  type ManagedCloudProjectKnowledgeFile,
} from '@agiworkforce/cloud-contracts';
import type { ProjectKnowledgeIndexState } from '@agiworkforce/types';
import { getCsrfToken } from '@/lib/client/csrf';

interface UploadProjectKnowledgeFileInput {
  projectId: string;
  file: File;
  onProgress?: (progress: number) => void;
  onNotice?: (notice: string) => void;
  /** The source this file was made from, or null when none should hold its name. */
  replacesFileId?: string | null;
}

function createWebProjectKnowledgeClient() {
  return createManagedCloudProjectKnowledgeClient({
    sourceSurface: 'web',
    decorateMutationHeaders: async (headers) => {
      headers.set('x-csrf-token', await getCsrfToken());
      return Object.fromEntries(headers.entries());
    },
  });
}

export async function listProjectKnowledgeFiles(
  projectId: string,
): Promise<ManagedCloudProjectKnowledgeFile[]> {
  return createWebProjectKnowledgeClient().list(projectId);
}

export async function removeProjectKnowledgeFile(projectId: string, fileId: string): Promise<void> {
  return createWebProjectKnowledgeClient().remove(projectId, fileId);
}

export async function reindexProjectKnowledgeFile(
  projectId: string,
  fileId: string,
): Promise<ProjectKnowledgeIndexState | null> {
  const response = await fetch(managedCloudProjectKnowledgeReindexPath(projectId, fileId), {
    method: 'POST',
    headers: { 'x-csrf-token': await getCsrfToken() },
    credentials: 'include',
  });
  if (!response.ok) throw new Error(`Reindex failed (${response.status})`);
  return ManagedCloudProjectKnowledgeReindexResponseSchema.parse(await response.json()).indexing;
}

export async function uploadProjectKnowledgeFile({
  projectId,
  file,
  onProgress,
  onNotice,
  replacesFileId,
}: UploadProjectKnowledgeFileInput): Promise<ManagedCloudProjectKnowledgeFile> {
  const client = createWebProjectKnowledgeClient();
  onProgress?.(0);
  const registered = await client.upload(projectId, file, {
    onNotice,
    ...(replacesFileId === undefined ? {} : { replacesFileId }),
  });
  onProgress?.(100);
  return registered;
}
