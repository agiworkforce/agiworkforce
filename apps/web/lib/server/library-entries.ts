import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import {
  LIBRARY_DEFAULT_ITEM_SOURCES,
  LIBRARY_DEFAULT_SORT,
  type LibraryItemSource,
  type LibrarySort,
} from '@agiworkforce/cloud-contracts';
import { HEALTH_SPACE_KIND } from '@/lib/health-space';
import { UPLOAD_ORIGINS, type MediaKind } from '@/lib/server/media-assets';
import { containsLikePattern, LIKE_ESCAPE_CLAUSE } from '@/lib/server/sql-like-pattern';

/**
 * The Library list: one page over every document a person owns in the active
 * workspace, read from the tables that own them. Nothing is copied here.
 *
 * - `library`: `media_assets`, the person's stored files (uploads, chat
 *   attachments, generated files, saved artifacts).
 * - `project`: the current version of each source in a project the person owns,
 *   from `project_knowledge_files`. Sources of a project shared with the person
 *   belong to the project's owner and are not listed. Files of the Health space
 *   are not listed either: they stay in Health, whose chats alone may read them,
 *   although the file storage meter (`sumFileStorageBytes`) counts them.
 *
 * Both reads run on the person's row-level-security handle and bind the owner
 * and workspace in SQL as well.
 */

export interface LibraryAssetRow {
  id: string;
  kind: string;
  mimeType: string;
  byteSize: number | null;
  prompt: string | null;
  provider: string | null;
  model: string | null;
  sourceSurface: string | null;
  metadata: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
  conversationId: string | null;
}

export interface LibraryProjectFileRow {
  id: string;
  kind: MediaKind;
  mimeType: string;
  byteSize: number | null;
  fileName: string;
  sourceSurface: string | null;
  createdAt: string;
  updatedAt: string;
  projectId: string;
  projectName: string;
}

export type LibraryEntry =
  | { source: 'library'; asset: LibraryAssetRow }
  | { source: 'project'; file: LibraryProjectFileRow };

export interface LibraryListScope {
  db: DatabaseAdapter;
  userId: string;
  /** The workspace the request resolved to; null is Personal. */
  organizationId: string | null;
}

export interface ListLibraryEntriesOptions {
  kinds?: readonly MediaKind[];
  sort?: LibrarySort;
  surface?: 'artifact' | 'file';
  origin?: 'generated' | 'uploaded';
  search?: string;
  deleted?: boolean;
  sources?: readonly LibraryItemSource[];
  limit?: number;
  offset?: number;
}

const DELETED_ORDER_CLAUSE = 'deleted_at desc';

const ORDER_CLAUSE_BY_SORT: Readonly<Record<LibrarySort, string>> = {
  modified: 'updated_at desc',
  oldest: 'created_at asc',
  name: 'sort_name asc',
  size: 'byte_size desc nulls last',
  type: 'mime_type asc, sort_name asc',
};

const UPLOAD_ORIGIN_LIST = UPLOAD_ORIGINS.map((origin) => `'${origin}'`).join(', ');

const PROJECT_FILE_MIME_SQL = `coalesce(nullif(f.mime_type, ''), 'application/octet-stream')`;

const PROJECT_FILE_KIND_SQL = `case
           when lower(${PROJECT_FILE_MIME_SQL}) like 'image/%' then 'image'
           when lower(${PROJECT_FILE_MIME_SQL}) like 'video/%' then 'video'
           else 'file'
         end`;

function isoTime(value: unknown): string {
  return new Date(value as string).toISOString();
}

function mapAssetRow(row: Record<string, unknown>): LibraryAssetRow {
  return {
    id: String(row['id']),
    kind: String(row['kind']),
    mimeType: String(row['mime_type']),
    byteSize: row['byte_size'] == null ? null : Number(row['byte_size']),
    prompt: (row['prompt'] as string | null) ?? null,
    provider: (row['provider'] as string | null) ?? null,
    model: (row['model'] as string | null) ?? null,
    sourceSurface: (row['source_surface'] as string | null) ?? null,
    metadata: (row['metadata'] as Record<string, unknown> | null) ?? {},
    createdAt: isoTime(row['created_at']),
    updatedAt: isoTime(row['updated_at'] ?? row['created_at']),
    deletedAt: row['deleted_at'] ? isoTime(row['deleted_at']) : null,
    conversationId: (row['conversation_id'] as string | null) ?? null,
  };
}

function projectFileKind(value: unknown): MediaKind {
  return value === 'image' || value === 'video' ? value : 'file';
}

function mapProjectFileRow(row: Record<string, unknown>): LibraryProjectFileRow {
  return {
    id: String(row['id']),
    kind: projectFileKind(row['kind']),
    mimeType: String(row['mime_type']),
    byteSize: row['byte_size'] == null ? null : Number(row['byte_size']),
    fileName: String(row['file_name']),
    sourceSurface: (row['source_surface'] as string | null) ?? null,
    createdAt: isoTime(row['created_at']),
    updatedAt: isoTime(row['updated_at'] ?? row['created_at']),
    projectId: String(row['project_id']),
    projectName: String(row['project_name'] ?? ''),
  };
}

