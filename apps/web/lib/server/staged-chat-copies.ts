import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { MAX_CHAT_ATTACHMENT_BYTES } from '@agiworkforce/cloud-contracts';

/**
 * Set on a chat file when its upload stores it, and removed the first time the file is handed to
 * anything else: another draft's upload of the same bytes, a pick from the Library, a turn or an
 * image job that names it, a Keep or a restore. Only a row that still carries it may be discarded
 * on behalf of a draft, so a row stored before the mark existed is never discarded.
 *
 * Its value is the id of the draft copy the client named, or `true` when it named none. A client
 * retires an id before it asks for the discard, so an upload that follows never shares the id of a
 * discard still on its way.
 */
export const STAGED_COPY_METADATA_KEY = 'stagedCopy';

const CHAT_ATTACHMENT_SOURCE = 'chat-attachment';

export interface MediaOwner {
  userId: string;
  organizationId: string | null;
}

type QueryClient = Pick<DatabaseAdapter, 'query'>;

const OWNED_LIVE_ASSET_SQL = `id = $1::uuid
        and user_id = $2
        and organization_id is not distinct from $3::uuid
        and deleted_at is null`;

/**
 * Hands a stored file to one more holder. False when the file is no longer live, so the caller
 * must not answer with it. The update and a discard take the same row lock: whichever commits
 * first decides, and a file answered here can no longer be discarded. A draft that uploads its own
 * copy again, after an answer it never got, is the same holder and names the same `draftId`.
 */
export async function holdStoredChatFile(
  db: QueryClient,
  owner: MediaOwner,
  assetId: string,
  draftId?: string,
): Promise<boolean> {
  const params = [assetId, owner.userId, owner.organizationId];
  const released = await db.query<{ id: string }>(
    `update public.media_assets
        set metadata = metadata - '${STAGED_COPY_METADATA_KEY}'
      where ${OWNED_LIVE_ASSET_SQL}
        and metadata ? '${STAGED_COPY_METADATA_KEY}'
        and metadata->>'${STAGED_COPY_METADATA_KEY}' is distinct from $4::text
      returning id`,
    [...params, draftId ?? null],
  );
  if (released.length > 0) return true;
  const live = await db.query<{ id: string }>(
    `select id
       from public.media_assets
      where ${OWNED_LIVE_ASSET_SQL}
      limit 1`,
    params,
  );
  return live.length > 0;
}

/**
 * Holds a file a request names by its id, once its owner and workspace were checked. The mark is
 * only ever set when a row is inserted, so a row read without it needs no statement.
 */
export async function holdNamedChatFile(
  db: QueryClient,
  asset: MediaOwner & { id: string; metadata: Record<string, unknown> },
): Promise<boolean> {
  return (
    !(STAGED_COPY_METADATA_KEY in asset.metadata) || (await holdStoredChatFile(db, asset, asset.id))
  );
}

export interface LibraryChatFile {
  id: string;
  mimeType: string;
  byteSize: number;
  storagePathname: string;
  metadata: Record<string, unknown>;
}

/**
 * A Library file a chat can take as it is. Only a file that came in as a chat attachment passed
 * the checks an attachment must pass, and a temporary chat's file would leave with that chat.
 */
export async function findLibraryChatFile(
  db: QueryClient,
  owner: MediaOwner,
  assetId: string,
): Promise<LibraryChatFile | null> {
  const [row] = await db.query<Record<string, unknown>>(
    `select id, mime_type, byte_size, storage_pathname, metadata
       from public.media_assets
      where ${OWNED_LIVE_ASSET_SQL}
        and not temporary_chat
        and metadata->>'source' = $4
        and content_sha256 is not null
        and storage_pathname is not null
        and byte_size between 1 and $5::bigint
      limit 1`,
    [
      assetId,
      owner.userId,
      owner.organizationId,
      CHAT_ATTACHMENT_SOURCE,
      MAX_CHAT_ATTACHMENT_BYTES,
    ],
  );
  if (!row) return null;
  return {
    id: String(row['id']),
    mimeType: String(row['mime_type']),
    byteSize: Number(row['byte_size']),
    storagePathname: String(row['storage_pathname']),
    metadata: (row['metadata'] as Record<string, unknown> | null) ?? {},
  };
}

/**
 * Moves the copy a draft stored to Recently deleted, unless something else uses it. False means
 * the file was left alone, which is also the answer when the discard names another draft's copy.
 * A draft whose upload got no answer names only its own id, which no other draft's copy carries.
 *
 * A message names its files in `metadata.attachments`, the list `readPersistedAttachments` reads.
 * Saving a message touches its conversation, so only the conversation the copy was stored for and
 * those touched since the copy was stored can hold one that names it; the search never grows with
 * the rest of the person's history. A message or conversation in Recently deleted still counts,
 * because it can be restored.
 */
export async function discardStagedChatCopy(
  db: Pick<DatabaseAdapter, 'transaction'>,
  owner: MediaOwner,
  { assetId, draftId }: { assetId?: string | undefined; draftId?: string | undefined },
): Promise<boolean> {
  return db.transaction(async (tx) => {
    const [copy] = await tx.query<{ id: string }>(
      `select id
         from public.media_assets
        where ($1::uuid is null or id = $1::uuid)
          and user_id = $2
          and organization_id is not distinct from $3::uuid
          and deleted_at is null
          and metadata->>'${STAGED_COPY_METADATA_KEY}' = $4::text
        limit 1
        for update`,
      [assetId ?? null, owner.userId, owner.organizationId, draftId ?? 'true'],
    );
    if (!copy) return false;
    const discarded = await tx.query<{ id: string }>(
      `update public.media_assets asset
          set deleted_at = now()
        where asset.id = $1::uuid
          and asset.user_id = $2
          and asset.organization_id is not distinct from $3::uuid
          and not exists (
            select 1
              from public.web_conversations conversation
              join public.web_messages message on message.conversation_id = conversation.id
             where conversation.user_id = $2
               and (conversation.id = asset.conversation_id
                    or conversation.updated_at >= asset.created_at)
               and message.metadata @> $4::jsonb
          )
          and not exists (
            select 1
              from public.file_lineage lineage
             where lineage.user_id = $2
               and lineage.parent_file_id = $5
          )
        returning asset.id`,
      [
        copy.id,
        owner.userId,
        owner.organizationId,
        JSON.stringify({ attachments: [{ assetId: copy.id }] }),
        copy.id,
      ],
    );
    return discarded.length > 0;
  });
}
