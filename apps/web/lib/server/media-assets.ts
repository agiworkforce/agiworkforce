import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { LIBRARY_DEFAULT_SORT, type LibrarySort } from '@agiworkforce/cloud-contracts';
import { deleteStoredMedia } from '@/lib/server/media-storage';
import {
  legalHoldExclusion,
  legalHoldPredicate,
  refuseHeldDeletion,
} from '@/lib/services/legal-hold-gate';
import { serializeDestructionWithHolds } from '@/lib/services/legal-hold-placement';
import { recordGeneratedArtifactBytes } from '@/lib/services/infrastructure-cost';
import { resolveActiveOrganizationId } from '@/lib/services/active-workspace-service';
import { purgeDerivedRecords } from '@/lib/resources/purge-soft-deleted';
import { containsLikePattern, LIKE_ESCAPE_CLAUSE } from '@/lib/server/sql-like-pattern';

// A temporary chat's files are media assets like any other until their window
// is up, so callers reach their retention through this module rather than a
// second one they have to know about.
export {
  TEMPORARY_CHAT_RETENTION_DAYS,
  TEMPORARY_FILE_RETENTION_CLAIM,
  purgeTemporaryChatFiles,
  type TemporaryChatFilePurge,
} from '@/lib/server/temporary-files';

export interface MediaAsset {
  id: string;
  kind: string;
  mimeType: string;
  byteSize: number | null;
  storageUrl: string;
  prompt: string | null;
  provider: string | null;
  model: string | null;
  width: number | null;
  height: number | null;
  createdAt: string;
}

export type MediaKind = 'image' | 'video' | 'file';

export interface InsertMediaAssetParams {
  userId: string;
  organizationId: string | null;
  kind: MediaKind;
  mimeType: string;
  storageUrl: string;
  byteSize?: number;
  storagePathname?: string;
  prompt?: string;
  provider?: string;
  model?: string;
  width?: number;
  height?: number;
  sourceSurface?: string;
  metadata?: Record<string, unknown>;
  conversationId?: string;
  /** SHA-256 of the stored bytes, so the same content is stored and billed once. */
  contentSha256?: string;
  /** Uploaded into a temporary chat: kept out of the Library, purged with the chat. */
  temporaryChat?: boolean;
}

type MediaAssetQueryClient = Pick<DatabaseAdapter, 'query'>;

// The flag is derived from the conversation, not trusted from the caller: a
// generated file whose writer forgot to pass it would otherwise outlive by
// months the chat that promised not to keep it.
async function insertMediaAssetRow(
  db: MediaAssetQueryClient,
  p: InsertMediaAssetParams,
  organizationId: string | null,
): Promise<string | null> {
  const rows = await db.query<{ id: string }>(
    `insert into public.media_assets
       (user_id, organization_id, kind, mime_type, byte_size, storage_url, storage_pathname,
        prompt, provider, model, width, height, source_surface, metadata,
        conversation_id, content_sha256, temporary_chat)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14::jsonb, $15, $16,
       $17::boolean or exists (
         select 1 from public.web_conversations c
          where c.id = $15::uuid
            and c.user_id = $1
            and c.organization_id is not distinct from $2::uuid
            and coalesce(c.is_temporary, false)
       ))
     returning id`,
    [
      p.userId,
      organizationId,
      p.kind,
      p.mimeType,
      p.byteSize ?? null,
      p.storageUrl,
      p.storagePathname ?? null,
      p.prompt ?? null,
      p.provider ?? null,
      p.model ?? null,
      p.width ?? null,
      p.height ?? null,
      p.sourceSurface ?? null,
      JSON.stringify(p.metadata ?? {}),
      p.conversationId ?? null,
      p.contentSha256 ?? null,
      p.temporaryChat ?? false,
    ],
  );
  const id = rows[0]?.id ?? null;
  if (id && p.byteSize) {
    recordGeneratedArtifactBytes({
      userId: p.userId,
      organizationId,
      bytes: p.byteSize,
      kind: p.kind,
      provider: p.provider ?? 'unknown',
      surface: p.sourceSurface ?? null,
      sessionId: p.conversationId ?? null,
    });
  }
  return id;
}

