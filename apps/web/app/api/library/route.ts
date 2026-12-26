import 'server-only';

import { z } from 'zod';
import { NextRequest, NextResponse } from 'next/server';
import {
  LibraryListQuerySchema,
  type LibraryItem,
  type LibraryListResponse,
} from '@agiworkforce/cloud-contracts';
import { withErrorHandler } from '@/lib/error-handler';
import { withRateLimit } from '@/lib/rate-limit';
import { createError } from '@/lib/errors';
import { fileTextPreviewKind } from '@/lib/server/file-text-preview';
import { hasLibraryThumbnail, libraryThumbnailPath } from '@/lib/server/library-thumbnail';
import { RESOURCE_RECOVERY_WINDOW_DAYS } from '@/lib/resources/deletion-policies';
import {
  listLibraryEntries,
  type LibraryAssetRow,
  type LibraryEntry,
  type LibraryProjectFileRow,
} from '@/lib/server/library-entries';
import { projectKnowledgeFilePath } from '@/lib/projects';
import { MAX_CHAT_ATTACHMENT_BYTES } from '@/lib/chat-attachment-policy';
import { countedMediaAssetSql, readFileStorageMeter } from '@/lib/server/file-storage';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { logger } from '@/lib/logger';
import { resolveEntitledPlanTier } from '@/lib/services/entitlement-resolution';
import { readDownloadUsage } from '@/lib/services/tier-unit-quota-service';
import { getUserScopedDb } from '@/lib/server/rls-db';
import { handleCorsPreflightRequest, getCorsHeaders, getSecurityHeaders } from '@/lib/cors';
import { requireCsrfToken } from '@/lib/csrf';
import { persistGeneratedFileBytes } from '@/lib/server/generated-file-persist';
import { fileResearchReport } from '@/lib/services/research-report-library';
import { pagePreviewBytesSql } from '@/lib/server/page-preview-limits';

export const runtime = 'nodejs';

function headers(request: NextRequest) {
  return { ...getCorsHeaders(request), ...getSecurityHeaders() };
}

const EXTENSION_BY_MIME: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/svg+xml': 'svg',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'application/pdf': 'pdf',
};

function fileNameForRow(row: LibraryAssetRow): string {
  const fromMetadata = row.metadata['filename'];
  if (typeof fromMetadata === 'string' && fromMetadata.trim()) return fromMetadata.trim();
  const ext = EXTENSION_BY_MIME[row.mimeType.toLowerCase()];
  return ext ? `${row.kind}.${ext}` : row.kind;
}

function previewableBytes(fileName: string, mimeType: string): boolean {
  const mime = mimeType.toLowerCase();
  if (mime.startsWith('image/') || mime.startsWith('video/') || mime === 'application/pdf') {
    return true;
  }
  return fileTextPreviewKind(fileName, mimeType) !== null;
}

function previewableForRow(row: LibraryAssetRow): boolean {
  return (
    previewableBytes(fileNameForRow(row), row.mimeType) || row.metadata['previewable'] === true
  );
}

function eraseAfter(deletedAt: string): string {
  return new Date(
    Date.parse(deletedAt) + RESOURCE_RECOVERY_WINDOW_DAYS * 24 * 60 * 60 * 1000,
  ).toISOString();
}

function toLibraryItem(row: LibraryAssetRow): LibraryItem {
  const surface = row.metadata['surface'];
  const origin = row.metadata['origin'];
  return {
    id: row.id,
    file_name: fileNameForRow(row),
    mime_type: row.mimeType,
    kind: row.kind,
    byte_count: row.byteSize,
    uri: `/api/files/${row.id}`,
    ...(hasLibraryThumbnail(row) ? { thumbnail_uri: libraryThumbnailPath(row.id) } : {}),
    surface: surface === 'artifact' || surface === 'file' ? surface : 'file',
    previewable: previewableForRow(row),
    origin: origin === 'upload' || origin === 'uploaded' ? 'uploaded' : 'generated',
    source_surface: row.sourceSurface,
    provider: row.provider,
    model: row.model,
    prompt: row.prompt,
    created_at: row.createdAt,
    updated_at: row.updatedAt,
    conversation_id: row.conversationId,
    ...(row.deletedAt ? { erase_after: eraseAfter(row.deletedAt) } : {}),
    source: 'library',
  };
}

/**
 * A project source, served and previewed by its project's routes, which check
 * that the caller can still read the project. It is something the person
 * brought in, so it counts as uploaded.
 */
