import {
  isLibraryManagedItem,
  LIBRARY_DEFAULT_PAGE_SIZE,
  LIBRARY_DEFAULT_SORT,
  LibraryListResponseSchema,
  LibraryMediaDeleteResponseSchema,
  MANAGED_CLOUD_CHAT_ATTACHMENT_FROM_LIBRARY_PATH,
  MediaJobListResponseSchema,
  type LibraryItem,
  type LibraryItemProject,
  type LibraryItemSource,
  type LibraryKind,
  type LibraryOrigin,
  type LibrarySort,
  type MediaJobEntry,
} from '@agiworkforce/cloud-contracts';
import { getModelMetadataById } from '@agiworkforce/types';
import { api } from '@/services/api';
import { getShortDisplayName, UNKNOWN_MODEL_LABEL } from '@/src/features/model-picker/service';

export type LibraryAssetKind = 'image' | 'video' | 'document';

export interface LibraryAsset {
  id: string;
  kind: LibraryAssetKind;
  fileName: string;
  mimeType: string;
  uri: string;
  thumbnailUri?: string;
  byteCount: number | null;
  prompt: string | null;
  createdAt: string;
  sourceLabel: string;
  eraseAfter: string | null;
  model: string | null;
  conversationId: string | null;
  /** False for a project source, which its project removes; absent for a Library
   *  file, including every row of a page cached before project sources were listed. */
  managedInLibrary?: boolean;
  /** The project a project source belongs to. */
  project?: LibraryItemProject;
}

/** Whether the Library deletes, restores and attaches this file by its id. */
export function isLibraryManagedAsset(asset: Pick<LibraryAsset, 'managedInLibrary'>): boolean {
  return asset.managedInLibrary !== false;
}

export interface LibraryPage {
  assets: LibraryAsset[];
  hasMore: boolean;
  nextOffset: number | null;
  storageUsedBytes?: number;
  storageLimitBytes?: number;
  storageDocumentsBytes?: number;
  storageImagesBytes?: number;
  downloadUsedBytes?: number;
  downloadLimitBytes?: number;
}

export interface LibraryScope {
  origin?: LibraryOrigin;
  kind?: LibraryKind;
  deleted?: boolean;
  /** Which stores to list. Absent asks for Library files only, which is what a
   *  picker that attaches by id can use. */
  sources?: readonly LibraryItemSource[];
}

export const LIBRARY_PAGE_SIZE = LIBRARY_DEFAULT_PAGE_SIZE;

export function libraryAssetKind(item: LibraryItem): LibraryAssetKind {
  const mimeType = item.mime_type.toLowerCase();
  if (item.kind === 'image' || mimeType.startsWith('image/')) return 'image';
  if (item.kind === 'video' || mimeType.startsWith('video/')) return 'video';
  return 'document';
}

function librarySourceLabel(item: LibraryItem): string {
  const projectName = item.project?.name.trim();
  if (!isLibraryManagedItem(item) && projectName) return projectName;
  if (item.model) {
    const pickerName = getShortDisplayName(item.model);
    if (pickerName !== UNKNOWN_MODEL_LABEL) return pickerName;
    const catalogName = getModelMetadataById(item.model)?.name;
    if (catalogName) return catalogName;
  }
  return item.origin === 'uploaded' ? 'Upload' : 'Generated';
}

export function mapLibraryItem(item: LibraryItem): LibraryAsset {
  return {
    id: item.id,
    kind: libraryAssetKind(item),
    fileName: item.file_name,
    mimeType: item.mime_type,
    uri: item.uri,
    ...(item.thumbnail_uri ? { thumbnailUri: item.thumbnail_uri } : {}),
    byteCount: item.byte_count,
    prompt: item.prompt,
    createdAt: item.created_at,
    sourceLabel: librarySourceLabel(item),
    eraseAfter: item.erase_after ?? null,
    model: item.model ?? null,
    conversationId: item.conversation_id ?? null,
    ...(isLibraryManagedItem(item) ? {} : { managedInLibrary: false }),
    ...(item.project ? { project: item.project } : {}),
  };
}