export interface UpsertVideoMediaAssetParams {
  id: string;
  userId: string;
  organizationId: string | null;
  mimeType: 'video/mp4' | 'video/webm' | 'video/quicktime';
  storageUrl: string;
  storagePathname: string;
  byteSize: number;
  prompt: string;
  provider: string;
  model: string;
  sourceSurface: 'web' | 'mobile' | 'desktop' | 'chrome';
  conversationId: string | null;
  metadata: Record<string, unknown>;
}

export async function upsertVideoMediaAsset(
  p: UpsertVideoMediaAssetParams,
  db: MediaAssetQueryClient,
): Promise<string> {
  const rows = await db.query<{ id: string }>(
    `insert into public.media_assets (
       id, user_id, organization_id, kind, mime_type, byte_size, storage_url,
       storage_pathname, prompt, provider, model, source_surface, metadata,
       conversation_id, temporary_chat
     ) values (
       $1, $2, $3, 'video', $4, $5, $6, $7, $8, $9, $10, $11, $12::jsonb, $13::uuid,
       exists (
         select 1 from public.web_conversations c
          where c.id = $13::uuid and coalesce(c.is_temporary, false)
       )
     )
     on conflict (id) do update
       set mime_type = excluded.mime_type,
           byte_size = excluded.byte_size,
           storage_url = excluded.storage_url,
           storage_pathname = excluded.storage_pathname,
           prompt = excluded.prompt,
           provider = excluded.provider,
           model = excluded.model,
           source_surface = excluded.source_surface,
           metadata = excluded.metadata
       where media_assets.user_id = excluded.user_id
         and media_assets.organization_id is not distinct from excluded.organization_id
         and media_assets.kind = 'video'
         and media_assets.deleted_at is null
     returning id`,
    [
      p.id,
      p.userId,
      p.organizationId,
      p.mimeType,
      p.byteSize,
      p.storageUrl,
      p.storagePathname,
      p.prompt,
      p.provider,
      p.model,
      p.sourceSurface,
      JSON.stringify(p.metadata),
      p.conversationId,
    ],
  );
  const id = rows[0]?.id;
  if (!id) throw new Error('Durable video asset identity conflicts with another tenant.');
  return id;
}

// Compensates a video asset whose job did not settle. A held asset is skipped
// and reported as not deleted: the predicate rides in the delete itself, so a
// hold placed after the caller last looked still wins.
export async function deleteVideoMediaAsset(
  id: string,
  userId: string,
  db: MediaAssetQueryClient,
): Promise<boolean> {
  const exclusion = legalHoldExclusion('file', { alias: 'media_assets', nextParamIndex: 3 });
  const rows = await db.query<{ id: string }>(
    `delete from public.media_assets
      where id = $1 and user_id = $2 and kind = 'video'
        and exists (
          select 1
            from public.video_generation_jobs job
           where job.id = $1
             and job.user_id = $2
             and media_assets.organization_id is not distinct from job.organization_id
        )
        and ${exclusion.sql}
      returning id`,
    [id, userId, ...exclusion.params],
  );
  return rows[0]?.id === id;
}

function mapRow(row: Record<string, unknown>): MediaAsset {
  return {
    id: String(row['id']),
    kind: String(row['kind']),
    mimeType: String(row['mime_type']),
    byteSize: row['byte_size'] == null ? null : Number(row['byte_size']),
    storageUrl: String(row['storage_url']),
    prompt: (row['prompt'] as string | null) ?? null,
    provider: (row['provider'] as string | null) ?? null,
    model: (row['model'] as string | null) ?? null,
    width: row['width'] == null ? null : Number(row['width']),
    height: row['height'] == null ? null : Number(row['height']),
    createdAt: new Date(row['created_at'] as string).toISOString(),
  };
}

export async function insertMediaAsset(
  p: InsertMediaAssetParams,
  db: MediaAssetQueryClient,
): Promise<string | null> {
  return insertMediaAssetRow(db, p, p.organizationId);
}