function toProjectLibraryItem(file: LibraryProjectFileRow): LibraryItem {
  return {
    id: file.id,
    file_name: file.fileName,
    mime_type: file.mimeType,
    kind: file.kind,
    byte_count: file.byteSize,
    uri: projectKnowledgeFilePath(file.projectId, file.id),
    surface: 'file',
    previewable: previewableBytes(file.fileName, file.mimeType),
    origin: 'uploaded',
    source_surface: file.sourceSurface,
    provider: null,
    model: null,
    prompt: null,
    created_at: file.createdAt,
    updated_at: file.updatedAt,
    conversation_id: null,
    source: 'project',
    project: { id: file.projectId, name: file.projectName },
  };
}

function toItem(entry: LibraryEntry): LibraryItem {
  return entry.source === 'project' ? toProjectLibraryItem(entry.file) : toLibraryItem(entry.asset);
}

async function readLibraryDownloadMeter(
  db: DatabaseAdapter,
  userId: string,
): Promise<{ usedBytes: number; limitBytes: number } | null> {
  try {
    const planTier = await resolveEntitledPlanTier(db, userId);
    const usage = await readDownloadUsage({ userId, planTier });
    return usage.limitBytes === null
      ? null
      : { usedBytes: usage.usedBytes, limitBytes: usage.limitBytes };
  } catch (error) {
    logger.warn({ error, userId }, 'Library download meter could not be read');
    return null;
  }
}

interface LibraryStorageBreakdown {
  documentsBytes: number;
  imagesBytes: number;
}

async function readLibraryStorageBreakdown(
  db: DatabaseAdapter,
  userId: string,
  organizationId: string | null,
): Promise<LibraryStorageBreakdown | null> {
  try {
    const [row] = await db.query<{
      documents_bytes: string | number | null;
      images_bytes: string | number | null;
    }>(
      // The same rows the storage meter counts (`sumFileStorageBytes`): the
      // person's live files and the current sources of the projects they own.
      `with media as (
         select
           coalesce(sum(m.byte_size + ${pagePreviewBytesSql('m')}) filter (
             where not (m.kind = 'image' or lower(m.mime_type) like 'image/%')
               and not (m.kind = 'video' or lower(m.mime_type) like 'video/%')
           ), 0) as documents_bytes,
           coalesce(sum(m.byte_size) filter (
             where m.kind = 'image' or lower(m.mime_type) like 'image/%'
           ), 0) as images_bytes
         from public.media_assets m
         where m.user_id = $1
           and m.organization_id is not distinct from $2::uuid
           and ${countedMediaAssetSql('m', '$3')}
           and m.deleted_at is null
       ), project_sources as (
         select
           coalesce(sum(k.byte_count) filter (
             where not lower(coalesce(k.mime_type, '')) like 'image/%'
               and not lower(coalesce(k.mime_type, '')) like 'video/%'
           ), 0) as documents_bytes,
           coalesce(sum(k.byte_count) filter (
             where lower(coalesce(k.mime_type, '')) like 'image/%'
           ), 0) as images_bytes
         from public.project_knowledge_files k
         join public.user_projects p on p.id = k.project_id and p.deleted_at is null
         where p.user_id = $1
           and p.organization_id is not distinct from $2::uuid
           and k.deleted_at is null
           and k.superseded_at is null
       )
       select media.documents_bytes + project_sources.documents_bytes as documents_bytes,
              media.images_bytes + project_sources.images_bytes as images_bytes
         from media, project_sources`,
      [userId, organizationId, MAX_CHAT_ATTACHMENT_BYTES],
    );
    const documentsBytes = Number(row?.documents_bytes);
    const imagesBytes = Number(row?.images_bytes);
    return Number.isFinite(documentsBytes) && Number.isFinite(imagesBytes)
      ? { documentsBytes, imagesBytes }
      : null;
  } catch (error) {
    logger.warn({ error, userId }, 'Library storage breakdown could not be read');
    return null;
  }
}