export function libraryListPath(
  input: {
    offset?: number;
    limit?: number;
    search?: string;
    sort?: LibrarySort;
  } & Omit<LibraryScope, 'kind'> & { kind?: LibraryKind | readonly LibraryKind[] },
): string {
  const params = new URLSearchParams();
  if (input.search?.trim()) params.set('q', input.search.trim());
  if (input.origin) params.set('origin', input.origin);
  if (input.kind)
    params.set('kind', typeof input.kind === 'string' ? input.kind : input.kind.join(','));
  if (input.deleted) params.set('deleted', 'true');
  if (input.sources?.length) params.set('source', input.sources.join(','));
  params.set('limit', String(input.limit ?? LIBRARY_PAGE_SIZE));
  params.set('offset', String(input.offset ?? 0));
  params.set('sort', input.sort ?? LIBRARY_DEFAULT_SORT);
  return `/api/library?${params.toString()}`;
}

/**
 * Tells the server a draft here uses this file, so a draft on another device that stored it can no
 * longer discard it. The file is attached whatever the answer: one the server does not take this
 * way, such as a generated file, is never a draft's copy, and sending the file holds it again.
 */
export function holdLibraryFileForChat(assetId: string): void {
  void api
    .post<unknown>(MANAGED_CLOUD_CHAT_ATTACHMENT_FROM_LIBRARY_PATH, { assetId })
    .catch(() => undefined);
}

export async function fetchLibraryPage(
  input: {
    offset?: number;
    limit?: number;
    search?: string;
    sort?: LibrarySort;
  } & Omit<LibraryScope, 'kind'> & { kind?: LibraryKind | readonly LibraryKind[] },
): Promise<LibraryPage> {
  const body = await api.get<unknown>(libraryListPath(input));
  const parsed = LibraryListResponseSchema.safeParse(body);
  if (!parsed.success) throw new Error('The Library returned an unreadable response.');
  if (
    parsed.data.has_more &&
    (parsed.data.next_offset === null || parsed.data.next_offset <= (input.offset ?? 0))
  )
    throw new Error('The Library returned an unreadable response.');
  return {
    assets: parsed.data.items.map(mapLibraryItem),
    hasMore: parsed.data.has_more,
    nextOffset: parsed.data.next_offset,
    ...(parsed.data.storage_used_bytes === undefined
      ? {}
      : { storageUsedBytes: parsed.data.storage_used_bytes }),
    ...(parsed.data.storage_limit_bytes === undefined
      ? {}
      : { storageLimitBytes: parsed.data.storage_limit_bytes }),
    ...(parsed.data.storage_documents_bytes === undefined
      ? {}
      : { storageDocumentsBytes: parsed.data.storage_documents_bytes }),
    ...(parsed.data.storage_images_bytes === undefined
      ? {}
      : { storageImagesBytes: parsed.data.storage_images_bytes }),
    ...(parsed.data.download_used_bytes === undefined ||
    parsed.data.download_limit_bytes === undefined
      ? {}
      : {
          downloadUsedBytes: parsed.data.download_used_bytes,
          downloadLimitBytes: parsed.data.download_limit_bytes,
        }),
  };
}

export async function deleteLibraryAsset(id: string): Promise<void> {
  const response = LibraryMediaDeleteResponseSchema.safeParse(
    await api.delete<unknown>(`/api/media?id=${encodeURIComponent(id)}`),
  );
  if (!response.success || !response.data.success)
    throw new Error('The file could not be deleted. Try again.');
}

export async function restoreLibraryAsset(id: string): Promise<void> {
  const response = LibraryMediaDeleteResponseSchema.safeParse(
    await api.post<unknown>(`/api/media?id=${encodeURIComponent(id)}`, {}),
  );
  if (!response.success || !response.data.success)
    throw new Error('The file could not be restored. Try again.');
}

export async function permanentlyDeleteLibraryAsset(id: string): Promise<void> {
  const response = LibraryMediaDeleteResponseSchema.safeParse(
    await api.delete<unknown>(`/api/media?id=${encodeURIComponent(id)}&permanent=true`),
  );
  if (!response.success || !response.data.success)
    throw new Error('The file could not be deleted. Try again.');
}

export async function listMediaJobs(signal?: AbortSignal): Promise<MediaJobEntry[]> {
  const parsed = MediaJobListResponseSchema.safeParse(
    await api.get<unknown>('/api/media/jobs', signal ? { signal } : undefined),
  );
  if (!parsed.success) throw new Error('Your generations could not be loaded.');
  return parsed.data.jobs;
}

export async function cancelMediaJob(job: MediaJobEntry): Promise<void> {
  if (job.kind === 'video') await api.post('/api/media/video/cancel', { task_id: job.id });
  else await api.post('/api/media/image/cancel', { job_id: job.id });
}

export async function retryMediaJob(job: MediaJobEntry): Promise<void> {
  await api.post('/api/media/image/retry', { job_id: job.id });
}