export interface InsertScannedChatFileMediaAssetParams {
  userId: string;
  organizationId: string | null;
  kind: MediaKind;
  mimeType: string;
  byteSize: number;
  storagePathname: string;
  conversationId: string | null;
  temporaryChat: boolean;
  /** The hash the scanner's verdict carried; stored as both the content and the scanned hash. */
  scannedSha256: string;
  metadata: Record<string, unknown>;
}

/**
 * The only statement that inserts a chat file above the inline limit. Migration
 * 0422 refuses such a row unless `scanned_sha256` equals `content_sha256`, so
 * both come from the one verdict hash. It runs inside the seal's transaction,
 * which may roll back, so the stored bytes are recorded by the seal after it
 * commits.
 *
 * A file in a conversation is temporary only while the conversation still is,
 * read under a share lock: a Keep that committed first is seen, and one that
 * commits later waits for this row and then saves it with the rest.
 */
export async function insertScannedChatFileMediaAsset(
  p: InsertScannedChatFileMediaAssetParams,
  db: MediaAssetQueryClient,
): Promise<string> {
  const rows = await db.query<{ id: string }>(
    `insert into public.media_assets
       (user_id, organization_id, kind, mime_type, byte_size, storage_url, storage_pathname,
        metadata, conversation_id, content_sha256, scanned_sha256, temporary_chat)
     values ($1, $2, $3, $4, $5, $6, $6, $7::jsonb, $8, $9, $9,
       case
         when $8::uuid is null then $10::boolean
         else exists (
           select 1 from public.web_conversations c
            where c.id = $8::uuid and coalesce(c.is_temporary, false)
            for share of c
         )
       end)
     returning id`,
    [
      p.userId,
      p.organizationId,
      p.kind,
      p.mimeType,
      p.byteSize,
      p.storagePathname,
      JSON.stringify(p.metadata),
      p.conversationId,
      p.scannedSha256,
      p.temporaryChat,
    ],
  );
  const id = rows[0]?.id;
  if (!id) throw new Error('The scanned chat file insert returned no identity.');
  return id;
}

export async function insertMediaAssetsAtomically(
  assets: readonly InsertMediaAssetParams[],
  db: DatabaseAdapter,
): Promise<string[]> {
  if (assets.length === 0) return [];
  return db.transaction(async (tx) => {
    const ids: string[] = [];
    for (const asset of assets) {
      const id = await insertMediaAssetRow(tx, asset, asset.organizationId);
      if (!id) throw new Error('Generated media asset insert returned no identity.');
      ids.push(id);
    }
    return ids;
  });
}

export async function listMediaAssets(
  userId: string,
  opts: { kind?: MediaKind; limit?: number } | undefined,
  db: DatabaseAdapter,
): Promise<MediaAsset[]> {
  const limit = Math.min(Math.max(opts?.limit ?? 60, 1), 200);
  const organizationId = await resolveActiveOrganizationId(db, userId);
  const params: unknown[] = [userId, organizationId];
  let kindClause = '';
  if (opts?.kind) {
    params.push(opts.kind);
    kindClause = `and kind = $${params.length}`;
  }
  const rows = await db.query<Record<string, unknown>>(
    `select id, kind, mime_type, byte_size, storage_url, prompt, provider, model, width, height, created_at
       from public.media_assets
      where user_id = $1
        and organization_id is not distinct from $2::uuid
        and not temporary_chat
        and deleted_at is null ${kindClause}
      order by created_at desc
      limit ${limit}`,
    params,
  );
  return rows.map(mapRow);
}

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

export interface ListLibraryAssetsOptions {
  kinds?: readonly MediaKind[];
  sort?: LibrarySort;
  surface?: 'artifact' | 'file';
  origin?: 'generated' | 'uploaded';
  search?: string;
  deleted?: boolean;
  limit?: number;
  offset?: number;
}

export const UPLOAD_ORIGINS = ['upload', 'uploaded'] as const;