async function handleListLibrary(request: NextRequest): Promise<NextResponse> {
  const rateLimitResponse = await withRateLimit(request, 'chat-conversation');
  if (rateLimitResponse) return rateLimitResponse;

  const { db, userId, organizationId } = await getUserScopedDb(request);

  const sp = request.nextUrl.searchParams;
  const parsed = LibraryListQuerySchema.safeParse({
    kind: sp.get('kind') ?? undefined,
    sort: sp.get('sort') ?? undefined,
    surface: sp.get('surface') ?? undefined,
    origin: sp.get('origin') ?? undefined,
    source: sp.get('source') ?? undefined,
    q: sp.get('q') ?? undefined,
    limit: sp.get('limit') ?? undefined,
    offset: sp.get('offset') ?? undefined,
  });
  if (!parsed.success) {
    throw createError.validation(parsed.error.issues[0]?.message ?? 'Invalid query parameters');
  }
  const { kind, sort, surface, origin, source, q, limit, offset } = parsed.data;
  const deleted = sp.get('deleted') === 'true';

  const rows = await listLibraryEntries(
    { db, userId, organizationId },
    {
      ...(kind ? { kinds: kind } : {}),
      ...(source ? { sources: source } : {}),
      sort,
      surface,
      origin,
      search: q,
      deleted,
      limit: limit + 1,
      offset,
    },
  );
  const hasMore = rows.length > limit;
  const page = hasMore ? rows.slice(0, limit) : rows;

  const body: LibraryListResponse = {
    items: page.map(toItem),
    has_more: hasMore,
    next_offset: hasMore ? offset + limit : null,
  };
  const storage =
    offset === 0 && !deleted ? await readFileStorageMeter({ db, userId, organizationId }) : null;
  const downloads = offset === 0 && !deleted ? await readLibraryDownloadMeter(db, userId) : null;
  const breakdown =
    offset === 0 && !deleted ? await readLibraryStorageBreakdown(db, userId, organizationId) : null;
  const response: LibraryListResponse = {
    ...body,
    ...(storage?.usedBytes != null ? { storage_used_bytes: storage.usedBytes } : {}),
    ...(storage?.limitBytes != null ? { storage_limit_bytes: storage.limitBytes } : {}),
    ...(breakdown
      ? {
          storage_documents_bytes: breakdown.documentsBytes,
          storage_images_bytes: breakdown.imagesBytes,
        }
      : {}),
    ...(downloads
      ? { download_used_bytes: downloads.usedBytes, download_limit_bytes: downloads.limitBytes }
      : {}),
  };
  return NextResponse.json(response, { headers: headers(request) });
}

const MAX_SAVED_ARTIFACT_CHARS = 1_000_000;

const SaveArtifactSchema = z
  .object({
    fileName: z.string().trim().min(1).max(200),
    content: z.string().min(1).max(MAX_SAVED_ARTIFACT_CHARS),
    conversationId: z.string().uuid().optional(),
    /** The research report the file is; the library keeps one file for each. */
    researchReportId: z.string().uuid().optional(),
  })
  .strict();

const SAVED_ARTIFACT_MIME_BY_EXTENSION: Record<string, string> = {
  html: 'text/html',
  htm: 'text/html',
  svg: 'image/svg+xml',
  md: 'text/markdown',
  markdown: 'text/markdown',
  json: 'application/json',
  csv: 'text/csv',
};

async function handleSaveArtifact(request: NextRequest): Promise<NextResponse> {
  const csrfError = await requireCsrfToken(request);
  if (csrfError) return csrfError as NextResponse;

  const rateLimitResponse = await withRateLimit(request, 'chat-conversation');
  if (rateLimitResponse) return rateLimitResponse;

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    throw createError.validation('Invalid JSON in request body');
  }
  const parsed = SaveArtifactSchema.safeParse(rawBody);
  if (!parsed.success) throw createError.validation('Choose an artifact to save');

  const { db, userId, organizationId } = await getUserScopedDb(request);
  const extension = parsed.data.fileName.toLowerCase().split('.').pop() ?? '';
  const file = {
    userId,
    organizationId,
    data: Buffer.from(parsed.data.content, 'utf8'),
    mimeType: SAVED_ARTIFACT_MIME_BY_EXTENSION[extension] ?? 'text/plain',
    filename: parsed.data.fileName,
    provider: 'artifact',
    origin: 'saved_artifact',
    ...(parsed.data.conversationId ? { conversationId: parsed.data.conversationId } : {}),
  };
  const outcome = parsed.data.researchReportId
    ? await fileResearchReport(db, parsed.data.researchReportId, file)
    : await persistGeneratedFileBytes(file, db);
  if (!outcome.ok) {
    if (outcome.reason === 'too_large') {
      throw createError.validation('This artifact is too large to save to your Library.');
    }
    throw createError
      .serviceUnavailable('Your Library could not store this artifact. Nothing was saved.')
      .asUserSafe();
  }
  const id = 'fileId' in outcome ? outcome.fileId : outcome.file.id;
  return NextResponse.json({ id }, { status: 201, headers: headers(request) });
}

export const GET = withErrorHandler(handleListLibrary);
export const POST = withErrorHandler(handleSaveArtifact);

export async function OPTIONS(request: NextRequest): Promise<NextResponse> {
  return (
    handleCorsPreflightRequest(request) ??
    new NextResponse(null, { status: 204, headers: headers(request) })
  );
}