function mapEntry(row: Record<string, unknown>): LibraryEntry {
  return row['source'] === 'project'
    ? { source: 'project', file: mapProjectFileRow(row) }
    : { source: 'library', asset: mapAssetRow(row) };
}

/**
 * A project source has no Recently deleted in the Library (its project owns
 * removal), is never an artifact, and is always something the person brought
 * in, so some filters rule the whole source out.
 */
function projectSourceApplies(opts: ListLibraryEntriesOptions): boolean {
  const sources = opts.sources ?? LIBRARY_DEFAULT_ITEM_SOURCES;
  return (
    sources.includes('project') &&
    !opts.deleted &&
    opts.surface !== 'artifact' &&
    opts.origin !== 'generated'
  );
}

export async function listLibraryEntries(
  { db, userId, organizationId }: LibraryListScope,
  opts: ListLibraryEntriesOptions = {},
): Promise<LibraryEntry[]> {
  const limit = Math.min(Math.max(opts.limit ?? 24, 1), 200);
  const offset = Math.max(opts.offset ?? 0, 0);
  const includesLibrary = (opts.sources ?? LIBRARY_DEFAULT_ITEM_SOURCES).includes('library');
  const includesProjects = projectSourceApplies(opts);
  if (!includesLibrary && !includesProjects) return [];

  const params: unknown[] = [userId, organizationId];
  const assetClauses: string[] = [];
  const projectClauses: string[] = [];

  if (opts.kinds && opts.kinds.length > 0) {
    params.push(opts.kinds);
    assetClauses.push(`and kind = any($${params.length}::text[])`);
    projectClauses.push(`and ${PROJECT_FILE_KIND_SQL} = any($${params.length}::text[])`);
  }
  // Only the library branch reads the surface, and Postgres refuses a bound
  // value that no branch refers to.
  if (opts.surface && includesLibrary) {
    params.push(opts.surface);
    assetClauses.push(`and coalesce(metadata->>'surface', 'file') = $${params.length}`);
  }
  if (opts.origin === 'uploaded') {
    assetClauses.push(`and metadata->>'origin' in (${UPLOAD_ORIGIN_LIST})`);
  } else if (opts.origin === 'generated') {
    assetClauses.push(`and coalesce(metadata->>'origin', '') not in (${UPLOAD_ORIGIN_LIST})`);
  }
  if (opts.search) {
    params.push(containsLikePattern(opts.search));
    const search = `$${params.length} ${LIKE_ESCAPE_CLAUSE}`;
    assetClauses.push(
      `and (coalesce(metadata->>'filename', '') ilike ${search} or coalesce(prompt, '') ilike ${search})`,
    );
    projectClauses.push(`and (f.file_name ilike ${search} or p.name ilike ${search})`);
  }

  // A file attached to a temporary chat is never a Library file (0218): the
  // chat promised not to keep it, and the Library is the thing that keeps it.
  const lifecycleClause = opts.deleted
    ? "and not temporary_chat and deleted_at is not null and deleted_at > now() - interval '30 days'"
    : 'and not temporary_chat and deleted_at is null';

  const branches: string[] = [];
  if (includesLibrary) {
    branches.push(
      `select 'library'::text as source, id, kind, mime_type, byte_size::bigint as byte_size,
            prompt, provider, model, source_surface, metadata, created_at, updated_at, deleted_at,
            conversation_id, coalesce(metadata->>'filename', kind) as sort_name,
            null::text as file_name, null::uuid as project_id, null::text as project_name
       from public.media_assets
      where user_id = $1
        and organization_id is not distinct from $2::uuid
        ${lifecycleClause} ${assetClauses.join(' ')}`,
    );
  }
  if (includesProjects) {
    // Only the current version of a source: a replaced upload is history, not a
    // second document. A row with no stored object cannot be opened.
    branches.push(
      `select 'project'::text as source, f.id, ${PROJECT_FILE_KIND_SQL} as kind,
            ${PROJECT_FILE_MIME_SQL} as mime_type, f.byte_count::bigint as byte_size,
            null::text as prompt, null::text as provider, null::text as model, f.source_surface,
            '{}'::jsonb as metadata, f.added_at as created_at, f.updated_at,
            null::timestamptz as deleted_at, null::uuid as conversation_id,
            f.file_name as sort_name, f.file_name, p.id as project_id, p.name as project_name
       from public.project_knowledge_files f
       join public.user_projects p on p.id = f.project_id
      where p.user_id = $1
        and p.organization_id is not distinct from $2::uuid
        and p.space_kind is distinct from '${HEALTH_SPACE_KIND}'
        and p.deleted_at is null
        and f.deleted_at is null
        and f.superseded_at is null
        and f.storage_uri is not null
        ${projectClauses.join(' ')}`,
    );
  }
  const orderClause = opts.deleted
    ? DELETED_ORDER_CLAUSE
    : ORDER_CLAUSE_BY_SORT[opts.sort ?? LIBRARY_DEFAULT_SORT];

  params.push(limit, offset);
  const rows = await db.query<Record<string, unknown>>(
    `select *
       from (${branches.join('\n      union all\n      ')}) library_entries
      order by ${orderClause}, id desc
      limit $${params.length - 1} offset $${params.length}`,
    params,
  );
  return rows.map(mapEntry);
}