const DELETED_ORDER_CLAUSE = 'deleted_at desc';

const ORDER_CLAUSE_BY_SORT: Readonly<Record<LibrarySort, string>> = {
  modified: 'updated_at desc',
  oldest: 'created_at asc',
  name: "coalesce(metadata->>'filename', kind) asc",
  size: 'byte_size desc nulls last',
  type: "mime_type asc, coalesce(metadata->>'filename', kind) asc",
};

function mapLibraryRow(row: Record<string, unknown>): LibraryAssetRow {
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
    createdAt: new Date(row['created_at'] as string).toISOString(),
    updatedAt: new Date((row['updated_at'] ?? row['created_at']) as string).toISOString(),
    deletedAt: row['deleted_at'] ? new Date(row['deleted_at'] as string).toISOString() : null,
    conversationId: (row['conversation_id'] as string | null) ?? null,
  };
}

export async function listLibraryAssets(
  userId: string,
  opts: ListLibraryAssetsOptions = {},
  db: DatabaseAdapter,
): Promise<LibraryAssetRow[]> {
  const limit = Math.min(Math.max(opts.limit ?? 24, 1), 200);
  const offset = Math.max(opts.offset ?? 0, 0);
  const organizationId = await resolveActiveOrganizationId(db, userId);
  const params: unknown[] = [userId, organizationId];
  const clauses: string[] = [];

  if (opts.kinds && opts.kinds.length > 0) {
    params.push(opts.kinds);
    clauses.push(`and kind = any($${params.length}::text[])`);
  }
  if (opts.surface) {
    params.push(opts.surface);
    clauses.push(`and coalesce(metadata->>'surface', 'file') = $${params.length}`);
  }
  if (opts.origin === 'uploaded') {
    clauses.push(`and metadata->>'origin' in (${UPLOAD_ORIGINS.map((o) => `'${o}'`).join(', ')})`);
  } else if (opts.origin === 'generated') {
    clauses.push(
      `and coalesce(metadata->>'origin', '') not in (${UPLOAD_ORIGINS.map((o) => `'${o}'`).join(', ')})`,
    );
  }
  if (opts.search) {
    params.push(containsLikePattern(opts.search));
    const search = `$${params.length} ${LIKE_ESCAPE_CLAUSE}`;
    clauses.push(
      `and (coalesce(metadata->>'filename', '') ilike ${search} or coalesce(prompt, '') ilike ${search})`,
    );
  }

  // A file attached to a temporary chat is never a Library file (0218): the
  // chat promised not to keep it, and the Library is the thing that keeps it.
  const lifecycleClause = opts.deleted
    ? "and not temporary_chat and deleted_at is not null and deleted_at > now() - interval '30 days'"
    : 'and not temporary_chat and deleted_at is null';
  const orderClause = opts.deleted
    ? DELETED_ORDER_CLAUSE
    : ORDER_CLAUSE_BY_SORT[opts.sort ?? LIBRARY_DEFAULT_SORT];

  params.push(limit, offset);
  const rows = await db.query<Record<string, unknown>>(
    `select id, kind, mime_type, byte_size, prompt, provider, model, source_surface, metadata, created_at, updated_at, deleted_at,
            conversation_id
       from public.media_assets
      where user_id = $1
        and organization_id is not distinct from $2::uuid
        ${lifecycleClause} ${clauses.join(' ')}
      order by ${orderClause}, id desc
      limit $${params.length - 1} offset $${params.length}`,
    params,
  );
  return rows.map(mapLibraryRow);
}

export interface MediaAssetForServing {
  id: string;
  userId: string;
  organizationId: string | null;
  kind: string;
  mimeType: string;
  byteSize: number | null;
  storageUrl: string;
  storagePathname: string | null;
  metadata: Record<string, unknown>;
  deletedAt: string | null;
  createdAt?: string | null;
  /** The chat the file belongs to; null for one made outside a chat. */
  conversationId: string | null;
}

export async function getMediaAssetById(
  id: string,
  db: MediaAssetQueryClient,
): Promise<MediaAssetForServing | null> {
  const rows = await db.query<Record<string, unknown>>(
    `select id, user_id, organization_id, kind, mime_type, byte_size, storage_url, storage_pathname,
            metadata, deleted_at, conversation_id
       from public.media_assets
      where id = $1
      limit 1`,
    [id],
  );
  const row = rows[0];
  if (!row) return null;
  return {
    id: String(row['id']),
    userId: String(row['user_id']),
    organizationId: (row['organization_id'] as string | null) ?? null,
    kind: String(row['kind']),
    mimeType: String(row['mime_type']),
    byteSize: row['byte_size'] == null ? null : Number(row['byte_size']),
    storageUrl: String(row['storage_url']),
    storagePathname: (row['storage_pathname'] as string | null) ?? null,
    metadata: (row['metadata'] as Record<string, unknown> | null) ?? {},
    conversationId: (row['conversation_id'] as string | null) ?? null,
    deletedAt:
      row['deleted_at'] == null ? null : new Date(row['deleted_at'] as string).toISOString(),
  };
}

export async function getActiveWorkspaceMediaAssetById(
  userId: string,
  id: string,
  db: DatabaseAdapter,
  options?: { conversationId?: string; organizationId?: string | null },
): Promise<MediaAssetForServing | null> {
  const organizationId =
    options?.organizationId === undefined
      ? await resolveActiveOrganizationId(db, userId)
      : options.organizationId;
  const rows = await db.query<Record<string, unknown>>(
    `select id, user_id, organization_id, kind, mime_type, byte_size, storage_url, storage_pathname,
            metadata, deleted_at, conversation_id, created_at
       from public.media_assets
      where id = $1
        and user_id = $2
        and organization_id is not distinct from $3::uuid
        ${options?.conversationId !== undefined ? 'and conversation_id = $4::uuid' : ''}
        and deleted_at is null
      limit 1`,
    [
      id,
      userId,
      organizationId,
      ...(options?.conversationId !== undefined ? [options.conversationId] : []),
    ],
  );
  const row = rows[0];
  if (!row) return null;
  return {
    id: String(row['id']),
    userId: String(row['user_id']),
    organizationId: (row['organization_id'] as string | null) ?? null,
    kind: String(row['kind']),
    mimeType: String(row['mime_type']),
    byteSize: row['byte_size'] == null ? null : Number(row['byte_size']),
    storageUrl: String(row['storage_url']),
    storagePathname: (row['storage_pathname'] as string | null) ?? null,
    metadata: (row['metadata'] as Record<string, unknown> | null) ?? {},
    conversationId: (row['conversation_id'] as string | null) ?? null,
    deletedAt: null,
    createdAt:
      row['created_at'] == null ? null : new Date(row['created_at'] as string).toISOString(),
  };
}

export async function latestConversationImageAssetId(
  userId: string,
  conversationId: string,
  db: DatabaseAdapter,
): Promise<string | null> {
  const rows = await db.query<{ id: string }>(
    `select id
       from public.media_assets
      where user_id = $1
        and conversation_id = $2
        and kind = 'image'
        and deleted_at is null
      order by created_at desc
      limit 1`,
    [userId, conversationId],
  );
  return rows[0]?.id ?? null;
}

/**
 * The asset this uploader already holds for these exact bytes, if any.
 *
 * Scoped to the uploader and their active workspace: recognising a repeat
 * across accounts would tell one user that another holds the same file, which
 * is a disclosure the storage saving does not justify.
 *
 * Given a conversation, its current temporary flag decides which copies match,
 * as it does for the seal's insert: an upload that began in a temporary chat
 * kept since then matches saved files, not temporary ones.
 */
export async function getMediaAssetByContentHash(
  userId: string,
  contentSha256: string,
  organizationId: string | null,
  db: MediaAssetQueryClient,
  temporaryChat = false,
  conversationId: string | null = null,
): Promise<MediaAssetForServing | null> {
  const rows = await db.query<Record<string, unknown>>(
    `select id, user_id, organization_id, kind, mime_type, byte_size, storage_url, storage_pathname,
            metadata, deleted_at, conversation_id
       from public.media_assets
      where user_id = $1
        and organization_id is not distinct from $3::uuid
        and content_sha256 = $2
        and temporary_chat = case
          when $5::uuid is null then $4::boolean
          else exists (
            select 1 from public.web_conversations c
             where c.id = $5::uuid and coalesce(c.is_temporary, false)
          )
        end
        and deleted_at is null
      order by created_at asc
      limit 1`,
    [userId, contentSha256, organizationId, temporaryChat, conversationId],
  );
  const row = rows[0];
  if (!row) return null;
  return {
    id: String(row['id']),
    userId: String(row['user_id']),
    organizationId: (row['organization_id'] as string | null) ?? null,
    kind: String(row['kind']),
    mimeType: String(row['mime_type']),
    byteSize: row['byte_size'] == null ? null : Number(row['byte_size']),
    storageUrl: String(row['storage_url']),
    storagePathname: (row['storage_pathname'] as string | null) ?? null,
    metadata: (row['metadata'] as Record<string, unknown> | null) ?? {},
    conversationId: (row['conversation_id'] as string | null) ?? null,
    deletedAt: null,
  };
}

export async function getMediaAssetByStoragePathname(
  userId: string,
  storagePathname: string,
  organizationId: string | null,
  db: MediaAssetQueryClient,
  temporaryChat = false,
): Promise<MediaAssetForServing | null> {
  const rows = await db.query<Record<string, unknown>>(
    `select id, user_id, organization_id, kind, mime_type, byte_size, storage_url, storage_pathname,
            metadata, deleted_at, conversation_id
       from public.media_assets
      where user_id = $1
        and organization_id is not distinct from $3::uuid
        and storage_pathname = $2
        and temporary_chat = $4
        and deleted_at is null
      limit 1`,
    [userId, storagePathname, organizationId, temporaryChat],
  );
  const row = rows[0];
  if (!row) return null;
  return {
    id: String(row['id']),
    userId: String(row['user_id']),
    organizationId: (row['organization_id'] as string | null) ?? null,
    kind: String(row['kind']),
    mimeType: String(row['mime_type']),
    byteSize: row['byte_size'] == null ? null : Number(row['byte_size']),
    storageUrl: String(row['storage_url']),
    storagePathname: (row['storage_pathname'] as string | null) ?? null,
    metadata: (row['metadata'] as Record<string, unknown> | null) ?? {},
    conversationId: (row['conversation_id'] as string | null) ?? null,
    deletedAt: null,
  };
}

export interface ScannedChatFileAsset {
  id: string;
  mimeType: string;
  byteSize: number | null;
  storagePathname: string | null;
  filename: string | null;
  source: string | null;
}

/**
 * The caller's live chat files among `ids` whose scan verdict hash equals their
 * content hash, read with the owner. A row with no verdict, or one whose bytes
 * changed after the scan, is left out. It names a column migration 0422 adds,
 * so the caller checks that schema first.
 */
export async function listScannedChatFileAssets(
  owner: { userId: string; organizationId: string | null },
  ids: readonly string[],
  chatFile: { source: string; keyPrefix: string },
  db: MediaAssetQueryClient,
): Promise<ScannedChatFileAsset[]> {
  const uniqueIds = [...new Set(ids)];
  if (uniqueIds.length === 0) return [];
  const rows = await db.query<Record<string, unknown>>(
    `select id, mime_type, byte_size, storage_pathname, metadata->>'filename' as file_name,
            metadata->>'source' as source, scanned_sha256 = content_sha256 as scan_verified
       from public.media_assets
      where id = any($1::uuid[])
        and user_id = $2
        and organization_id is not distinct from $3::uuid
        and deleted_at is null
        and scanned_sha256 = content_sha256
        and (metadata->>'source' = $4 or storage_pathname like ($5::text || '%'))`,
    [uniqueIds, owner.userId, owner.organizationId, chatFile.source, chatFile.keyPrefix],
  );
  return rows
    .filter((row) => row['scan_verified'] === true)
    .map((row) => ({
      id: String(row['id']),
      mimeType: String(row['mime_type']),
      byteSize: row['byte_size'] == null ? null : Number(row['byte_size']),
      storagePathname: (row['storage_pathname'] as string | null) ?? null,
      filename: (row['file_name'] as string | null) ?? null,
      source: (row['source'] as string | null) ?? null,
    }));
}

export async function softDeleteMediaAsset(
  userId: string,
  id: string,
  db: DatabaseAdapter,
): Promise<boolean> {
  const organizationId = await resolveActiveOrganizationId(db, userId);
  const rows = await db.query<{ id: string }>(
    `update public.media_assets
       set deleted_at = now()
     where id = $1 and user_id = $2
       and organization_id is not distinct from $3::uuid
       and deleted_at is null
     returning id`,
    [id, userId, organizationId],
  );
  return rows.length > 0;
}

export async function restoreMediaAsset(
  userId: string,
  id: string,
  db: DatabaseAdapter,
): Promise<boolean> {
  const organizationId = await resolveActiveOrganizationId(db, userId);
  const rows = await db.query<{ id: string }>(
    `update public.media_assets
       set deleted_at = null
     where id = $1 and user_id = $2
       and organization_id is not distinct from $3::uuid
       and deleted_at is not null
       and deleted_at > now() - interval '30 days'
     returning id`,
    [id, userId, organizationId],
  );
  return rows.length > 0;
}

/**
 * Takes one temporary-chat file out of the temporary chat and onto the ordinary
 * Library clock. Explicit by construction: nothing clears the flag except a
 * user asking for this file by id.
 */
export async function saveTemporaryChatAssetToLibrary(
  userId: string,
  id: string,
  db: DatabaseAdapter,
): Promise<boolean> {
  const organizationId = await resolveActiveOrganizationId(db, userId);
  const rows = await db.query<{ id: string }>(
    `update public.media_assets
       set temporary_chat = false
     where id = $1 and user_id = $2
       and organization_id is not distinct from $3::uuid
       and temporary_chat
       and deleted_at is null
     returning id`,
    [id, userId, organizationId],
  );
  return rows.length > 0;
}

// Both statements carry the predicate, so a hold placed between the read and
// the delete still wins. A held asset is refused, never silently kept.
export async function permanentlyDeleteMediaAsset(
  userId: string,
  id: string,
  db: DatabaseAdapter,
): Promise<boolean> {
  const held = legalHoldPredicate('file', { alias: 'asset', nextParamIndex: 4 });
  const exclusion = legalHoldExclusion('file', { alias: 'asset', nextParamIndex: 4 });
  const removed = await db.transaction(async (tx) => {
    const organizationId = await resolveActiveOrganizationId(tx, userId);
    await serializeDestructionWithHolds(tx, organizationId);
    const scope = `asset.id = $1 and asset.user_id = $2
          and asset.organization_id is not distinct from $3::uuid
          and asset.deleted_at is not null`;

    const [asset] = await tx.query<{ storage_pathname: string | null; held: boolean }>(
      `select asset.storage_pathname, ${held.sql} as held
         from public.media_assets asset
        where ${scope}
        for update`,
      [id, userId, organizationId, ...held.params],
    );
    if (!asset) return false;
    if (asset.held) {
      await refuseHeldDeletion({
        resourceType: 'file',
        resourceId: id,
        userId,
        organizationId,
      });
    }

    if (asset.storage_pathname) {
      await deleteStoredMedia(asset.storage_pathname);
    }

    const deleted = await tx.query<{ id: string }>(
      `delete from public.media_assets asset
        where ${scope}
          and ${exclusion.sql}
        returning asset.id`,
      [id, userId, organizationId, ...exclusion.params],
    );
    if (deleted.length !== 1) {
      throw new Error('The media asset changed while permanent deletion was in progress.');
    }
    return true;
  });
  if (removed) await purgeDerivedRecords(db, 'media_assets', [{ owner: userId, key: id }]);
  return removed;
}
